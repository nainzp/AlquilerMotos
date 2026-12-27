// T095 · Planificador de alertas del cronómetro (RF-019, R-13, D-8). Cada 15 s revisa los servicios en
// el agua de las jornadas abiertas: emite `cronometro.alerta` desde los minutos previos
// configurados y la repite cada `alerta.repetir_minutos` hasta la llegada, además del instante en que vence; al vencer, notifica al jefe de playa y al
// administrador, y por push a JP y PLA (T169). La memoria de la última alerta se reconstruye al arrancar
// desde `notificacion` (tipo «vencido»). También avisa, una vez, de los dispositivos que llevan más de
// 15 minutos con operaciones por enviar (RF-052, T162).
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { sql } from 'kysely';
import type { AlertaCronometro } from '@malibu/contratos';
import { UnidadDeTrabajo } from '../bd/unidad-trabajo.js';
import { CONFIG, type Configuracion } from '../config.js';
import { NotificacionesService } from '../modulos/notificaciones/notificaciones.service.js';
import { PushService } from '../modulos/notificaciones/push.service.js';
import { dispositivosRezagados } from '../modulos/sync/rezagados.js';
import { TiempoRealGateway } from '../tiempo-real/tiempo-real.gateway.js';
import { alertaDe } from './alertas.js';

export const INTERVALO_MS = 15_000;
/** En las jornadas abiertas antes de que existiera `alerta.repetir_minutos`. */
const REPETIR_MINUTOS = 1;
/** Clave fija para pg_try_advisory_xact_lock entre réplicas de la API (PERF-11). */
const CANDADO_ALERTAS = 4_815_162_342;

interface Memoria {
  ultima: number;
  vencido: boolean;
}

export interface AlertaEmitida extends AlertaCronometro {
  jornada_id: string;
}

@Injectable()
export class AlertasPlanificador implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly registro = new Logger('Alertas');
  private readonly memoria = new Map<string, Memoria>();
  private temporizador: NodeJS.Timeout | null = null;
  private revisando = false;

  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly notificaciones: NotificacionesService,
    private readonly push: PushService,
    private readonly tiempoReal: TiempoRealGateway,
    @Inject(CONFIG) private readonly config: Configuracion,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.reconstruir();
    // En las pruebas se llama a `revisar` con un reloj controlado.
    if (this.config.NODE_ENV === 'test') return;
    this.temporizador = setInterval(() => {
      if (this.revisando) return;
      this.revisando = true;
      this.ejecutarCiclo()
        .catch((error: unknown) => this.registro.error(error))
        .finally(() => (this.revisando = false));
    }, INTERVALO_MS);
    this.temporizador.unref();
  }

  /** Serializa el ciclo entre réplicas con un advisory lock en una misma conexión del pool. */
  private async ejecutarCiclo(): Promise<void> {
    await this.unidad.bd.connection().execute(async (conn) => {
      const { rows } = await sql<{ tomado: boolean }>`
        SELECT pg_try_advisory_lock(${CANDADO_ALERTAS}) AS tomado`.execute(conn);
      if (!rows[0]?.tomado) return;
      try {
        await this.revisar();
        await this.revisarDispositivos();
      } finally {
        await sql`SELECT pg_advisory_unlock(${CANDADO_ALERTAS})`
          .execute(conn)
          .catch(() => undefined);
      }
    });
  }

  onModuleDestroy(): void {
    if (this.temporizador) clearInterval(this.temporizador);
    this.temporizador = null;
  }

  /** Última alerta «vencido» por servicio, desde las notificaciones de las jornadas abiertas. */
  async reconstruir(): Promise<void> {
    const filas = await this.unidad.bd
      .selectFrom('notificacion as n')
      .select([
        sql<string>`n.datos->>'servicio_id'`.as('servicio_id'),
        sql<Date>`max(n.creada_en)`.as('en'),
      ])
      .where('n.tipo', '=', 'vencido')
      .where(sql<boolean>`n.datos ? 'servicio_id'`)
      .where('n.creada_en', '>', new Date(Date.now() - 24 * 3_600_000))
      .groupBy(sql`n.datos->>'servicio_id'`)
      .execute();
    for (const f of filas) {
      this.memoria.set(f.servicio_id, { ultima: new Date(f.en).getTime(), vencido: true });
    }
  }

  /** Una pasada del planificador. Devuelve las alertas emitidas (para las pruebas). */
  async revisar(ahora = Date.now()): Promise<AlertaEmitida[]> {
    const enAgua = await this.unidad.bd
      .selectFrom('servicio as s')
      .innerJoin('jornada as j', 'j.id', 's.jornada_id')
      .select([
        's.id',
        's.moto_id',
        's.jornada_id',
        's.salida_en',
        's.minutos_contratados',
        sql<string>`(SELECT m.nombre::text FROM alquiler.moto m WHERE m.id = s.moto_id)`.as('moto'),
        sql<string | null>`j.parametros_snapshot->'parametros'->>'alerta.minutos_previos'`.as(
          'previos',
        ),
        sql<string | null>`j.parametros_snapshot->'parametros'->>'alerta.repetir_minutos'`.as(
          'repetir',
        ),
      ])
      .where('s.estado', '=', 'en_agua')
      .where('j.estado', '<>', 'cerrada')
      .execute();

    const vigentes = new Set(enAgua.map((s) => s.id));
    for (const id of this.memoria.keys()) if (!vigentes.has(id)) this.memoria.delete(id);

    const emitidas: AlertaEmitida[] = [];
    for (const s of enAgua) {
      if (!s.salida_en || !s.moto_id) continue;
      const alerta = alertaDe(
        {
          servicio_id: s.id,
          moto_id: s.moto_id,
          salida_en: s.salida_en,
          minutos_contratados: s.minutos_contratados,
        },
        Number(s.previos ?? 3),
        ahora,
      );
      if (!alerta) {
        // Se amplió el tiempo: vuelve a avisar cuando se acerque el nuevo final.
        this.memoria.delete(s.id);
        continue;
      }
      const m = this.memoria.get(s.id);
      const acabaDeVencer = alerta.tipo === 'vencido' && !m?.vencido;
      const cada = Number(s.repetir ?? REPETIR_MINUTOS) * 60_000;
      if (m && !acabaDeVencer && ahora - m.ultima < cada) continue;
      if (acabaDeVencer) await this.notificarVencido(s.jornada_id, s.id, s.moto);
      this.memoria.set(s.id, { ultima: ahora, vencido: alerta.tipo === 'vencido' });
      this.tiempoReal.emitir('cronometro.alerta', alerta, { jornadaId: s.jornada_id });
      emitidas.push({ ...alerta, jornada_id: s.jornada_id });
    }
    return emitidas;
  }

  private async notificarVencido(
    jornadaId: string,
    servicioId: string,
    moto: string,
  ): Promise<void> {
    const titulo = `${moto}: tiempo vencido`;
    const cuerpo = `El servicio de ${moto} cumplió el tiempo contratado y no ha registrado la llegada.`;
    const enPlaya = `/playa/servicios/${servicioId}`;
    await this.unidad.ejecutar({}, async () => {
      for (const [rol_destino, enlace] of [
        ['jefe_playa', enPlaya],
        ['administrador', '/admin/operacion'],
      ] as const) {
        await this.notificaciones.crear({
          rol_destino,
          tipo: 'vencido',
          titulo,
          cuerpo,
          enlace,
          datos: { servicio_id: servicioId },
          jornada_id: jornadaId,
        });
      }
      this.push.avisar({ titulo, cuerpo, enlace: enPlaya, etiqueta: `vencido-${servicioId}` });
    });
  }

  /**
   * SRS 7.7: dispositivos con operaciones por enviar desde hace más de 15 minutos. Se avisa una vez por
   * cada racha de pendientes. Devuelve los avisados (para las pruebas).
   */
  async revisarDispositivos(ahora = new Date()): Promise<string[]> {
    const bd = this.unidad.bd;
    const jornadas = await bd
      .selectFrom('jornada')
      .select('id')
      .where('estado', '<>', 'cerrada')
      .execute();
    const avisados: string[] = [];
    for (const j of jornadas) {
      for (const d of await dispositivosRezagados(bd, j.id, ahora)) {
        const desde = new Date(d.pendientes_desde).toISOString();
        const previo = await bd
          .selectFrom('notificacion')
          .select('id')
          .where('tipo', '=', 'dispositivo_rezagado')
          .where(sql<boolean>`datos->>'dispositivo_id' = ${d.id} AND datos->>'desde' = ${desde}`)
          .limit(1)
          .executeTakeFirst();
        if (previo) continue;
        await this.unidad.ejecutar({}, async () => {
          for (const rol_destino of ['jefe_playa', 'administrador'] as const) {
            await this.notificaciones.crear({
              rol_destino,
              tipo: 'dispositivo_rezagado',
              titulo: `${d.nombre}: sin sincronizar`,
              cuerpo: `Tiene ${d.pendientes} ${
                d.pendientes === 1 ? 'operación' : 'operaciones'
              } por enviar desde hace más de 15 minutos.`,
              enlace: '/admin/operacion',
              datos: { dispositivo_id: d.id, desde },
              jornada_id: j.id,
            });
          }
        });
        avisados.push(d.id);
      }
    }
    return avisados;
  }
}
