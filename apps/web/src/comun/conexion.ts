// Estado de la conexión para el indicador y la operación sin señal. `navigator.onLine` solo dice si hay
// red: con barras pero sin datos (lo común en la playa) sigue en `true`, así que también cuenta si la
// última petición llegó al servidor. Mientras no llegue se pregunta por `/salud` cada 10 s.
import { useSyncExternalStore } from 'react';

const SONDEO_MS = 10_000;
const oyentes = new Set<() => void>();
let alcanzable = true;
let sonda: ReturnType<typeof setInterval> | null = null;
let preguntar: (() => void) | null = null;
let sondeando = false;
let alRecuperar: (() => void) | null = null;

// Cuando vuelve la red se pregunta de inmediato, sin esperar al siguiente sondeo.
if (typeof window !== 'undefined') window.addEventListener('online', () => preguntar?.());

export function enLinea(): boolean {
  return alcanzable && (typeof navigator === 'undefined' || navigator.onLine !== false);
}

/** El cliente de la API informa si la última petición obtuvo respuesta del servidor. */
export function informarAlcance(llego: boolean, sondear?: () => Promise<unknown>): void {
  if (llego === alcanzable) return;
  alcanzable = llego;
  if (llego) {
    if (sonda) clearInterval(sonda);
    sonda = preguntar = null;
    sondeando = false;
    alRecuperar?.();
  } else if (sondear && !sonda) {
    preguntar = () => {
      if (sondeando) return;
      sondeando = true;
      void sondear()
        .catch(() => undefined)
        .finally(() => {
          sondeando = false;
        });
    };
    sonda = setInterval(preguntar, SONDEO_MS);
  }
  for (const aviso of oyentes) aviso();
}

/** Al volver la señal: renovar la sesión, sincronizar la cola y refrescar las consultas. */
export function cuandoVuelva(accion: (() => void) | null): void {
  alRecuperar = accion;
}

function suscribir(aviso: () => void): () => void {
  oyentes.add(aviso);
  window.addEventListener('online', aviso);
  window.addEventListener('offline', aviso);
  return () => {
    oyentes.delete(aviso);
    window.removeEventListener('online', aviso);
    window.removeEventListener('offline', aviso);
  };
}

export function useEnLinea(): boolean {
  return useSyncExternalStore(suscribir, enLinea, () => true);
}

/** Alto contraste (SRS 7.3): recordado por dispositivo y aplicado como clase en <html>. */
export const CLAVE_ALTO_CONTRASTE = 'malibu.alto_contraste';

export function aplicarAltoContraste(activo: boolean): void {
  document.documentElement.classList.toggle('alto-contraste', activo);
  try {
    localStorage.setItem(CLAVE_ALTO_CONTRASTE, activo ? '1' : '0');
  } catch {
    // Sin almacenamiento: vale para esta sesión.
  }
}

export function altoContrasteGuardado(): boolean {
  try {
    return localStorage.getItem(CLAVE_ALTO_CONTRASTE) === '1';
  } catch {
    return false;
  }
}
