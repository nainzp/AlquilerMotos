// T162, T169 · Centro de notificaciones (contracts/api-rest.md §9, RF-052) y suscripciones Web Push (SRS 9.5).
import { z } from 'zod';
import { Instante } from './comunes.js';

const IdNotificacion = z.string().regex(/^\d{1,19}$/, 'Identificador de notificación');
export const ParametroNotificacion = IdNotificacion;

export const NotificacionRespuesta = z.object({
  id: IdNotificacion,
  tipo: z.string(),
  titulo: z.string(),
  cuerpo: z.string().nullable(),
  enlace: z.string().nullable(),
  creada_en: Instante,
  leida: z.boolean(),
});
export type NotificacionRespuesta = z.infer<typeof NotificacionRespuesta>;

/** `GET /notificaciones`: las del usuario y las de su rol, de los últimos 30 días. */
export const ListadoNotificaciones = z.object({
  datos: z.array(NotificacionRespuesta),
  no_leidas: z.number().int().min(0),
});
export type ListadoNotificaciones = z.infer<typeof ListadoNotificaciones>;

export const ConsultaNotificaciones = z.object({
  limite: z.coerce.number().int().min(1).max(100).default(30),
});
export type ConsultaNotificaciones = z.infer<typeof ConsultaNotificaciones>;

/** Respuesta de marcar como leída: lo que queda en el contador de la campana. */
export const NotificacionesLeidas = z.object({ no_leidas: z.number().int().min(0) });
export type NotificacionesLeidas = z.infer<typeof NotificacionesLeidas>;

/** `GET /notificaciones/push`: clave pública VAPID, o `null` si el servidor no tiene las claves. */
export const ConfiguracionPush = z.object({ clave_publica: z.string().nullable() });
export type ConfiguracionPush = z.infer<typeof ConfiguracionPush>;

const Base64Url = z.string().regex(/^[A-Za-z0-9_-]+={0,2}$/, 'Clave de la suscripción inválida');

/**
 * Dirección del servicio de *push* del navegador. El servidor le envía peticiones: solo https y solo a los
 * servicios de los navegadores (Chrome y Edge, Firefox, Windows y Safari), nunca a otra dirección.
 */
const EndpointPush = z
  .url({
    protocol: /^https$/,
    hostname:
      /(^|\.)(googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)$/,
    error: 'El navegador usa un servicio de avisos que no está admitido',
  })
  .max(1000, 'Dirección demasiado larga');

/** `POST /notificaciones/suscripcion`: lo que entrega `PushSubscription.toJSON()`. */
export const SuscripcionPushEntrada = z.strictObject({
  endpoint: EndpointPush,
  keys: z.strictObject({ p256dh: Base64Url.max(200), auth: Base64Url.max(100) }),
});
export type SuscripcionPushEntrada = z.infer<typeof SuscripcionPushEntrada>;

/** `DELETE /notificaciones/suscripcion`. */
export const BajaPushEntrada = z.strictObject({ endpoint: EndpointPush });
export type BajaPushEntrada = z.infer<typeof BajaPushEntrada>;
