// T106 · Novedades (contracts/api-rest.md §6, RF-028, RF-029, RN-04): reporte con hasta 5 fotos y ajuste
// de valor con signo; la resuelve otro usuario (JP sin ajuste, ADM con o sin ajuste).
import { z } from 'zod';
import { ConsultaPaginada, EstadoNovedad, Instante, Monto, Uuid } from './comunes.js';
import { SobreEvento } from './eventos.js';
import { Referencia, ReferenciaMedio, ReferenciaUsuario } from './registros.js';

export const MAXIMO_FOTOS_NOVEDAD = 5;

export const NovedadEntrada = z.strictObject({
  id: Uuid,
  tipo_novedad_id: z.number().int().positive(),
  moto_id: Uuid.nullable().optional(),
  servicio_id: Uuid.nullable().optional(),
  /** Medio afectado, para los descuadres de caja. */
  medio_pago_id: z.number().int().positive().nullable().optional(),
  /** Empleado responsable, si lo hay. */
  responsable: Uuid.nullable().optional(),
  descripcion: z
    .string()
    .trim()
    .min(10, 'La descripción tiene de 10 a 1.000 caracteres')
    .max(1000, 'La descripción tiene de 10 a 1.000 caracteres'),
  /** Ajuste propuesto al valor del servicio, con signo (RN-04). */
  valor_ajuste: Monto.optional(),
  archivos: z
    .array(Uuid)
    .max(MAXIMO_FOTOS_NOVEDAD, `Hasta ${MAXIMO_FOTOS_NOVEDAD} fotos`)
    .refine((a) => new Set(a).size === a.length, 'Fotos repetidas')
    .default([]),
});
export type NovedadEntrada = z.infer<typeof NovedadEntrada>;

export const TipoNovedadBreve = z.object({
  id: z.number().int(),
  codigo: z.string(),
  nombre: z.string(),
  requiere_foto: z.boolean(),
  permite_ajuste_valor: z.boolean(),
});
export type TipoNovedadBreve = z.infer<typeof TipoNovedadBreve>;

export const NovedadRespuesta = z.object({
  id: Uuid,
  jornada_id: Uuid,
  tipo: TipoNovedadBreve,
  moto: Referencia.nullable(),
  servicio_id: Uuid.nullable(),
  medio_pago: ReferenciaMedio.nullable(),
  responsable: Referencia.nullable(),
  descripcion: z.string(),
  valor_ajuste: Monto,
  estado: EstadoNovedad,
  archivos: z.array(Uuid),
  reportado_en: Instante,
  reportado_por: ReferenciaUsuario,
  resuelto_en: Instante.nullable(),
  resuelto_por: ReferenciaUsuario.nullable(),
  comentario_resolucion: z.string().nullable(),
  /**
   * Dinero que aún hay que devolver al cliente en el servicio de una novedad de devolución sin resolver (RF-074), o
   * `null` si no falta. Se resuelve registrando la devolución, no aprobando la novedad.
   */
  devolucion_pendiente: Monto.nullable(),
});
export type NovedadRespuesta = z.infer<typeof NovedadRespuesta>;

/** Por defecto, las «reportadas» (O-07). */
export const ConsultaNovedades = ConsultaPaginada.extend({
  jornada_id: Uuid.optional(),
  moto_id: Uuid.optional(),
  servicio_id: Uuid.optional(),
  estado: z.union([EstadoNovedad, z.literal('todas')]).default('reportada'),
});
export type ConsultaNovedades = z.infer<typeof ConsultaNovedades>;

export const ResolucionNovedad = z.strictObject({
  decision: z.enum(['aprobar', 'rechazar']),
  comentario: z
    .string()
    .trim()
    .min(3, 'El comentario tiene de 3 a 500 caracteres')
    .max(500, 'El comentario tiene de 3 a 500 caracteres'),
});
export type ResolucionNovedad = z.infer<typeof ResolucionNovedad>;

/**
 * `POST /novedades/{id}/autorizar` (RF-029): la resuelve otra persona con su usuario y contraseña en el mismo
 * equipo, sin cerrar la sesión de quien la está atendiendo.
 */
export const AutorizacionNovedad = ResolucionNovedad.extend({
  autorizacion: z.strictObject({
    usuario: z.string().trim().min(1).max(60),
    contrasena: z.string().min(1).max(200),
  }),
});
export type AutorizacionNovedad = z.infer<typeof AutorizacionNovedad>;

/** `POST /novedades/{id}/avisar`: a quiénes se les pidió resolverla. */
export const AvisoNovedad = z.object({ avisados: z.array(z.string()) });
export type AvisoNovedad = z.infer<typeof AvisoNovedad>;

/** `novedad.creada` y `novedad.resuelta` (contracts/eventos-tiempo-real.md §3). */
export const EventoNovedad = SobreEvento.extend({
  id: Uuid,
  tipo: z.string(),
  moto_id: Uuid.nullable(),
  servicio_id: Uuid.nullable(),
  estado: EstadoNovedad,
  valor_ajuste: Monto,
});
export type EventoNovedad = z.infer<typeof EventoNovedad>;
