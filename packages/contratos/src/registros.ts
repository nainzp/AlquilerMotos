// T106 · Piezas comunes de los registros de la historia 3 (tanqueos, compras, gastos, novedades y
// dron): montos positivos, anulación con motivo (RN-18) y referencias breves a moto, medio y persona.
import { z } from 'zod';
import { Galones, Monto, Uuid } from './comunes.js';

/** Monto mayor que 0 (valor de un gasto, una compra o un cobro). */
export const MontoPositivo = Monto.refine(
  (v) => !v.startsWith('-') && Number(v) > 0,
  'El valor debe ser mayor que 0',
);

/** Galones mayores que 0, con hasta dos decimales. */
export const GalonesPositivos = Galones.refine(
  (v) => Number(v) > 0,
  'Los galones deben ser mayores que 0',
);

/** Anulación de un tanqueo, una compra, un gasto o un registro del dron (RN-18). */
export const AnulacionRegistro = z.strictObject({
  motivo: z
    .string()
    .trim()
    .min(15, 'El motivo debe tener al menos 15 caracteres')
    .max(500, 'El motivo admite hasta 500 caracteres'),
});
export type AnulacionRegistro = z.infer<typeof AnulacionRegistro>;

export const Referencia = z.object({ id: Uuid, nombre: z.string() });
export const ReferenciaMedio = z.object({ id: z.number().int(), nombre: z.string() });
/** Persona que registró, aprobó o resolvió (puede faltar si el usuario se eliminó). */
export const ReferenciaUsuario = z.object({ id: Uuid.nullable(), nombre: z.string().nullable() });
