// Bloqueo por inactividad de la playa (RF-059): tras 5 minutos sin tocar la pantalla, el dispositivo
// se bloquea y se desbloquea con el PIN del mismo usuario o de otro («Cambiar de usuario»).
import { useEffect, useRef, useState } from 'react';

export const MINUTOS_BLOQUEO = 5;
export const MS_BLOQUEO = MINUTOS_BLOQUEO * 60_000;
const EVENTOS = ['pointerdown', 'keydown', 'touchstart', 'wheel'] as const;

export function debeBloquear(ultimaActividad: number, ahora: number, limite = MS_BLOQUEO): boolean {
  return ahora - ultimaActividad >= limite;
}

/** Teclado del PIN: agrega un dígito (máximo 6) o borra el último. */
export function teclear(pin: string, tecla: string): string {
  if (tecla === 'borrar') return pin.slice(0, -1);
  if (/^\d$/.test(tecla) && pin.length < 6) return pin + tecla;
  return pin;
}

/** Bloqueado tras `limite` ms sin actividad; `desbloquear` reinicia el conteo. */
export function useInactividad(limite = MS_BLOQUEO) {
  const ultima = useRef(Date.now());
  const [bloqueado, setBloqueado] = useState(false);
  useEffect(() => {
    const marcar = () => {
      ultima.current = Date.now();
    };
    for (const e of EVENTOS) window.addEventListener(e, marcar, { passive: true });
    const revisar = () => {
      if (debeBloquear(ultima.current, Date.now(), limite)) setBloqueado(true);
    };
    const intervalo = window.setInterval(revisar, 15_000);
    // Al volver a la pestaña (la app quedó en segundo plano) se revisa de inmediato.
    document.addEventListener('visibilitychange', revisar);
    return () => {
      for (const e of EVENTOS) window.removeEventListener(e, marcar);
      window.clearInterval(intervalo);
      document.removeEventListener('visibilitychange', revisar);
    };
  }, [limite]);
  return {
    bloqueado,
    bloquear: () => setBloqueado(true),
    desbloquear: () => {
      ultima.current = Date.now();
      setBloqueado(false);
    },
  };
}
