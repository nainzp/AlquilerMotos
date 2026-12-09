// T106 · Gastos de playa (contracts/api-rest.md §6, RF-026): almuerzo y otros gastos por moto entran en
// la liquidación; con medio de pago el gasto es un egreso de caja.
import { z } from 'zod';
import { ConsultaPaginada, Instante, Monto, Uuid } from './comunes.js';
import { ColumnaLiquidacion } from './catalogos.js';
import { MontoPositivo, Referencia, ReferenciaMedio, ReferenciaUsuario } from './registros.js';

export const GastoEntrada = z.strictObject({
  id: Uuid,
  tipo_gasto_id: z.number().int().positive(),
  /** Obligatoria si el tipo entra en la liquidación (almuerzo, otros gastos de playa). */
  moto_id: Uuid.nullable().optional(),
  valor: MontoPositivo,
  descripcion: z
    .string()
    .trim()
    .min(3, 'La descripción tiene de 3 a 200 caracteres')
    .max(200, 'La descripción tiene de 3 a 200 caracteres'),
  medio_pago_id: z.number().int().positive().nullable().optional(),
  soporte_id: Uuid.nullable().optional(),
});
export type GastoEntrada = z.infer<typeof GastoEntrada>;

export const TipoGastoBreve = z.object({
  id: z.number().int(),
  codigo: z.string(),
  nombre: z.string(),
  columna_liquidacion: ColumnaLiquidacion.nullable(),
});
export type TipoGastoBreve = z.infer<typeof TipoGastoBreve>;

export const GastoRespuesta = z.object({
  id: Uuid,
  jornada_id: Uuid,
  tipo: TipoGastoBreve,
  moto: Referencia.nullable(),
  valor: Monto,
  descripcion: z.string(),
  medio_pago: ReferenciaMedio.nullable(),
  soporte_id: Uuid.nullable(),
  anulado: z.boolean(),
  anulado_motivo: z.string().nullable(),
  registrado_en: Instante,
  registrado_por: ReferenciaUsuario,
});
export type GastoRespuesta = z.infer<typeof GastoRespuesta>;

export const ConsultaGastos = ConsultaPaginada.extend({
  jornada_id: Uuid.optional(),
  moto_id: Uuid.optional(),
});
export type ConsultaGastos = z.infer<typeof ConsultaGastos>;
