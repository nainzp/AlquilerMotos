// T132 · Caja (contracts/api-rest.md §8, RF-039 a RF-041, RN-13 a RN-15): esperado por medio de pago,
// arqueo con valores contados y soportes, descuadres con su novedad y control del resumen final.
import { z } from 'zod';
import { EstadoNovedad, Instante, Monto, Uuid } from './comunes.js';
import { PersonaBreve } from './jornadas.js';
import { JornadaBreve } from './liquidacion.js';

const MontoNoNegativo = Monto.refine((v) => !v.startsWith('-'), 'El valor no puede ser negativo');

/** Novedad de descuadre vinculada a un medio (RF-041). */
export const NovedadDescuadre = z.object({
  id: Uuid,
  estado: EstadoNovedad,
  responsable: PersonaBreve.nullable(),
  descripcion: z.string(),
});
export type NovedadDescuadre = z.infer<typeof NovedadDescuadre>;

/** Fila de O-09: un medio de pago con su esperado (RN-13), lo contado y la diferencia (RN-14). */
export const MedioCaja = z.object({
  medio_pago: z.object({
    id: z.number().int(),
    nombre: z.string(),
    es_efectivo: z.boolean(),
    requiere_soporte_cierre: z.boolean(),
  }),
  /** Tuvo pagos o egresos en la jornada: su contado es obligatorio (RF-040). */
  con_movimiento: z.boolean(),
  /** Incluye los recargos, menos lo devuelto a los clientes. */
  ingresos: Monto,
  /** Lo devuelto a los clientes por este medio, ya restado de los ingresos (RF-074). */
  devoluciones: Monto,
  /** Parte de los ingresos que es recargo del medio de pago. */
  recargos: Monto,
  egresos: Monto,
  esperado: Monto,
  /** `null` mientras no se haya guardado el arqueo de ese medio. */
  contado: Monto.nullable(),
  diferencia: Monto.nullable(),
  soporte_id: Uuid.nullable(),
  novedad: NovedadDescuadre.nullable(),
  /** |diferencia| > `caja.tolerancia`: exige novedad de descuadre (RN-14). */
  descuadre: z.boolean(),
  /** Con movimiento y `requiere_soporte_cierre` (datáfono), falta el soporte. */
  falta_soporte: z.boolean(),
});
export type MedioCaja = z.infer<typeof MedioCaja>;

/**
 * Estado de la caja: sin arqueo; incompleta (un medio con movimiento sin contado o sin soporte);
 * cuadrada (todas las diferencias dentro de la tolerancia); con descuadre sin novedad; con la novedad
 * por aprobar; o conciliada con novedades (todas aprobadas por el administrador, RN-14).
 */
export const EstadoCaja = z.enum([
  'sin_arqueo',
  'incompleta',
  'cuadrada',
  'descuadre_sin_novedad',
  'novedad_por_aprobar',
  'conciliada_con_novedades',
]);
export type EstadoCaja = z.infer<typeof EstadoCaja>;

/** Control de RN-15: vendido + dron en caja + recargos − egresos + descuadre = recaudado. */
export const ControlCaja = z.object({
  total_vendido: Monto,
  dron_en_caja: Monto,
  /** Recargo por medio de pago (datáfono), cobrado aparte de la venta. */
  recargos: Monto,
  egresos: Monto,
  descuadre: Monto,
  total_recaudado: Monto,
  cuadra: z.boolean(),
});
export type ControlCaja = z.infer<typeof ControlCaja>;

/** `GET /jornadas/{id}/caja`. */
export const CajaJornada = z.object({
  jornada: JornadaBreve.extend({ version: z.number().int() }),
  medios: z.array(MedioCaja),
  totales: z.object({
    ingresos: Monto,
    egresos: Monto,
    esperado: Monto,
    contado: Monto.nullable(),
    diferencia: Monto.nullable(),
  }),
  estado: EstadoCaja,
  tolerancia: Monto,
  /** `null` sin arqueo completo. */
  control: ControlCaja.nullable(),
  /** Servicios no anulados con saldo distinto de $0 (alerta de O-09). */
  saldos_pendientes: z.number().int(),
  observaciones: z.string().nullable(),
  preparado_por: PersonaBreve.nullable(),
  preparado_en: Instante.nullable(),
  /** La jornada admite cambios de arqueo (no está cerrada). */
  editable: z.boolean(),
});
export type CajaJornada = z.infer<typeof CajaJornada>;

/** `PUT /jornadas/{id}/caja/arqueo` (RF-040). */
export const ArqueoEntrada = z.strictObject({
  medios: z
    .array(
      z.strictObject({
        medio_pago_id: z.number().int().positive(),
        valor_contado: MontoNoNegativo,
        soporte_id: Uuid.nullable().optional(),
      }),
    )
    .min(1, 'Digite al menos un medio')
    .max(50, 'Demasiados medios de pago')
    .refine(
      (m) => new Set(m.map((x) => x.medio_pago_id)).size === m.length,
      'Un medio aparece dos veces',
    ),
  observaciones: z.string().trim().max(1000, 'Hasta 1.000 caracteres').nullable().optional(),
});
export type ArqueoEntrada = z.infer<typeof ArqueoEntrada>;
