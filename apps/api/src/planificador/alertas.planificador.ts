// T095 · Planificador de alertas del cronómetro (RF-019, R-13, D-8). Cada 15 s revisa los servicios en
// el agua de las jornadas abiertas: emite `cronometro.alerta` «por_vencer» una vez y «vencido» al
// cumplirse y luego como máximo una vez por minuto; al vencer, notifica al jefe de playa. La memoria
// de la última alerta se reconstruye al arrancar desde `notificacion` (tipo «vencido»).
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
import { TiempoRealGateway } from '../tiempo-real/tiempo-real.gateway.js';
import { alertaDe } from './alertas.js';

export const INTERVALO_MS = 15_000;
export const REPETICION_VENCIDO_MS = 60_000;

interface Memoria {
  porVencer: boolean;
  ultimoVencido: number | null;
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
      this.revisar()
        .catch((error: unknown) => this.registro.error(error))
        .finally(() => (this.revisando = false));
    }, INTERVALO_MS);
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
      this.memoria.set(f.servicio_id, { porVencer: true, ultimoVencido: new Date(f.en).getTime() });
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
      ])
      .where('s.estado', '=', 'en_agua')
      .where('j.estado', '=', 'abierta')
      .execute();

    const vigentes = new Set(enAgua.map((s) => s.id));
    for (const id of this.memoria.keys()) if (!vigentes.has(id)) this.memoria.delete(id);

    const emitidas: AlertaEmitida[] = [];
    for (const s of enAgua) {
      if (!s.salida_en) continue;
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
      if (!alerta) continue;
      const m = this.memoria.get(s.id) ?? { porVencer: false, ultimoVencido: null };
      if (alerta.tipo === 'por_vencer') {
        if (m.porVencer) continue;
        m.porVencer = true;
      } else {
        if (m.ultimoVencido !== null && ahora - m.ultimoVencido < REPETICION_VENCIDO_MS) continue;
        if (m.ultimoVencido === null) await this.notificarVencido(s.jornada_id, s.id, s.moto);
        m.porVencer = true;
        m.ultimoVencido = ahora;
      }
      this.memoria.set(s.id, m);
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
    await this.unidad.ejecutar({}, () =>
      this.notificaciones.crear({
        rol_destino: 'jefe_playa',
        tipo: 'vencido',
        titulo: `${moto}: tiempo vencido`,
        cuerpo: `El servicio de ${moto} cumplió el tiempo contratado y no ha registrado la llegada.`,
        enlace: `/playa/servicios/${servicioId}`,
        datos: { servicio_id: servicioId },
        jornada_id: jornadaId,
      }),
    );
  }
}
