// T027 · Snapshot de parámetros de la jornada (data-model.md §6, RN-21). Se guarda al abrir la jornada
// en jornada.parametros_snapshot y la liquidación usa siempre esa copia.
import { z } from 'zod';
import { Monto, Pct, FechaLocal, Uuid } from './comunes.js';

const MontoNoNegativo = Monto.refine((v) => !v.startsWith('-'), 'El monto no puede ser negativo');

const RepetirMinutos = z.number().int().min(1).max(60);

/** Hora incompleta de la planillera: por medias horas hacia arriba, la fracción, la hora completa o nada. */
export const RedondeoPlanillera = z.enum(['media_hora', 'proporcional', 'arriba', 'abajo']);

/** Lo que asume cada moto de la planillera: partes iguales en múltiplos de un valor, o según sus minutos. */
export const RepartoPlanillera = z.enum(['iguales_por_moto', 'por_minutos']);

/** Lo que asume cada moto de los almuerzos: uno completo por moto, en orden, o partes iguales. */
export const RepartoAlmuerzo = z.enum(['uno_por_moto', 'iguales_por_moto']);

const MultiploReparto = MontoNoNegativo.refine(
  (v) => Number.isInteger(Number(v)) && Number(v) >= 1,
  'El múltiplo va en pesos enteros, desde 1',
);

/** Minutos con los que se paga la planillera: los de todas las motos del día o los de cada una. */
export const BasePlanillera = z.enum(['jornada', 'por_moto']);

/** Bolsa común en partes iguales entre los motoristas del día, o a quien atendió cada servicio. */
export const RepartoMotoristas = z.enum(['partes_iguales', 'por_servicio']);

/**
 * Los parámetros de SRS 6.5, con montos y porcentajes como texto decimal. `clientes.meses_anonimizacion`
 * (RNF-17, T175) es opcional porque las jornadas abiertas antes de crearlo no lo tienen en su snapshot.
 */
export const ParametrosVigentes = z.strictObject({
  'empresa.porcentaje': Pct,
  'motorista.porcentaje': Pct,
  'motorista.retiene_ahorro': z.boolean(),
  /** RN-11. Opcional: falta en las jornadas abiertas antes del 22-dic-2026, que pagan por servicio. */
  'motorista.reparto': RepartoMotoristas.optional(),
  'mantenimiento.porcentaje': Pct,
  'tarifa.valor_minuto': MontoNoNegativo,
  'tarifa.repite_bloque_60': z.boolean(),
  'exceso.tolerancia_minutos': z.number().int().min(0),
  'exceso.redondeo': z.literal('arriba'),
  'gasolina.precio_fijo_galon': MontoNoNegativo,
  'dron.porcentaje_empresa': Pct,
  'dron.recaudo_en_caja': z.boolean(),
  'planillera.redondeo_hora': RedondeoPlanillera,
  /** RN-07. Opcional: falta en las jornadas abiertas antes del 30-dic-2026, que pagan por moto. */
  'planillera.base': BasePlanillera.optional(),
  // RN-28. Faltan en las jornadas abiertas antes del 31-dic-2026, que terminan con el reparto de entonces.
  'planillera.reparto': RepartoPlanillera.optional(),
  'planillera.reparto_multiplo': MultiploReparto.optional(),
  'almuerzo.reparto': RepartoAlmuerzo.optional(),
  'planillera.valor_hora_adicional': MontoNoNegativo,
  'liquidacion.base_negativa': z.literal('cargo_dueno'),
  'caja.tolerancia': MontoNoNegativo,
  'alerta.minutos_previos': z.number().int().min(0),
  // Los tres faltan en las jornadas abiertas antes del 27-dic-2026, que terminan con las reglas de entonces.
  /** Cada cuántos minutos se repite la alerta desde la primera hasta la llegada. */
  'alerta.repetir_minutos': RepetirMinutos.optional(),
  /** Almuerzo por motorista del día, repartido entre las motos que trabajaron; 0 = se anota como gasto. */
  'almuerzo.valor_motorista': MontoNoNegativo.optional(),
  /** Horómetro con foto de cada moto al abrir y al cerrar. */
  'horometro.obligatorio': z.boolean().optional(),
  'salida.permite_sin_pago': z.boolean(),
  'dueno.ve_preliminar': z.boolean(),
  'reapertura.dias_maximos': z.number().int().min(0),
  'clientes.meses_anonimizacion': z.number().int().min(1).max(120).optional(),
  /** La venta exige el contrato firmado. Opcional: falta en las jornadas abiertas antes del 22-dic-2026. */
  'contrato.obligatorio': z.boolean().optional(),
  // Obsoletos desde 20261219000400 (los datos están en `empresa`): solo los traen los snapshots de las
  // jornadas abiertas antes de esa migración, que deben seguir siendo válidos.
  'privacidad.razon_social': z.string().trim().max(120).optional(),
  'privacidad.nit': z.string().trim().max(40).optional(),
  'privacidad.contacto': z.string().trim().max(120).optional(),
});
export type ParametrosVigentes = z.infer<typeof ParametrosVigentes>;

export const PlanSnapshot = z.strictObject({
  id: z.number().int().positive(),
  nombre: z.string().min(1).max(40),
  minutos: z.number().int().min(1).max(480),
  valor: MontoNoNegativo,
});

export const TramoSnapshot = z.strictObject({
  desde: z.number().int().min(1),
  hasta: z.number().int().min(1),
  valor: MontoNoNegativo,
});

export const SnapshotJornada = z.strictObject({
  fecha: FechaLocal,
  parametros: ParametrosVigentes,
  planes: z.array(PlanSnapshot).min(1),
  tramos_planillera: z.array(TramoSnapshot).min(1),
  /** Porcentaje propio de la empresa por moto activa (RF-002), congelado para la jornada. */
  porcentaje_empresa_por_moto: z.record(Uuid, Pct),
});
export type SnapshotJornada = z.infer<typeof SnapshotJornada>;

/**
 * Proyección del snapshot en `GET /jornadas/actual/estado` (SEG-04): los roles con M01 L (todo)
 * reciben el snapshot completo; los roles de playa con alcance limitado reciben solo las tarifas y
 * parámetros operativos necesarios, sin porcentajes financieros internos ni tramos de planillera.
 */
export const ParametrosEstadoJornada = z.strictObject({
  'empresa.porcentaje': Pct.optional(),
  'motorista.porcentaje': Pct.optional(),
  'motorista.retiene_ahorro': z.boolean(),
  'motorista.reparto': RepartoMotoristas.optional(),
  'mantenimiento.porcentaje': Pct.optional(),
  'tarifa.valor_minuto': MontoNoNegativo,
  'tarifa.repite_bloque_60': z.boolean(),
  'exceso.tolerancia_minutos': z.number().int().min(0),
  'exceso.redondeo': z.literal('arriba'),
  'gasolina.precio_fijo_galon': MontoNoNegativo.optional(),
  'dron.porcentaje_empresa': Pct.optional(),
  'dron.recaudo_en_caja': z.boolean().optional(),
  'planillera.redondeo_hora': RedondeoPlanillera.optional(),
  'planillera.base': BasePlanillera.optional(),
  'planillera.reparto': RepartoPlanillera.optional(),
  'planillera.reparto_multiplo': MultiploReparto.optional(),
  'almuerzo.reparto': RepartoAlmuerzo.optional(),
  'planillera.valor_hora_adicional': MontoNoNegativo.optional(),
  'liquidacion.base_negativa': z.literal('cargo_dueno').optional(),
  'caja.tolerancia': MontoNoNegativo.optional(),
  'alerta.minutos_previos': z.number().int().min(0),
  'alerta.repetir_minutos': RepetirMinutos.optional(),
  'almuerzo.valor_motorista': MontoNoNegativo.optional(),
  'horometro.obligatorio': z.boolean().optional(),
  'salida.permite_sin_pago': z.boolean(),
  'dueno.ve_preliminar': z.boolean().optional(),
  'reapertura.dias_maximos': z.number().int().min(0).optional(),
  'clientes.meses_anonimizacion': z.number().int().min(1).max(120).optional(),
  'contrato.obligatorio': z.boolean().optional(),
  'privacidad.razon_social': z.string().trim().max(120).optional(),
  'privacidad.nit': z.string().trim().max(40).optional(),
  'privacidad.contacto': z.string().trim().max(120).optional(),
});

export const SnapshotEstadoJornada = z.strictObject({
  fecha: FechaLocal,
  parametros: ParametrosEstadoJornada,
  planes: z.array(PlanSnapshot).min(1),
  tramos_planillera: z.array(TramoSnapshot),
  porcentaje_empresa_por_moto: z.record(Uuid, Pct),
});
export type SnapshotEstadoJornada = z.infer<typeof SnapshotEstadoJornada>;
