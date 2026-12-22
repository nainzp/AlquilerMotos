// Configuración de la API desde variables de entorno (.env de la raíz en desarrollo). Ningún secreto
// en el código (principio VI).
import { z } from 'zod';

/** Una variable escrita sin valor en el `.env` cuenta como ausente. */
const opcional = z
  .string()
  .optional()
  .transform((v) => v?.trim() || undefined);

const Esquema = z
  .object({
    DATABASE_URL: z.string().min(1),
    /** Conexión de solo lectura con rol `app_reportes` para reportes pesados (opcional). */
    DATABASE_URL_REPORTES: opcional,
    JWT_CLAVE: z.string().min(32, 'JWT_CLAVE debe tener al menos 32 caracteres'),
    JWT_KID: z.string().min(1).default('dev-1'),
    ORIGEN_APP: z.string().default('http://localhost:5173'),
    /** Configuración de `trust proxy` de Express (en Docker con Caddy: `loopback, uniquelocal` o `1`). */
    CONFIAR_PROXY: z.string().default('loopback'),
    PUERTO_API: z.coerce.number().int().default(3000),
    TZ_NEGOCIO: z.string().default('America/Bogota'),
    S3_ENDPOINT: z.string().optional(),
    S3_BUCKET: z.string().default('malibu-archivos'),
    S3_ACCESO: z.string().optional(),
    S3_SECRETO: z.string().optional(),
    S3_REGION: z.string().default('us-east-1'),
    /** Desactiva la cola de trabajos (pg-boss), por ejemplo en pruebas que no la usan. */
    TRABAJOS_DESACTIVADOS: z.enum(['true', 'false']).default('false'),
    /** Navegador para los PDF (RF-045); sin él, el de Playwright, Chrome o Edge. */
    PDF_NAVEGADOR: z.string().optional(),
    /** Avisos push (SRS 9.5): sin las dos claves quedan apagados. Contacto: `mailto:` o `https://`. */
    VAPID_PUBLICA: opcional,
    VAPID_PRIVADA: opcional,
    VAPID_CONTACTO: opcional,
    NODE_ENV: z.string().default('development'),
    /** Límites por minuto (R-18): inicio de sesión por IP y resto de la API por usuario. */
    LIMITE_INGRESO_MIN: z.coerce.number().int().positive().default(10),
    LIMITE_API_MIN: z.coerce.number().int().positive().default(300),
    // T174: token del recolector de métricas (GET /metricas); sin él, el endpoint no existe.
    METRICAS_TOKEN: z.preprocess(
      (v) => (v === '' ? undefined : v),
      z.string().min(24, 'METRICAS_TOKEN debe tener al menos 24 caracteres').optional(),
    ),
    LOG_NIVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
  })
  .superRefine((c, ctx) => {
    const tieneVapid = Boolean(c.VAPID_PUBLICA || c.VAPID_PRIVADA);
    if (tieneVapid) {
      if (!c.VAPID_PUBLICA || !c.VAPID_PRIVADA) {
        ctx.addIssue({
          code: 'custom',
          path: ['VAPID_PUBLICA'],
          message: 'Debe definir VAPID_PUBLICA y VAPID_PRIVADA juntas',
        });
      }
      if (
        c.VAPID_CONTACTO &&
        !c.VAPID_CONTACTO.startsWith('mailto:') &&
        !c.VAPID_CONTACTO.startsWith('https://')
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['VAPID_CONTACTO'],
          message: 'VAPID_CONTACTO debe iniciar con mailto: o https://',
        });
      }
      if (c.NODE_ENV === 'production' && !c.VAPID_CONTACTO) {
        ctx.addIssue({
          code: 'custom',
          path: ['VAPID_CONTACTO'],
          message: 'En producción VAPID_CONTACTO es obligatorio cuando VAPID está activo',
        });
      }
    }
    if (c.NODE_ENV === 'production') {
      if (!c.ORIGEN_APP.startsWith('https://')) {
        ctx.addIssue({
          code: 'custom',
          path: ['ORIGEN_APP'],
          message: 'En producción ORIGEN_APP debe usar https://',
        });
      }
      if (c.JWT_KID === 'dev-1') {
        ctx.addIssue({
          code: 'custom',
          path: ['JWT_KID'],
          message: 'En producción JWT_KID no puede ser el valor de desarrollo dev-1',
        });
      }
      if (c.S3_ENDPOINT && (!c.S3_ACCESO || !c.S3_SECRETO)) {
        ctx.addIssue({
          code: 'custom',
          path: ['S3_ACCESO'],
          message: 'En producción S3_ENDPOINT exige S3_ACCESO y S3_SECRETO',
        });
      }
    }
  });

export type Configuracion = z.infer<typeof Esquema>;
export const CONFIG = Symbol('CONFIG');

export function leerConfiguracion(entorno: NodeJS.ProcessEnv = process.env): Configuracion {
  const resultado = Esquema.safeParse(entorno);
  if (!resultado.success) {
    const faltan = resultado.error.issues
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join('; ');
    throw new Error(`Configuración inválida: ${faltan}`);
  }
  return resultado.data;
}
