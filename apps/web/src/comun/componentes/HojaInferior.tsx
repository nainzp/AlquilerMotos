// T055 · Hoja inferior de la playa (SRS 7.3): formulario a pantalla completa en móvil, botones de 48 px y
// confirmación con resumen. En pantallas medianas se muestra como panel centrado.
import { type ReactNode, useId } from 'react';
import { useCierreProtegido } from './cierre.js';
import { Icono } from './Icono.js';

export function HojaInferior({
  abierta,
  titulo,
  alCerrar,
  conCambios = false,
  formulario,
  children,
  pie,
}: {
  abierta: boolean;
  titulo: string;
  alCerrar: () => void;
  /** Hay cambios que no pasan por un campo (una firma, un botón): se pregunta antes de cerrar. */
  conCambios?: boolean;
  /** Cuando cambia, lo anterior ya se guardó: se vuelve a cerrar sin preguntar. */
  formulario?: string;
  children: ReactNode;
  pie?: ReactNode;
}) {
  const idTitulo = useId();
  const cierre = useCierreProtegido<HTMLElement>({
    activo: abierta,
    alCerrar,
    conCambios,
    formulario,
  });
  if (!abierta) return null;
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-slate-900/40 sm:items-center sm:p-4">
      <section
        ref={cierre.raiz}
        onChangeCapture={cierre.alCambiar}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        className="flex h-full w-full flex-col bg-white sm:h-auto sm:max-h-[90vh] sm:max-w-lg sm:rounded-2xl"
      >
        <header className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <h2 id={idTitulo} className="text-base font-semibold">
            {titulo}
          </h2>
          <button
            type="button"
            onClick={cierre.intentar}
            aria-label="Cerrar"
            className="flex min-h-tactil min-w-[48px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <Icono nombre="close" />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto p-4">{children}</div>
        {pie ? (
          <footer className="border-t border-slate-100 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] [&_button]:min-h-tactil">
            {pie}
          </footer>
        ) : null}
      </section>
      {cierre.modal}
    </div>
  );
}
