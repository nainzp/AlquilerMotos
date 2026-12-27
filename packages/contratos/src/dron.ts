// T106 · Dron (contracts/api-rest.md §6, RF-030, RN-10): lo producido, el 20 % de la empresa y los cobros
// por medio. Con `dron.recaudo_en_caja` los pagos suman lo producido; sin él, solo lo de la empresa.
import { z } from 'zod';
import { ConsultaPaginada, Instante, Monto, Paginado, Pct, Uuid } from './comunes.js';
import { PagoRespuesta } from './pagos.js';
import { MontoPositivo, ReferenciaUsuario } from './registros.js';

export const PagoDronEntrada = z.strictObject({
  id: Uuid,
  medio_pago_id: z.number().int().positive(),
  valor: MontoPositivo,
  referencia: z
    .string()
    .trim()
    .min(4, 'Referencia de 4 a 60 caracteres')
    .max(60)
    .nullable()
    .optional(),
  comprobante_id: Uuid.nullable().optional(),
});
export type PagoDronEntrada = z.infer<typeof PagoDronEntrada>;

export const RegistroDronEntrada = z.strictObject({
  id: Uuid.optional(),
  operador_nombre: z.string().trim().min(3, 'Indique el operador').max(120),
  descripcion: z.string().trim().max(200).nullable().optional(),
  valor_producido: MontoPositivo,
  pagos: z.array(PagoDronEntrada).max(10).default([]),
});
export type RegistroDronEntrada = z.infer<typeof RegistroDronEntrada>;

export const RegistroDronRespuesta = z.object({
  id: Uuid,
  jornada_id: Uuid,
  operador_nombre: z.string(),
  descripcion: z.string().nullable(),
  valor_producido: Monto,
  pct_empresa: Pct,
  valor_empresa: Monto,
  valor_operador: Monto,
  recaudo_en_caja: z.boolean(),
  /** Alquiler con el que se contrató; `null` si se registró aparte. */
  servicio: z
    .object({ id: Uuid, cliente: z.string().nullable(), moto: z.string().nullable() })
    .nullable()
    .default(null),
  pagos: z.array(PagoRespuesta),
  anulado: z.boolean(),
  anulado_motivo: z.string().nullable(),
  creado_en: Instante,
  creado_por: ReferenciaUsuario,
});
export type RegistroDronRespuesta = z.infer<typeof RegistroDronRespuesta>;

export const ConsultaDron = ConsultaPaginada.extend({ jornada_id: Uuid.optional() });
export type ConsultaDron = z.infer<typeof ConsultaDron>;

/** Listado con los KPIs de O-08 (sin anulados). */
export const ListadoDron = Paginado(RegistroDronRespuesta).extend({
  kpis: z.object({ producido: Monto, empresa: Monto, operador: Monto }),
});
export type ListadoDron = z.infer<typeof ListadoDron>;
