// Preferencias guardadas en este dispositivo (SRS 7.3, M-12): silenciar el sonido de las alertas.
export const CLAVE_SILENCIO = 'malibu.silenciar_sonido';
export const VERSION_APP = '0.1.0';

export function sonidoSilenciado(): boolean {
  try {
    return localStorage.getItem(CLAVE_SILENCIO) === '1';
  } catch {
    return false;
  }
}

export function fijarSilencio(silenciado: boolean): void {
  try {
    localStorage.setItem(CLAVE_SILENCIO, silenciado ? '1' : '0');
  } catch {
    // Sin almacenamiento: vale para esta sesión.
  }
}
