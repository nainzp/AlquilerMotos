// T167, T169 · Centro de notificaciones y avisos *push* del navegador (RF-052, SRS 7.7 y 9.5).
import type { NotificacionRespuesta, Rol } from '@malibu/contratos';
import { ConfiguracionPush } from '@malibu/contratos';
import { api } from './api/cliente.js';
import { type Experiencia, puedeEntrar } from './sesion/experiencias.js';

export const CLAVE_NOTIFICACIONES = ['notificaciones'] as const;

/** SRS 7.7: la novedad reportada sale también como *toast* al jefe de playa y al administrador. */
export function saleComoToast(tipo: string, rol: Rol): boolean {
  return tipo === 'novedad' && (rol === 'jefe_playa' || rol === 'administrador');
}

/**
 * Pantalla a la que lleva la notificación, o `null` si el rol no entra a esa experiencia. Una novedad por aprobar se
 * abre en la playa si la persona está en la playa.
 */
export function destinoDe(
  n: Pick<NotificacionRespuesta, 'enlace'>,
  rol: Rol,
  enPlaya = false,
): string | null {
  const novedad = /^\/admin\/gastos-novedades\?.*\bnovedad=([0-9a-f-]+)/.exec(n.enlace ?? '')?.[1];
  if (novedad && enPlaya && puedeEntrar(rol, 'playa') && puedeEntrar(rol, 'admin')) {
    return `/playa/por-aprobar?novedad=${novedad}`;
  }
  const raiz = /^\/(playa|admin|dueno)(\/|$)/.exec(n.enlace ?? '')?.[1];
  return raiz && puedeEntrar(rol, raiz as Experiencia) ? n.enlace : null;
}

export const textoContador = (n: number) => (n > 99 ? '99+' : String(n));

// Avisos con la aplicación cerrada (T169) -----------------------------------------------------

export const ROLES_PUSH: readonly Rol[] = ['jefe_playa', 'planillero'];

const clavePreferencia = (usuarioId: string) => `malibu.push.${usuarioId}`;

/** La preferencia es de cada usuario en este dispositivo: al volver a ingresar se suscribe de nuevo. */
export function quierePush(usuarioId: string): boolean {
  try {
    return localStorage.getItem(clavePreferencia(usuarioId)) === '1';
  } catch {
    return false;
  }
}

function recordarPreferencia(usuarioId: string, activo: boolean): void {
  try {
    if (activo) localStorage.setItem(clavePreferencia(usuarioId), '1');
    else localStorage.removeItem(clavePreferencia(usuarioId));
  } catch {
    // Sin almacenamiento: vale hasta cerrar la sesión.
  }
}

export const admitePush = (): boolean =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** Clave pública VAPID (base64url) como la pide `pushManager.subscribe`. */
export function bytesDeClave(clave: string): Uint8Array<ArrayBuffer> {
  const base64 = clave.replace(/-/g, '+').replace(/_/g, '/');
  const binario = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
  return Uint8Array.from(binario, (c) => c.charCodeAt(0));
}

export const configuracionPush = () =>
  api.get('/notificaciones/push', { esquema: ConfiguracionPush });

const mismaClave = (a: ArrayBuffer | null | undefined, b: Uint8Array) =>
  a ? new Uint8Array(a).every((v, i) => v === b[i]) && a.byteLength === b.length : false;

/** Suscribe este dispositivo. El permiso se pide solo si la persona activó la opción. */
export async function activarPush(usuarioId: string, clavePublica: string): Promise<void> {
  if ((await Notification.requestPermission()) !== 'granted') {
    throw new Error('El navegador no dio permiso para mostrar avisos. Actívelo en sus ajustes.');
  }
  const registro = await navigator.serviceWorker.getRegistration();
  if (!registro) throw new Error('Los avisos funcionan con la aplicación instalada o publicada.');
  const clave = bytesDeClave(clavePublica);
  let suscripcion = await registro.pushManager.getSubscription();
  // Si el servidor cambió de claves, la suscripción anterior ya no sirve.
  if (suscripcion && !mismaClave(suscripcion.options.applicationServerKey, clave)) {
    await suscripcion.unsubscribe();
    suscripcion = null;
  }
  suscripcion ??= await registro.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: clave,
  });
  const { endpoint, keys } = suscripcion.toJSON();
  await api.post('/notificaciones/suscripcion', { endpoint, keys });
  recordarPreferencia(usuarioId, true);
}

export async function desactivarPush(usuarioId: string): Promise<void> {
  recordarPreferencia(usuarioId, false);
  const registro = await navigator.serviceWorker.getRegistration();
  const suscripcion = await registro?.pushManager.getSubscription();
  if (!suscripcion) return;
  await api.solicitar('DELETE', '/notificaciones/suscripcion', {
    cuerpo: { endpoint: suscripcion.endpoint },
  });
  await suscripcion.unsubscribe();
}

/** Al cerrar sesión: retira la suscripción local del navegador sin depender de la red. */
export async function desuscribirPushLocal(): Promise<void> {
  if (!admitePush()) return;
  const registro = await navigator.serviceWorker.getRegistration();
  const suscripcion = await registro?.pushManager.getSubscription();
  await suscripcion?.unsubscribe();
}

/** Al ingresar: repone la suscripción de quien la tenía activa (el cierre de sesión la retira). */
export async function reponerPush(usuarioId: string, rol: Rol): Promise<void> {
  if (!ROLES_PUSH.includes(rol) || !quierePush(usuarioId) || !admitePush()) return;
  if (Notification.permission !== 'granted') return;
  const { clave_publica } = await configuracionPush();
  if (clave_publica) await activarPush(usuarioId, clave_publica);
}
