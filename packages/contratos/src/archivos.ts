// Archivos e imágenes (SRS 9.1, contracts/api-rest.md §10): carga directa al bucket privado con URL
// firmada de 10 minutos y confirmación con verificación de tamaño, hash y magic bytes.
import { z } from 'zod';
import { Instante, TipoArchivo, Uuid } from './comunes.js';

export const MimeArchivo = z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
export const TAMANO_MAXIMO_ARCHIVO = 10 * 1024 * 1024;

export const SolicitudArchivoEntrada = z.strictObject({
  tipo: TipoArchivo,
  mime: MimeArchivo,
  tamano_bytes: z.number().int().positive().max(TAMANO_MAXIMO_ARCHIVO),
  sha256: z.string().regex(/^[0-9a-f]{64}$/, 'SHA-256 en hexadecimal (minúsculas)'),
  nombre_original: z.string().trim().min(1).max(200).optional(),
  /** Jornada a la que pertenece el registro dueño (para la ruta del objeto). */
  jornada_id: Uuid.optional(),
});
export type SolicitudArchivoEntrada = z.infer<typeof SolicitudArchivoEntrada>;

export const SolicitudArchivoRespuesta = z.object({
  archivo_id: Uuid,
  url_put: z.url(),
  /** Cabeceras que el cliente debe enviar tal cual en el PUT (forman parte de la firma). */
  cabeceras: z.record(z.string(), z.string()),
  expira_en: Instante,
});
export type SolicitudArchivoRespuesta = z.infer<typeof SolicitudArchivoRespuesta>;

export const ArchivoConfirmado = z.object({
  id: Uuid,
  tipo: TipoArchivo,
  mime: MimeArchivo,
  tamano_bytes: z.number().int().positive(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  confirmado_en: Instante,
});
export type ArchivoConfirmado = z.infer<typeof ArchivoConfirmado>;

export const UrlArchivoRespuesta = z.object({ url_get: z.url(), expira_en: Instante });
export type UrlArchivoRespuesta = z.infer<typeof UrlArchivoRespuesta>;
