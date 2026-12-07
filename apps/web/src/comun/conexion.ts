// Estado de la conexión del navegador para el indicador del encabezado. Los pendientes de la cola sin
// conexión se suman con la sincronización (fase de la historia de playa sin señal).
import { useSyncExternalStore } from 'react';

function suscribir(aviso: () => void): () => void {
  window.addEventListener('online', aviso);
  window.addEventListener('offline', aviso);
  return () => {
    window.removeEventListener('online', aviso);
    window.removeEventListener('offline', aviso);
  };
}

export function useEnLinea(): boolean {
  return useSyncExternalStore(
    suscribir,
    () => navigator.onLine,
    () => true,
  );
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
