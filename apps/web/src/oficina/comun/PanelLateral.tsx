// Panel lateral para los formularios de la oficina (alta y edición sin salir del listado).
import { type FormEvent, type ReactNode, useEffect } from 'react';
import { Boton } from '../../comun/componentes/Boton.js';
import { Icono } from '../../comun/componentes/Icono.js';

export function PanelLateral({
  abierto,
  titulo,
  alCerrar,
  alGuardar,
  guardando = false,
  error,
  children,
  textoGuardar = 'Guardar',
}: {
  abierto: boolean;
  titulo: string;
  alCerrar: () => void;
  alGuardar: () => void;
  guardando?: boolean;
  error?: string | null;
  children: ReactNode;
  textoGuardar?: string;
}) {
  useEffect(() => {
    if (!abierto) return;
    const alTeclear = (e: KeyboardEvent) => e.key === 'Escape' && alCerrar();
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, [abierto, alCerrar]);
  if (!abierto) return null;
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    alGuardar();
  };
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/30" onClick={alCerrar}>
      <form
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        onSubmit={enviar}
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-md flex-col bg-white shadow-xl"
      >
        <header className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-semibold">{titulo}</h2>
          <button
            type="button"
            aria-label="Cerrar"
            onClick={alCerrar}
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
          >
            <Icono nombre="close" />
          </button>
        </header>
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {error ? (
            <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
            </p>
          ) : null}
          {children}
        </div>
        <footer className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3">
          <Boton type="button" variante="secundario" onClick={alCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" cargando={guardando}>
            {textoGuardar}
          </Boton>
        </footer>
      </form>
    </div>
  );
}
