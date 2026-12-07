// T055 · Barra de filtros (SRS 7.1): tarjeta con campos en línea, «Aplicar» y «Limpiar», y los filtros
// activos como chips que se quitan uno a uno.
import type { FormEvent, ReactNode } from 'react';
import { Boton } from './Boton.js';
import { Icono } from './Icono.js';

export interface FiltroActivo {
  clave: string;
  etiqueta: string;
}

export function BarraFiltros({
  children,
  activos,
  alAplicar,
  alLimpiar,
  alQuitar,
}: {
  children: ReactNode;
  activos: FiltroActivo[];
  alAplicar: () => void;
  alLimpiar: () => void;
  alQuitar: (clave: string) => void;
}) {
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    alAplicar();
  };
  return (
    <form onSubmit={enviar} className="superficie p-4">
      <div className="flex flex-wrap items-end gap-3">
        {children}
        <div className="ml-auto flex gap-2">
          <Boton variante="secundario" onClick={alLimpiar}>
            Limpiar
          </Boton>
          <Boton type="submit" icono="filter_alt">
            Aplicar
          </Boton>
        </div>
      </div>
      {activos.length > 0 ? (
        <ul className="mt-3 flex flex-wrap gap-2" aria-label="Filtros activos">
          {activos.map((f) => (
            <li
              key={f.clave}
              className="inline-flex items-center gap-1 rounded-full bg-cielo/20 px-2.5 py-0.5 text-xs font-medium text-primario"
            >
              {f.etiqueta}
              <button
                type="button"
                onClick={() => alQuitar(f.clave)}
                aria-label={`Quitar ${f.etiqueta}`}
              >
                <Icono nombre="close" className="!text-sm" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </form>
  );
}
