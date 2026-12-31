// T158 · Tablero en vivo (RF-046, O-02): cifras de la jornada en curso leídas en el momento. La pantalla
// vuelve a pedirlo con cada evento de tiempo real, así que todo sale de consultas cortas.
import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { AlertaTablero, MovimientoTablero, Tablero } from '@malibu/contratos';
import { Decimal, aTexto } from '@malibu/dominio';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { ErrorNegocio } from '../../comun/errores.js';
import { fechaLocal } from '../../comun/fecha.js';
import { iso } from '../../comun/listados.js';
import { CONFIG, type Configuracion } from '../../config.js';
import { estadoCaja, toleranciaDe } from '../caja/caja.service.js';
import { hayDescuadre, leerCaja } from '../caja/lectura-caja.js';
import { type JornadaVigente, jornadaActual } from '../jornadas/jornada-actual.js';
import { CargadorLiquidacion } from '../liquidacion/cargador.service.js';
import { dispositivosRezagados } from '../sync/rezagados.js';

const CERO = '0.00';
const MOVIMIENTOS = 10;
/** Días hacia atrás en que se sigue avisando el saldo en contra de un dueño (RN-22). */
const DIAS_SALDO_EN_CONTRA = 30;
const TTL_EN_CONTRA_MS = 3_000;

const VACIO: Omit<Tablero, 'calculado_en'> = {
  jornada: null,
  kpis: {
    ventas: CERO,
    cobrado: CERO,
    dron: CERO,
    servicios: 0,
    minutos_agua_terminados: 0,
    caja: 'sin_arqueo',
  },
  ventas_por_moto: [],
  medios_pago: [],
  en_agua: [],
  minutos_previos: 3,
  alertas: [],
  actividad: [],
};

@Injectable()
export class TableroService {
  private cacheEnContra: { clave: string; expira: number; nombres: string[] } | null = null;

  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly cargador: CargadorLiquidacion,
    @Inject(CONFIG) private readonly config: Configuracion,
  ) {}

  async obtener(ahora = new Date()): Promise<Tablero> {
    const bd = this.unidad.bd;
    let j: JornadaVigente;
    try {
      j = await jornadaActual(bd, fechaLocal(this.config.TZ_NEGOCIO, ahora));
    } catch (error) {
      if (error instanceof ErrorNegocio && error.codigo === 'SIN_JORNADA')
        return { ...VACIO, calculado_en: ahora.toISOString() };
      throw error;
    }

    const [servicios, ventas, medios, enAgua, caja, dron, actividad] = await Promise.all([
      bd
        .selectFrom('servicio')
        .select([
          sql<number>`count(*)::int`.as('servicios'),
          sql<string>`coalesce(sum(valor_total), 0)::numeric(14,2)::text`.as('ventas'),
          sql<number>`coalesce(sum(minutos_reales), 0)::int`.as('minutos'),
        ])
        .where('jornada_id', '=', j.id)
        .where('estado', '<>', 'anulado')
        .executeTakeFirstOrThrow(),
      bd
        .selectFrom('jornada_moto as jm')
        .innerJoin('moto as m', 'm.id', 'jm.moto_id')
        .leftJoin('v_ventas_moto_jornada as v', (x) =>
          x.onRef('v.moto_id', '=', 'jm.moto_id').onRef('v.jornada_id', '=', 'jm.jornada_id'),
        )
        .select([
          'm.id',
          sql<string>`m.nombre::text`.as('nombre'),
          sql<number>`coalesce(v.servicios, 0)::int`.as('servicios'),
          sql<string>`coalesce(v.valor_venta, 0)::numeric(14,2)::text`.as('valor'),
        ])
        .where('jm.jornada_id', '=', j.id)
        .orderBy(sql`coalesce(v.valor_venta, 0)`, 'desc')
        .orderBy('m.nombre')
        .execute(),
      bd
        .selectFrom('pago as p')
        .innerJoin('medio_pago as mp', 'mp.id', 'p.medio_pago_id')
        .select([
          'mp.id',
          'mp.nombre',
          sql<string>`sum(p.valor + p.recargo)::numeric(14,2)::text`.as('valor'),
          sql<string>`coalesce(sum(p.valor) FILTER (WHERE p.servicio_id IS NOT NULL), 0)::numeric(14,2)::text`.as(
            'motos',
          ),
        ])
        .where('p.jornada_id', '=', j.id)
        .where('p.anulado', '=', false)
        .groupBy(['mp.id', 'mp.nombre', 'mp.orden'])
        .orderBy('mp.orden')
        .execute(),
      bd
        .selectFrom('servicio as s')
        .innerJoin('moto as m', 'm.id', 's.moto_id')
        .leftJoin('empleado as e', 'e.id', 's.motorista_id')
        .select([
          's.id',
          'm.id as moto_id',
          sql<string>`m.nombre::text`.as('moto'),
          'e.nombre_completo as motorista',
          's.salida_en',
          's.minutos_contratados',
        ])
        .where('s.jornada_id', '=', j.id)
        .where('s.estado', '=', 'en_agua')
        .orderBy(sql`s.salida_en + make_interval(mins => s.minutos_contratados)`)
        .execute(),
      leerCaja(bd, j.id),
      bd
        .selectFrom('registro_dron')
        .select(sql<string>`coalesce(sum(valor_producido), 0)::numeric(14,2)::text`.as('total'))
        .where('jornada_id', '=', j.id)
        .where('anulado', '=', false)
        .executeTakeFirstOrThrow(),
      this.actividad(j.id),
    ]);

    const tolerancia = toleranciaDe(j.snapshot);
    const estado = estadoCaja(caja, tolerancia);
    const agua = enAgua
      .filter((s) => s.salida_en)
      .map((s) => ({
        servicio_id: s.id,
        moto: { id: s.moto_id, nombre: s.moto },
        motorista: s.motorista,
        salida_en: iso(s.salida_en)!,
        minutos_contratados: s.minutos_contratados,
      }));
    const vencidos = agua.filter(
      (s) => ahora.getTime() - Date.parse(s.salida_en) > s.minutos_contratados * 60_000,
    );

    return {
      jornada: { id: j.id, fecha: j.fecha, estado: j.estado },
      kpis: {
        ventas: servicios.ventas,
        cobrado: aTexto(medios.reduce((t, m) => t.plus(m.motos), new Decimal(0))),
        dron: dron.total,
        servicios: servicios.servicios,
        minutos_agua_terminados: servicios.minutos,
        caja:
          estado === 'cuadrada'
            ? 'cuadrada'
            : estado === 'sin_arqueo' || estado === 'incompleta'
              ? 'sin_arqueo'
              : 'con_diferencias',
      },
      ventas_por_moto: ventas.map((v) => ({
        moto: { id: v.id, nombre: v.nombre },
        servicios: v.servicios,
        valor: v.valor,
      })),
      medios_pago: medios.map((m) => ({ id: Number(m.id), nombre: m.nombre, valor: m.valor })),
      en_agua: agua,
      minutos_previos: Number(j.snapshot.parametros['alerta.minutos_previos'] ?? 3),
      alertas: await this.alertas(
        j,
        vencidos.map((s) => s.moto.nombre),
        caja.medios.filter((m) => hayDescuadre(m, tolerancia)).map((m) => m.medio.nombre),
        ahora,
      ),
      actividad,
      calculado_en: ahora.toISOString(),
    };
  }

  private async alertas(
    j: JornadaVigente,
    vencidos: string[],
    descuadres: string[],
    ahora: Date,
  ): Promise<AlertaTablero[]> {
    const bd = this.unidad.bd;
    const [novedades, tanqueos, jornada, enContra, dispositivos] = await Promise.all([
      bd
        .selectFrom('novedad as n')
        .innerJoin('tipo_novedad as t', 't.id', 'n.tipo_novedad_id')
        .leftJoin('moto as m', 'm.id', 'n.moto_id')
        .select(['t.nombre as tipo', sql<string | null>`m.nombre::text`.as('moto')])
        .where('n.jornada_id', '=', j.id)
        .where('n.estado', '=', 'reportada')
        .orderBy('n.reportado_en')
        .execute(),
      bd
        .selectFrom('tanqueo as t')
        .innerJoin('moto as m', 'm.id', 't.moto_id')
        .select([sql<string>`m.nombre::text`.as('moto')])
        .where('t.jornada_id', '=', j.id)
        .where('t.anulado', '=', false)
        .where('t.aprobado_por', 'is', null)
        .orderBy('t.registrado_en')
        .execute(),
      bd
        .selectFrom('jornada')
        .select('apertura_forzada_motivo')
        .where('id', '=', j.id)
        .executeTakeFirstOrThrow(),
      this.duenosEnContra(j),
      dispositivosRezagados(bd, j.id, ahora),
    ]);

    const lista: AlertaTablero[] = [];
    const agregar = (
      codigo: AlertaTablero['codigo'],
      detalle: string[],
      mensaje: (n: number) => string,
      enlace: string,
    ) => {
      if (detalle.length === 0) return;
      lista.push({
        codigo,
        cantidad: detalle.length,
        mensaje: mensaje(detalle.length),
        detalle: [...new Set(detalle)],
        enlace,
      });
    };
    const varios = (n: number, uno: string, muchos: string) => `${n} ${n === 1 ? uno : muchos}`;
    agregar(
      'vencidos',
      vencidos,
      (n) => varios(n, 'servicio con el tiempo vencido', 'servicios con el tiempo vencido'),
      '/admin/operacion',
    );
    agregar(
      'novedades_por_resolver',
      novedades.map((n) => (n.moto ? `${n.tipo} · ${n.moto}` : n.tipo)),
      (n) => varios(n, 'novedad por resolver', 'novedades por resolver'),
      '/admin/gastos-novedades?pestana=novedades',
    );
    agregar(
      'tanqueos_por_aprobar',
      tanqueos.map((t) => t.moto),
      (n) => varios(n, 'tanqueo por aprobar', 'tanqueos por aprobar'),
      '/admin/gasolina',
    );
    agregar(
      'descuadre',
      descuadres,
      (n) => varios(n, 'medio de pago con descuadre', 'medios de pago con descuadre'),
      '/admin/caja',
    );
    agregar(
      'dispositivos_sin_sincronizar',
      dispositivos.map((d) => `${d.nombre}: ${d.pendientes} por enviar`),
      (n) => varios(n, 'dispositivo sin sincronizar', 'dispositivos sin sincronizar'),
      '/admin/operacion',
    );
    agregar(
      'apertura_forzada',
      jornada.apertura_forzada_motivo ? [jornada.apertura_forzada_motivo] : [],
      () => 'La jornada se abrió con la anterior sin cerrar',
      '/admin/cierre',
    );
    agregar(
      'dueno_en_contra',
      enContra,
      (n) => varios(n, 'dueño con saldo a su cargo', 'dueños con saldo a su cargo'),
      '/admin/liquidaciones',
    );
    return lista;
  }

  /** RN-22: dueños con ingreso negativo en la jornada en curso o en las definitivas recientes. */
  private async duenosEnContra(j: JornadaVigente): Promise<string[]> {
    const clave = `${j.id}:${j.estado}:${j.version}`;
    if (
      this.config.NODE_ENV !== 'test' &&
      this.cacheEnContra &&
      this.cacheEnContra.clave === clave &&
      this.cacheEnContra.expira > Date.now()
    ) {
      return this.cacheEnContra.nombres;
    }
    const nombres: string[] = [];
    if (j.estado !== 'cerrada') {
      try {
        const c = await this.cargador.liquidar(j.id);
        for (const b of c.salida.beneficiarios) {
          if (b.tipo !== 'dueno' || b.estadoTransferencia !== 'retenido') continue;
          nombres.push(c.datos.motos.find((m) => m.duenoId === b.duenoId)?.duenoNombre ?? '');
        }
      } catch (error) {
        // Sin un cálculo válido, el tablero muestra lo demás.
        if (!(error instanceof ErrorNegocio)) throw error;
      }
    }
    const filas = await this.unidad.bd
      .selectFrom('liquidacion_beneficiario as b')
      .innerJoin('jornada as jo', 'jo.id', 'b.jornada_id')
      .innerJoin('dueno as d', 'd.id', 'b.dueno_id')
      .select('d.nombre_completo')
      .distinct()
      .where('b.tipo', '=', 'dueno')
      .where('b.vigente', '=', true)
      .where('b.valor', '<', '0')
      .where(sql<boolean>`jo.fecha > ${j.fecha}::date - ${DIAS_SALDO_EN_CONTRA}::int`)
      .execute();
    const resultado = [...new Set([...nombres, ...filas.map((f) => f.nombre_completo)])];
    if (this.config.NODE_ENV !== 'test') {
      this.cacheEnContra = { clave, expira: Date.now() + TTL_EN_CONTRA_MS, nombres: resultado };
    }
    return resultado;
  }

  /** Los últimos movimientos de la jornada: cada tabla aporta los suyos y se ordenan juntos. */
  private async actividad(jornadaId: string): Promise<MovimientoTablero[]> {
    const r = await sql<{
      id: string;
      en: Date;
      tipo: MovimientoTablero['tipo'];
      sujeto: string;
      detalle: string;
      valor: string | null;
    }>`
      WITH s AS (
        SELECT s.*, coalesce(m.nombre::text, 'En fila') AS moto, pt.nombre AS plan
          FROM alquiler.servicio s
          LEFT JOIN alquiler.moto m ON m.id = s.moto_id
          JOIN alquiler.plan_tarifa pt ON pt.id = s.plan_tarifa_id
         WHERE s.jornada_id = ${jornadaId}
      )
      SELECT * FROM (
        SELECT 'venta:' || id AS id, creado_en AS en, 'venta' AS tipo, moto AS sujeto,
               plan || ' · ' || minutos_contratados || ' min' AS detalle,
               (valor_plan + valor_adicional)::numeric(14,2)::text AS valor FROM s
        UNION ALL
        SELECT 'salida:' || id, salida_en, 'salida', moto, 'Salió al agua', NULL
          FROM s WHERE salida_en IS NOT NULL
        UNION ALL
        SELECT 'llegada:' || id, llegada_en, 'llegada', moto,
               'Llegó · ' || coalesce(minutos_reales, 0) || ' min'
                 || CASE WHEN minutos_exceso > 0 THEN ', exceso ' || minutos_exceso || ' min' ELSE '' END
                 || CASE WHEN minutos_exonerados > 0
                      THEN ', ' || minutos_exonerados || ' min de más sin cobrar' ELSE '' END,
               NULL
          FROM s WHERE llegada_en IS NOT NULL
        UNION ALL
        SELECT 'cambio_moto:' || c.id, c.cambiado_en, 'cambio_moto', ma.nombre::text,
               'Cambió a ' || mn.nombre::text || ' · ' || mc.nombre, NULL
          FROM alquiler.servicio_cambio_moto c
          JOIN alquiler.moto ma ON ma.id = c.moto_anterior_id
          JOIN alquiler.moto mn ON mn.id = c.moto_nueva_id
          JOIN alquiler.motivo_cambio_moto mc ON mc.id = c.motivo_id
         WHERE c.jornada_id = ${jornadaId}
        UNION ALL
        SELECT 'anulacion:' || id, anulado_en, 'anulacion', moto,
               'Servicio anulado: ' || coalesce(anulado_motivo, ''), NULL
          FROM s WHERE anulado_en IS NOT NULL
        UNION ALL
        SELECT 'pago:' || p.id, p.registrado_en, CASE WHEN p.valor < 0 THEN 'devolucion' ELSE 'pago' END,
               coalesce(s.moto, 'Dron'), mp.nombre,
               (p.valor + p.recargo)::numeric(14,2)::text
          FROM alquiler.pago p
          JOIN alquiler.medio_pago mp ON mp.id = p.medio_pago_id
          LEFT JOIN s ON s.id = p.servicio_id
         WHERE p.jornada_id = ${jornadaId} AND NOT p.anulado
        UNION ALL
        SELECT 'tanqueo:' || t.id, t.registrado_en, 'tanqueo', m.nombre::text,
               t.galones || ' galones', t.valor::numeric(14,2)::text
          FROM alquiler.tanqueo t JOIN alquiler.moto m ON m.id = t.moto_id
         WHERE t.jornada_id = ${jornadaId} AND NOT t.anulado
        UNION ALL
        SELECT 'gasto:' || g.id, g.registrado_en, 'gasto', coalesce(m.nombre::text, 'Jornada'),
               tg.nombre, g.valor::numeric(14,2)::text
          FROM alquiler.gasto g
          JOIN alquiler.tipo_gasto tg ON tg.id = g.tipo_gasto_id
          LEFT JOIN alquiler.moto m ON m.id = g.moto_id
         WHERE g.jornada_id = ${jornadaId} AND NOT g.anulado
        UNION ALL
        SELECT 'novedad:' || n.id, n.reportado_en, 'novedad', coalesce(m.nombre::text, 'Jornada'),
               tn.nombre, NULL
          FROM alquiler.novedad n
          JOIN alquiler.tipo_novedad tn ON tn.id = n.tipo_novedad_id
          LEFT JOIN alquiler.moto m ON m.id = n.moto_id
         WHERE n.jornada_id = ${jornadaId}
        UNION ALL
        SELECT 'dron:' || d.id, d.creado_en, 'dron', 'Dron', d.operador_nombre,
               d.valor_producido::numeric(14,2)::text
          FROM alquiler.registro_dron d
         WHERE d.jornada_id = ${jornadaId} AND NOT d.anulado
      ) e
      ORDER BY en DESC, id LIMIT ${MOVIMIENTOS}`.execute(this.unidad.bd);
    return r.rows.map((m) => ({ ...m, en: iso(m.en)! }));
  }
}
