// Estado de un listado paginado con búsqueda y filtro de estado, y la exportación a Excel.
import { useState } from 'react';
import { api } from '../../comun/api/cliente.js';
import type { TamanoPagina } from '../../comun/componentes/Tabla.js';
import { consulta, type FiltroEstado } from './formularios.js';

export function useListado(estadoInicial: FiltroEstado = 'activos') {
  const [pagina, setPagina] = useState(1);
  const [tamano, setTamano] = useState<TamanoPagina>(25);
  const [busqueda, setBusqueda] = useState('');
  const [aplicada, setAplicada] = useState('');
  const [estado, setEstado] = useState<FiltroEstado>(estadoInicial);
  return {
    pagina,
    tamano,
    busqueda,
    aplicada,
    estado,
    setBusqueda,
    setPagina,
    setTamano: (t: TamanoPagina) => {
      setTamano(t);
      setPagina(1);
    },
    setEstado: (e: FiltroEstado) => {
      setEstado(e);
      setPagina(1);
    },
    aplicar: () => {
      setAplicada(busqueda);
      setPagina(1);
    },
    limpiar: () => {
      setBusqueda('');
      setAplicada('');
      setEstado(estadoInicial);
      setPagina(1);
    },
    /** Filtros de la consulta (sin paginación), para listar y exportar lo mismo. */
    filtros: { busqueda: aplicada, estado },
    qs: (extra: Record<string, string | number | null | undefined> = {}) =>
      consulta({ pagina, tamano, busqueda: aplicada, estado, ...extra }),
  };
}

/** Descarga la exportación del listado con los mismos filtros. */
export async function exportar(ruta: string, filtros: Record<string, string | null | undefined>) {
  const { blob, nombre } = await api.descargar(
    `${ruta}${consulta({ ...filtros, formato: 'xlsx' })}`,
  );
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  enlace.click();
  URL.revokeObjectURL(url);
}
