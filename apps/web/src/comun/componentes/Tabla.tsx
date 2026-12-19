// T055 · Tabla con paginación completa (SRS 7.1): primera, anterior, números, siguiente, última y tamaño
// de página 10/25/50. Cifras a la derecha con tabular-nums. Las tablas anchas se desplazan dentro de
// su contenedor (RNF-12).
import { Fragment, type ReactNode } from 'react';
import { Icono } from './Icono.js';

export interface Columna<T> {
  clave: string;
  titulo: string;
  celda: (fila: T) => ReactNode;
  numerica?: boolean;
}

export const TAMANOS_PAGINA = [10, 25, 50] as const;
export type TamanoPagina = (typeof TAMANOS_PAGINA)[number];

/** Números de página visibles alrededor de la actual (máximo 5), para la paginación. */
export function paginasVisibles(pagina: number, totalPaginas: number, ventana = 5): number[] {
  const total = Math.max(1, totalPaginas);
  const inicio = Math.max(1, Math.min(pagina - Math.floor(ventana / 2), total - ventana + 1));
  return Array.from({ length: Math.min(ventana, total) }, (_, i) => inicio + i);
}

export interface PropsTabla<T> {
  columnas: Columna<T>[];
  filas: T[];
  claveFila: (fila: T) => string;
  total: number;
  pagina: number;
  tamano: TamanoPagina;
  alCambiarPagina: (pagina: number) => void;
  alCambiarTamano: (tamano: TamanoPagina) => void;
  vacio?: ReactNode;
}

export function Tabla<T>({
  columnas,
  filas,
  claveFila,
  total,
  pagina,
  tamano,
  alCambiarPagina,
  alCambiarTamano,
  vacio,
}: PropsTabla<T>) {
  const totalPaginas = Math.max(1, Math.ceil(total / tamano));
  const boton = (destino: number, contenido: ReactNode, etiqueta: string, activo = false) => (
    <button
      type="button"
      aria-label={etiqueta}
      aria-current={activo ? 'page' : undefined}
      disabled={destino < 1 || destino > totalPaginas || activo}
      onClick={() => alCambiarPagina(destino)}
      className={`min-w-8 rounded-md px-2 py-1 text-sm ${activo ? 'bg-primario font-semibold text-white' : 'text-slate-600 hover:bg-slate-100 disabled:opacity-40'}`}
    >
      {contenido}
    </button>
  );
  return (
    <div className="superficie overflow-hidden">
      <div
        tabIndex={0}
        className="overflow-x-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-primario"
      >
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50/80 text-[11px] uppercase tracking-wider text-slate-500">
            <tr>
              {columnas.map((c) => (
                <th
                  key={c.clave}
                  scope="col"
                  className={`px-4 py-2.5 font-semibold ${c.numerica ? 'text-right' : 'text-left'}`}
                >
                  {c.titulo}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filas.length === 0 ? (
              <tr>
                <td colSpan={columnas.length} className="px-4 py-8 text-center text-slate-500">
                  {vacio ?? 'Sin resultados'}
                </td>
              </tr>
            ) : (
              filas.map((f) => (
                <tr key={claveFila(f)} className="hover:bg-slate-50">
                  {columnas.map((c) => (
                    <td
                      key={c.clave}
                      className={`whitespace-nowrap px-4 py-2.5 ${c.numerica ? 'cifra text-right' : ''}`}
                    >
                      {c.celda(f)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <nav
        aria-label="Paginación"
        className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-2.5 text-sm"
      >
        <label className="flex items-center gap-2 text-slate-500">
          Filas por página
          <select
            className="rounded-md border-campo py-1 text-sm"
            value={tamano}
            onChange={(e) => alCambiarTamano(Number(e.target.value) as TamanoPagina)}
          >
            {TAMANOS_PAGINA.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <span className="cifra text-slate-500">{total} en total</span>
        <div className="flex items-center gap-1">
          {boton(1, <Icono nombre="first_page" />, 'Primera página')}
          {boton(pagina - 1, <Icono nombre="chevron_left" />, 'Página anterior')}
          {paginasVisibles(pagina, totalPaginas).map((n) => (
            <Fragment key={n}>{boton(n, n, `Página ${n}`, n === pagina)}</Fragment>
          ))}
          {boton(pagina + 1, <Icono nombre="chevron_right" />, 'Página siguiente')}
          {boton(totalPaginas, <Icono nombre="last_page" />, 'Última página')}
        </div>
      </nav>
    </div>
  );
}
