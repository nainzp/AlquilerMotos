// T089 · Cobros (contracts/api-rest.md §5, RF-012, RF-013, RF-014, RF-021, RN-18).
import { z } from 'zod';
import { ConceptoPago, Instante, Monto, Pct, Uuid } from './comunes.js';
import { SobreEvento } from './eventos.js';

const Positivo = Monto.refine(
  (v) => !v.startsWith('-') && Number(v) > 0,
  'El valor debe ser mayor que 0',
);

/** Un pago de un servicio o de un registro de dron. La referencia la exigen los medios que la piden. */
export const PagoEntrada = z
  .strictObject({
    id: Uuid,
    servicio_id: Uuid.optional(),
    registro_dron_id: Uuid.optional(),
    concepto: ConceptoPago,
    medio_pago_id: z.number().int().positive(),
    valor: Positivo,
    referencia: z
      .string()
      .trim()
      .min(4, 'Referencia de 4 a 60 caracteres')
      .max(60)
      .nullable()
      .optional(),
    comprobante_id: Uuid.nullable().optional(),
    /** Solo efectivo: lo que entregó el cliente, para calcular el cambio. */
    recibido: Positivo.nullable().optional(),
  })
  .refine((p) => !!p.servicio_id !== !!p.registro_dron_id, {
    message: 'Indique el servicio o el registro de dron',
    path: ['servicio_id'],
  })
  .refine((p) => (p.concepto === 'dron') === !!p.registro_dron_id, {
    message: 'El concepto «dron» corresponde a un registro de dron',
    path: ['concepto'],
  });
export type PagoEntrada = z.infer<typeof PagoEntrada>;

export const PagoRespuesta = z.object({
  id: Uuid,
  servicio_id: Uuid.nullable(),
  registro_dron_id: Uuid.nullable(),
  concepto: ConceptoPago,
  medio_pago: z.object({ id: z.number().int(), nombre: z.string() }),
  /** Lo que abona al saldo. */
  valor: Monto,
  /** Lo que se cobró de más por el medio de pago; no abona al saldo ni entra en la liquidación. */
  recargo_pct: Pct,
  recargo: Monto,
  referencia: z.string().nullable(),
  comprobante_id: Uuid.nullable(),
  anulado: z.boolean(),
  anulado_motivo: z.string().nullable(),
  registrado_en: Instante,
  registrado_por: z.string().nullable(),
});
export type PagoRespuesta = z.infer<typeof PagoRespuesta>;

/** Respuesta de `POST /pagos`: el pago, el saldo que queda y el cambio si fue en efectivo. */
export const ResultadoPago = z.object({
  pago: PagoRespuesta,
  saldo: Monto,
  cambio: Monto.nullable(),
});
export type ResultadoPago = z.infer<typeof ResultadoPago>;

export const AnulacionPago = z.strictObject({
  motivo: z
    .string()
    .trim()
    .min(15, 'El motivo debe tener al menos 15 caracteres')
    .max(500, 'El motivo admite hasta 500 caracteres'),
  autorizacion: z
    .strictObject({
      usuario: z.string().trim().min(1).max(60),
      contrasena: z.string().min(1).max(200),
    })
    .optional(),
});
export type AnulacionPago = z.infer<typeof AnulacionPago>;

export const EventoCajaActualizada = SobreEvento.extend({
  medios: z.array(z.object({ medio_pago_id: z.number().int(), esperado: Monto })),
  total_esperado: Monto,
});
export type EventoCajaActualizada = z.infer<typeof EventoCajaActualizada>;
