// Lectura de la caja de una jornada (RN-13, RN-14): ingresos y egresos por medio de pago, el arqueo
// guardado y la novedad de descuadre de cada medio. La usan O-09, la verificación del cierre (RF-042),
// la huella del resumen firmado y el cargador de la liquidación (RN-15).
import { sql } from 'kysely';
import { Decimal, aTexto } from '@malibu/dominio';
import type { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';

const dec = (v: string | number | null | undefined) => new Decimal(v ?? 0);

export interface MedioLeido {
  medio: { id: number; nombre: string; esEfectivo: boolean; requiereSoporte: boolean };
  conMovimiento: boolean;
  /** Lo que entró por el medio, con los recargos y menos lo devuelto a los clientes. */
  ingresos: Decimal;
  /** Parte de los ingresos que es recargo (datáfono): no es venta. */
  recargos: Decimal;
  /** Lo devuelto a los clientes, ya restado de los ingresos (RF-074). */
  devoluciones: Decimal;
  egresos: Decimal;
  esperado: Decimal;
  contado: Decimal | null;
  soporteId: string | null;
  novedad: {
    id: string;
    estado: 'reportada' | 'aprobada' | 'rechazada';
    responsable: { id: string; nombre: string } | null;
    descripcion: string;
  } | null;
}

export interface CajaLeida {
  cierreId: string | null;
  observaciones: string | null;
  preparadoPor: { id: string; nombre: string } | null;
  preparadoEn: Date | null;
  medios: MedioLeido[];
}

/**
 * Lee la caja. Lista los medios activos y los inactivos que tuvieron movimiento o arqueo. El esperado
 * se calcula en vivo; el contado es el del arqueo guardado. La novedad de un medio es la vinculada en
 * el arqueo o, si no, la última de tipo «descuadre» de ese medio que no fue rechazada.
 */
export async function leerCaja(bd: UnidadDeTrabajo['bd'], jornadaId: string): Promise<CajaLeida> {
  const [medios, ingresos, egresos, cierre] = await Promise.all([
    bd
      .selectFrom('medio_pago')
      .select(['id', 'nombre', 'es_efectivo', 'requiere_soporte_cierre', 'activo', 'orden'])
      .orderBy('orden')
      .orderBy('id')
      .execute(),
    bd
      .selectFrom('pago')
      .select([
        'medio_pago_id',
        sql<string>`sum(valor + recargo)::text`.as('total'),
        sql<string>`sum(recargo)::text`.as('recargos'),
        sql<string>`coalesce(-sum(valor) FILTER (WHERE valor < 0), 0)::text`.as('devoluciones'),
      ])
      .where('jornada_id', '=', jornadaId)
      .where('anulado', '=', false)
      .groupBy('medio_pago_id')
      .execute(),
    sql<{ medio_pago_id: number; total: string }>`
      SELECT medio_pago_id, sum(valor)::text AS total FROM (
        SELECT medio_pago_id, valor FROM alquiler.gasto
         WHERE jornada_id = ${jornadaId} AND NOT anulado AND medio_pago_id IS NOT NULL
        UNION ALL
        SELECT medio_pago_id, valor FROM alquiler.compra_gasolina
         WHERE jornada_id = ${jornadaId} AND NOT anulado AND medio_pago_id IS NOT NULL
      ) e GROUP BY medio_pago_id`.execute(bd),
    bd
      .selectFrom('cierre_caja as c')
      .leftJoin('usuario as u', 'u.id', 'c.preparado_por')
      .select([
        'c.id',
        'c.observaciones',
        'c.preparado_por',
        'c.preparado_en',
        'u.nombre_completo as nombre',
      ])
      .where('c.jornada_id', '=', jornadaId)
      .executeTakeFirst(),
  ]);
  const filas = cierre
    ? await bd
        .selectFrom('cierre_caja_medio')
        .select(['medio_pago_id', 'valor_contado', 'soporte_id', 'novedad_id'])
        .where('cierre_caja_id', '=', cierre.id)
        .execute()
    : [];
  const novedades = await bd
    .selectFrom('novedad as n')
    .innerJoin('tipo_novedad as t', 't.id', 'n.tipo_novedad_id')
    .leftJoin('empleado as e', 'e.id', 'n.responsable_empleado')
    .select([
      'n.id',
      'n.medio_pago_id',
      'n.estado',
      'n.descripcion',
      'n.reportado_en',
      'e.id as responsable_id',
      'e.nombre_completo as responsable_nombre',
    ])
    .where('n.jornada_id', '=', jornadaId)
    .where('t.codigo', '=', 'descuadre')
    .orderBy('n.reportado_en', 'desc')
    .execute();

  const ingresoDe = new Map(ingresos.map((i) => [Number(i.medio_pago_id), dec(i.total)]));
  const recargoDe = new Map(ingresos.map((i) => [Number(i.medio_pago_id), dec(i.recargos)]));
  const devueltoDe = new Map(ingresos.map((i) => [Number(i.medio_pago_id), dec(i.devoluciones)]));
  const egresoDe = new Map(egresos.rows.map((e) => [Number(e.medio_pago_id), dec(e.total)]));
  const arqueoDe = new Map(filas.map((f) => [Number(f.medio_pago_id), f]));

  const lista: MedioLeido[] = [];
  for (const m of medios) {
    const id = Number(m.id);
    const conMovimiento = ingresoDe.has(id) || egresoDe.has(id);
    const arqueo = arqueoDe.get(id);
    if (!m.activo && !conMovimiento && !arqueo) continue;
    const vinculada = arqueo?.novedad_id
      ? novedades.find((n) => n.id === arqueo.novedad_id)
      : undefined;
    const novedad =
      vinculada ??
      novedades.find((n) => Number(n.medio_pago_id) === id && n.estado !== 'rechazada');
    const ingreso = ingresoDe.get(id) ?? dec(0);
    const egreso = egresoDe.get(id) ?? dec(0);
    lista.push({
      medio: {
        id,
        nombre: m.nombre,
        esEfectivo: m.es_efectivo,
        requiereSoporte: m.requiere_soporte_cierre,
      },
      conMovimiento,
      ingresos: ingreso,
      recargos: recargoDe.get(id) ?? dec(0),
      devoluciones: devueltoDe.get(id) ?? dec(0),
      egresos: egreso,
      esperado: ingreso.minus(egreso),
      contado: arqueo && arqueo.valor_contado !== null ? dec(arqueo.valor_contado as string) : null,
      soporteId: arqueo?.soporte_id ?? null,
      novedad: novedad
        ? {
            id: novedad.id,
            estado: novedad.estado,
            responsable: novedad.responsable_id
              ? { id: novedad.responsable_id, nombre: novedad.responsable_nombre! }
              : null,
            descripcion: novedad.descripcion,
          }
        : null,
    });
  }
  return {
    cierreId: cierre?.id ?? null,
    observaciones: cierre?.observaciones ?? null,
    preparadoPor: cierre?.preparado_por
      ? { id: cierre.preparado_por, nombre: cierre.nombre ?? '' }
      : null,
    preparadoEn: cierre?.preparado_en ?? null,
    medios: lista,
  };
}

/** |diferencia| > tolerancia (RN-14). */
export function hayDescuadre(m: MedioLeido, tolerancia: Decimal): boolean {
  return m.contado !== null && m.contado.minus(m.esperado).abs().greaterThan(tolerancia);
}

/** Todos los medios con movimiento tienen contado y, si lo exigen, soporte (RF-040). */
export function arqueoCompleto(c: CajaLeida): boolean {
  return (
    c.cierreId !== null &&
    c.medios.every(
      (m) =>
        !m.conMovimiento || (m.contado !== null && (!m.medio.requiereSoporte || !!m.soporteId)),
    )
  );
}

/** Totales para el motor (RN-15), o `undefined` sin arqueo completo. */
export function totalesCaja(
  c: CajaLeida,
): { esperado: string; contado: string; egresos: string } | undefined {
  if (!arqueoCompleto(c)) return undefined;
  const suma = (f: (m: MedioLeido) => Decimal) =>
    aTexto(c.medios.reduce((t, m) => t.plus(f(m)), dec(0)));
  return {
    esperado: suma((m) => m.esperado),
    contado: suma((m) => m.contado ?? dec(0)),
    egresos: suma((m) => m.egresos),
  };
}

/** Recargos cobrados en la jornada por todos los medios. */
export function totalRecargos(c: CajaLeida): Decimal {
  return c.medios.reduce((t, m) => t.plus(m.recargos), dec(0));
}

/**
 * Servicios no anulados con saldo del alquiler o de su dron (RF-042), con su moto (o cliente) y estado. El saldo es
 * negativo si el cliente pagó de más.
 */
export async function serviciosConSaldo(
  bd: UnidadDeTrabajo['bd'],
  jornadaId: string,
): Promise<{ id: string; moto: string; estado: string; saldo: string }[]> {
  const r = await sql<{ id: string; moto: string; estado: string; saldo: string }>`
    SELECT s.id, coalesce(m.nombre::text, 'En fila: ' || coalesce(s.cliente_nombre, 'sin nombre')) AS moto,
           s.estado::text AS estado,
           (s.valor_total + coalesce(rd.valor_producido, 0)
             - (SELECT coalesce(sum(pg.valor), 0) FROM alquiler.pago pg
                 WHERE (pg.servicio_id = s.id OR pg.registro_dron_id = rd.id) AND NOT pg.anulado))::numeric(14,2)::text AS saldo
      FROM alquiler.servicio s
      LEFT JOIN alquiler.moto m ON m.id = s.moto_id
      LEFT JOIN alquiler.registro_dron rd ON rd.servicio_id = s.id AND NOT rd.anulado
     WHERE s.jornada_id = ${jornadaId} AND s.estado <> 'anulado'
       AND (s.valor_total <> (SELECT coalesce(sum(pg.valor), 0) FROM alquiler.pago pg
                               WHERE pg.servicio_id = s.id AND NOT pg.anulado)
         OR coalesce(rd.valor_producido, 0) <> (SELECT coalesce(sum(pg.valor), 0) FROM alquiler.pago pg
                               WHERE pg.registro_dron_id = rd.id AND NOT pg.anulado))
     ORDER BY 2`.execute(bd);
  return r.rows;
}
