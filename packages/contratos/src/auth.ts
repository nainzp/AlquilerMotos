// Autenticación y sesión (contracts/api-rest.md §2, RF-057, RF-058).
import { z } from 'zod';
import { Instante, Rol, Uuid } from './comunes.js';

export const IngresarEntrada = z.strictObject({
  usuario: z.string().trim().min(1).max(60),
  contrasena: z.string().min(1).max(200),
  dispositivo_id: Uuid.optional(),
});
export type IngresarEntrada = z.infer<typeof IngresarEntrada>;

export const UsuarioIngreso = z.object({
  id: Uuid,
  nombre: z.string(),
  rol: Rol,
  debe_cambiar_clave: z.boolean(),
});

/** El token de renovación viaja solo en la *cookie* HttpOnly, nunca en el cuerpo. */
export const IngresoRespuesta = z.object({
  token_acceso: z.string().min(1),
  expira_en: Instante,
  usuario: UsuarioIngreso,
  /** Secreto del dispositivo emitido una sola vez al registrarlo (SEG-01). */
  dispositivo_secreto: z.string().min(1).optional(),
});
export type IngresoRespuesta = z.infer<typeof IngresoRespuesta>;

export const RenovarRespuesta = z.object({ token_acceso: z.string().min(1), expira_en: Instante });
export type RenovarRespuesta = z.infer<typeof RenovarRespuesta>;

export const CambiarClaveEntrada = z.strictObject({
  actual: z.string().min(1).max(200),
  nueva: z.string().min(1).max(200),
});
export type CambiarClaveEntrada = z.infer<typeof CambiarClaveEntrada>;

export const AccionPermiso = z.enum(['C', 'L', 'A', 'N', 'P', 'E']);
export const AlcancePermiso = z.enum(['todo', 'propio', 'tarifas']);
/** Permisos efectivos del rol: módulo (M01…M19) → acción → alcance (SRS 3.3). */
export const PermisosEfectivos = z.record(
  z.string().regex(/^M\d{2}$/),
  z.partialRecord(AccionPermiso, AlcancePermiso),
);

export const YoRespuesta = z.object({
  id: Uuid,
  usuario: z.string(),
  nombre: z.string(),
  rol: Rol,
  debe_cambiar_clave: z.boolean(),
  empleado_id: Uuid.nullable(),
  dueno_id: Uuid.nullable(),
  permisos: PermisosEfectivos,
});
export type YoRespuesta = z.infer<typeof YoRespuesta>;

/** Respuesta vacía (204 No Content). */
export const SinContenido = z.undefined();

export const SaludRespuesta = z.object({ estado: z.literal('ok'), base: z.literal('ok') });
export type SaludRespuesta = z.infer<typeof SaludRespuesta>;

/** `GET /metricas`: texto en el formato de exposición de Prometheus (T174). */
export const TextoMetricas = z.string().includes('malibu_http_peticiones_duracion_segundos');
export type TextoMetricas = z.infer<typeof TextoMetricas>;
