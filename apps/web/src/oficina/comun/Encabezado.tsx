// Encabezado de una pantalla de la oficina y filtros comunes de los catálogos.
import type { ReactNode } from 'react';
import { BarraFiltros } from '../../comun/componentes/BarraFiltros.js';
import { ETIQUETA_ESTADO, type FiltroEstado } from './formularios.js';
import type { useListado } from './listado.js';

export function Encabezado({
  titulo,
  descripcion,
  acciones,
}: {
  titulo: string;
  descripcion?: string;
  acciones?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold">{titulo}</h1>
        {descripcion ? <p className="text-sm text-slate-500">{descripcion}</p> : null}
      </div>
      {acciones ? <div className="flex flex-wrap gap-2">{acciones}</div> : null}
    </div>
  );
}

/** Búsqueda y estado, con los filtros activos como chips. */
export function FiltrosCatalogo({
  listado,
  marcador,
  children,
}: {
  listado: ReturnType<typeof useListado>;
  marcador: string;
  children?: ReactNode;
}) {
  const activos = [
    ...(listado.aplicada ? [{ clave: 'busqueda', etiqueta: `«${listado.aplicada}»` }] : []),
    ...(listado.estado !== 'todos'
      ? [{ clave: 'estado', etiqueta: ETIQUETA_ESTADO[listado.estado] }]
      : []),
  ];
  return (
    <BarraFiltros
      activos={activos}
      alAplicar={listado.aplicar}
      alLimpiar={listado.limpiar}
      alQuitar={(clave) => {
        if (clave === 'busqueda') {
          listado.setBusqueda('');
          listado.aplicar();
        } else listado.setEstado('todos');
      }}
    >
      <label className="min-w-56 flex-1 text-sm">
        <span className="text-slate-600">Buscar</span>
        <input
          type="search"
          className="mt-1 block w-full rounded-lg border-slate-200 text-sm"
          placeholder={marcador}
          value={listado.busqueda}
          onChange={(e) => listado.setBusqueda(e.target.value)}
        />
      </label>
      <label className="text-sm">
        <span className="text-slate-600">Estado</span>
        <select
          className="mt-1 block rounded-lg border-slate-200 text-sm"
          value={listado.estado}
          onChange={(e) => listado.setEstado(e.target.value as FiltroEstado)}
        >
          {(Object.keys(ETIQUETA_ESTADO) as FiltroEstado[]).map((e) => (
            <option key={e} value={e}>
              {ETIQUETA_ESTADO[e]}
            </option>
          ))}
        </select>
      </label>
      {children}
    </BarraFiltros>
  );
}

/** Insignia simple de activo o inactivo (texto e icono, no solo color). */
export function EstadoActivo({ activo }: { activo: boolean }) {
  return activo ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
      <span className="h-1.5 w-1.5 rounded-full bg-exito" />
      Activo
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
      <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
      Inactivo
    </span>
  );
}

/** Botón de acción de una fila de la tabla. */
export function AccionFila({
  icono,
  etiqueta,
  alPulsar,
  peligro = false,
}: {
  icono: string;
  etiqueta: string;
  alPulsar: () => void;
  peligro?: boolean;
}) {
  return (
    <button
      type="button"
      title={etiqueta}
      aria-label={etiqueta}
      onClick={alPulsar}
      className={`rounded-md p-1.5 hover:bg-slate-100 ${peligro ? 'text-rose-700' : 'text-slate-600'}`}
    >
      <span className="icono !text-lg" aria-hidden="true">
        {icono}
      </span>
    </button>
  );
}
