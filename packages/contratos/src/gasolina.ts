// T106 · Gasolina (contracts/api-rest.md §4 y §6, RF-023 a RF-025, RN-12, S-11): tanqueos a precio fijo,
// compras del día y precio real del galón.
import { z } from 'zod';
import { ConsultaPaginada, FechaLocal, Galones, Instante, Monto, Uuid } from './comunes.js';
import {
  GalonesPositivos,
  MontoPositivo,
  Referencia,
  ReferenciaMedio,
  ReferenciaUsuario,
} from './registros.js';

/** El precio por galón no viaja: es el fijo del snapshot de la jornada (principio II). */
export const TanqueoEntrada = z.strictObject({
  id: Uuid,
  moto_id: Uuid,
  galones: GalonesPositivos,
  recibo_id: Uuid.nullable().optional(),
});
export type TanqueoEntrada = z.infer<typeof TanqueoEntrada>;

/** Marca o libera la moto «tanqueando» mientras el formulario de tanqueo está abierto (RF-023). */
export const MotoTanqueando = z.strictObject({ tanqueando: z.boolean() });
export type MotoTanqueando = z.infer<typeof MotoTanqueando>;

export const EstadoTanqueo = z.enum(['pendiente', 'aprobado', 'anulado']);
export type EstadoTanqueo = z.infer<typeof EstadoTanqueo>;

export const TanqueoRespuesta = z.object({
  id: Uuid,
  jornada_id: Uuid,
  moto: Referencia,
  galones: Galones,
  precio_galon: Monto,
  valor: Monto,
  recibo_id: Uuid.nullable(),
  estado: EstadoTanqueo,
  registrado_en: Instante,
  registrado_por: ReferenciaUsuario,
  aprobado_por: ReferenciaUsuario.nullable(),
  aprobado_en: Instante.nullable(),
  anulado_motivo: z.string().nullable(),
});
export type TanqueoRespuesta = z.infer<typeof TanqueoRespuesta>;

export const ConsultaTanqueos = ConsultaPaginada.extend({
  jornada_id: Uuid.optional(),
  moto_id: Uuid.optional(),
  estado: EstadoTanqueo.optional(),
});
export type ConsultaTanqueos = z.infer<typeof ConsultaTanqueos>;

export const CompraGasolinaEntrada = z.strictObject({
  id: Uuid.optional(),
  galones: GalonesPositivos,
  valor: MontoPositivo,
  proveedor: z.string().trim().min(2).max(80).nullable().optional(),
  /** Si se indica, la compra sale de la caja por ese medio (egreso). */
  medio_pago_id: z.number().int().positive().nullable().optional(),
  soporte_id: Uuid.nullable().optional(),
});
export type CompraGasolinaEntrada = z.infer<typeof CompraGasolinaEntrada>;

export const CompraGasolinaRespuesta = z.object({
  id: Uuid,
  jornada_id: Uuid,
  galones: Galones,
  valor: Monto,
  /** Valor ÷ galones, con dos decimales. */
  precio_galon: Monto,
  proveedor: z.string().nullable(),
  medio_pago: ReferenciaMedio.nullable(),
  soporte_id: Uuid.nullable(),
  anulado: z.boolean(),
  anulado_motivo: z.string().nullable(),
  registrado_en: Instante,
  registrado_por: ReferenciaUsuario,
});
export type CompraGasolinaRespuesta = z.infer<typeof CompraGasolinaRespuesta>;

export const ConsultaCompras = ConsultaPaginada.extend({ jornada_id: Uuid.optional() });
export type ConsultaCompras = z.infer<typeof ConsultaCompras>;

/** `PUT /jornadas/{id}/precio-real-galon`: el motivo es obligatorio si difiere del sugerido. */
export const PrecioRealEntrada = z.strictObject({
  precio: MontoPositivo,
  motivo: z
    .string()
    .trim()
    .min(15, 'El motivo debe tener al menos 15 caracteres')
    .max(300, 'El motivo admite hasta 300 caracteres')
    .optional(),
});
export type PrecioRealEntrada = z.infer<typeof PrecioRealEntrada>;

export const GasolinaMoto = z.object({
  moto: Referencia,
  tanqueos: z.number().int().min(0),
  galones: Galones,
  /** Galones × precio fijo: lo que se carga a la moto en la liquidación (RN-08). */
  valor_precio_fijo: Monto,
  costo_real: Monto.nullable(),
  diferencia: Monto.nullable(),
});
export type GasolinaMoto = z.infer<typeof GasolinaMoto>;

/** `GET /jornadas/{id}/gasolina` (RF-025, O-06). Sin precio real, costo y diferencia son nulos. */
export const GasolinaJornada = z.object({
  jornada_id: Uuid,
  fecha: FechaLocal,
  precio_fijo_galon: Monto,
  por_moto: z.array(GasolinaMoto),
  galones: Galones,
  valor_precio_fijo: Monto,
  tanqueos_pendientes: z.number().int().min(0),
  compras: z.object({
    cantidad: z.number().int().min(0),
    galones: Galones,
    valor: Monto,
  }),
  /** S-11: promedio ponderado de las compras del día o, si no hubo, la última compra registrada. */
  precio_sugerido: Monto.nullable(),
  precio_real: Monto.nullable(),
  precio_real_motivo: z.string().nullable(),
  costo_real: Monto.nullable(),
  diferencia: Monto.nullable(),
  /** Diferencia acumulada del mes hasta esta jornada (jornadas con precio real). */
  diferencia_mes: Monto,
});
export type GasolinaJornada = z.infer<typeof GasolinaJornada>;
