// T153 · Registro del service worker y aviso de versión nueva. La actualización la decide la persona: si
// la página se recargara sola, se perdería el formulario que esté llenando. La cola no se toca.
import { useEffect, useRef, useState } from 'react';
import { Workbox } from 'workbox-window';
import { Icono } from './Icono.js';

const REVISAR_MS = 60 * 60_000;

export function AvisoVersionNueva() {
  const [nueva, setNueva] = useState<Workbox | null>(null);
  const solicitado = useRef(false);

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    const wb = new Workbox('/sw.js');
    wb.addEventListener('waiting', () => setNueva(wb));
    wb.addEventListener('controlling', (e) => {
      // Solo recarga la pestaña donde la persona pulsó «Actualizar» (evita perder formularios en otras).
      if (e.isUpdate && solicitado.current) window.location.reload();
    });
    void wb.register().catch(() => undefined);
    const revision = setInterval(() => void wb.update().catch(() => undefined), REVISAR_MS);
    return () => clearInterval(revision);
  }, []);

  if (!nueva) return null;
  return (
    <div role="status" className="flex items-center gap-3 bg-sky-700 px-4 py-2 text-sm text-white">
      <Icono nombre="system_update" />
      <span className="flex-1">Hay una versión nueva de la aplicación.</span>
      <button
        type="button"
        onClick={() => {
          solicitado.current = true;
          nueva.messageSkipWaiting();
        }}
        className="min-h-tactil rounded-lg px-3 font-semibold underline"
      >
        Actualizar
      </button>
    </div>
  );
}
