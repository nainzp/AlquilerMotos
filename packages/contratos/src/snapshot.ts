// T027 · Snapshot de parámetros de la jornada (data-model.md §6, RN-21). Se guarda al abrir la jornada
// en jornada.parametros_snapshot y la liquidación usa siempre esa copia.
import { z } from 'zod';
import { Monto, Pct, FechaLocal, Uuid } from './comunes.js';

const MontoNoNegativo = Monto.refine((v) => !v.startsWith('-'), 'El monto no puede ser negativo');

/**
 * Los 20 parámetros de SRS 6.5, con montos y porcentajes como texto decimal. `clientes.meses_anonimizacion`
 * (RNF-17, T175) es opcional porque las jornadas abiertas antes de crearlo no lo tienen en su snapshot.
 */
export const ParametrosVigentes = z.strictObject({
  'empresa.porcentaje': Pct,
  'motorista.porcentaje': Pct,
  'motorista.retiene_ahorro': z.boolean(),
  'mantenimiento.porcentaje': Pct,
  'tarifa.valor_minuto': MontoNoNegativo,
  'tarifa.repite_bloque_60': z.boolean(),
  'exceso.tolerancia_minutos': z.number().int().min(0),
  'exceso.redondeo': z.literal('arriba'),
  'gasolina.precio_fijo_galon': MontoNoNegativo,
  'dron.porcentaje_empresa': Pct,
  'dron.recaudo_en_caja': z.boolean(),
  'planillera.redondeo_hora': z.enum(['arriba', 'abajo']),
  'planillera.valor_hora_adicional': MontoNoNegativo,
  'liquidacion.base_negativa': z.literal('cargo_dueno'),
  'caja.tolerancia': MontoNoNegativo,
  'alerta.minutos_previos': z.number().int().min(0),
  'salida.permite_sin_pago': z.boolean(),
  'dueno.ve_preliminar': z.boolean(),
  'reapertura.dias_maximos': z.number().int().min(0),
  'clientes.meses_anonimizacion': z.number().int().min(1).max(120).optional(),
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
