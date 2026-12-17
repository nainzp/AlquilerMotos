// Bloqueo por inactividad de la playa (RF-059): tras 5 minutos sin tocar la pantalla, el dispositivo
// se bloquea y se desbloquea con el PIN del mismo usuario o de otro («Cambiar de usuario»). El estado se
// guarda en el dispositivo (comun/sesion/bloqueo.ts) para que recargar no lo quite.
import { useEffect, useRef, useState } from 'react';
import { bloqueoPlaya, debeBloquear, MS_BLOQUEO } from '../../comun/sesion/bloqueo.js';

const EVENTOS = ['pointerdown', 'keydown', 'touchstart', 'wheel'] as const;
/** La rueda y los toques seguidos no escriben en el almacenamiento más de una vez por segundo. */
const MS_ENTRE_ANOTACIONES = 1000;

/** Teclado del PIN: agrega un dígito (máximo 6) o borra el último. */
export function teclear(pin: string, tecla: string): string {
  if (tecla === 'borrar') return pin.slice(0, -1);
  if (/^\d$/.test(tecla) && pin.length < 6) return pin + tecla;
  return pin;
}

/**
 * Bloqueado tras `limite` ms sin actividad, o al abrir si el dispositivo quedó bloqueado. `desbloquear`
 * reinicia el conteo. Con `vigilar` en falso (fuera de la playa) no cuenta la inactividad: solo respeta un
 * bloqueo de la playa que siga pendiente.
 */
export function useInactividad({ vigilar = true, limite = MS_BLOQUEO } = {}) {
  const ultima = useRef(Date.now());
  const [bloqueado, setBloqueado] = useState(() => bloqueoPlaya.pendiente(Date.now(), limite));

  useEffect(() => {
    if (bloqueado) {
      bloqueoPlaya.bloquear(Date.now());
      return;
    }
    if (!vigilar) return;
    if (bloqueoPlaya.ultima() === null) bloqueoPlaya.anotar(Date.now());
    let anotada = 0;
    const revisar = (): boolean => {
      const ahora = Date.now();
      // Con dos pestañas abiertas, la actividad en una cuenta para la otra.
      const vencido =
        bloqueoPlaya.pendiente(ahora, limite) ||
        debeBloquear(bloqueoPlaya.ultima() ?? ultima.current, ahora, limite);
      if (vencido) setBloqueado(true);
      return vencido;
    };
    const marcar = () => {
      const ahora = Date.now();
      if (Math.abs(ahora - anotada) < MS_ENTRE_ANOTACIONES) return;
      // Si el equipo estuvo suspendido, el primer toque llega antes que la revisión periódica.
      if (revisar()) return;
      anotada = ahora;
      ultima.current = ahora;
      bloqueoPlaya.anotar(ahora);
    };
    for (const e of EVENTOS) window.addEventListener(e, marcar, { passive: true });
    const intervalo = window.setInterval(revisar, 15_000);
    // Al volver a la pestaña (la app quedó en segundo plano) se revisa de inmediato.
    document.addEventListener('visibilitychange', revisar);
    return () => {
      for (const e of EVENTOS) window.removeEventListener(e, marcar);
      window.clearInterval(intervalo);
      document.removeEventListener('visibilitychange', revisar);
    };
  }, [bloqueado, limite, vigilar]);

  // Al pasar de la playa a la oficina sin bloqueo, la oficina no hereda el conteo.
  useEffect(() => {
    if (!vigilar) return;
    return () => {
      if (!bloqueoPlaya.pendiente(Date.now(), limite)) bloqueoPlaya.quitar();
    };
  }, [limite, vigilar]);

  return {
    bloqueado,
    desbloquear: () => {
      ultima.current = Date.now();
      bloqueoPlaya.quitar();
      setBloqueado(false);
    },
  };
}
