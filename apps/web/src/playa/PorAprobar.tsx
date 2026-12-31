// RF-029 · «Por aprobar» en el celular del jefe de playa: las novedades sin resolver de cualquier día, sin pasar por
// la oficina. Se abre desde M-02, «Más» y la campana. Exige señal.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { NovedadRespuesta, Paginado } from '@malibu/contratos';
import { api } from '../comun/api/cliente.js';
import { Boton } from '../comun/componentes/Boton.js';
import { EsqueletoTarjetas } from '../comun/componentes/Esqueleto.js';
import { EstadoVacio } from '../comun/componentes/EstadoVacio.js';
import { Icono } from '../comun/componentes/Icono.js';
import { useEnLinea } from '../comun/conexion.js';
import { formatearFecha, formatearHora, formatearMonto } from '../comun/formato.js';
import { ResolverNovedad } from '../comun/resolucion/ResolverNovedad.js';
import { useSesion } from '../comun/sesion/ContextoSesion.js';

/** Novedades sin resolver, para la lista y para el número de M-02 y «Más». */
export function usePorAprobar() {
  const { tienePermiso, tiempoReal } = useSesion();
  const enLinea = useEnLinea();
  const consultas = useQueryClient();
  const aplica = tienePermiso('M12', 'P');
  useEffect(() => {
    if (!tiempoReal || !aplica) return;
    const refrescar = () => void consultas.invalidateQueries({ queryKey: ['novedades'] });
    const quitar = [
      tiempoReal.escuchar('novedad.creada', refrescar, 'aviso:por-aprobar-creada'),
      tiempoReal.escuchar('novedad.resuelta', refrescar, 'aviso:por-aprobar-resuelta'),
    ];
    return () => quitar.forEach((q) => q());
  }, [tiempoReal, consultas, aplica]);
  return useQuery({
    queryKey: ['novedades', 'por-aprobar'],
    enabled: aplica && enLinea,
    queryFn: () =>
      api.get('/novedades?estado=reportada&tamano=50', { esquema: Paginado(NovedadRespuesta) }),
  });
}

export default function PorAprobar() {
  const enLinea = useEnLinea();
  const { tienePermiso } = useSesion();
  const [parametros] = useSearchParams();
  const lista = usePorAprobar();
  const [abierta, setAbierta] = useState<string | null>(parametros.get('novedad'));
  const datos = lista.data?.datos ?? [];
  const novedad = datos.find((n) => n.id === abierta);
  return (
    <div className="space-y-3">
      <h1 className="text-lg font-semibold">Por aprobar</h1>
      {!tienePermiso('M12', 'P') ? (
        <EstadoVacio
          icono="lock"
          titulo="Sin acceso"
          mensaje="Las novedades las aprueban el jefe de playa y el administrador."
        />
      ) : !enLinea ? (
        <EstadoVacio icono="cloud_off" titulo="Para aprobar se necesita señal" />
      ) : lista.isLoading ? (
        <EsqueletoTarjetas cantidad={2} />
      ) : lista.isError ? (
        <EstadoVacio
          icono="cloud_off"
          titulo="No se pudieron cargar las novedades"
          accion={<Boton onClick={() => void lista.refetch()}>Reintentar</Boton>}
        />
      ) : datos.length === 0 ? (
        <EstadoVacio icono="task_alt" titulo="No hay novedades por aprobar" />
      ) : (
        <ul className="space-y-2">
          {datos.map((n) => (
            <li key={n.id}>
              <button
                type="button"
                onClick={() => setAbierta(n.id)}
                className="superficie flex min-h-tactil w-full items-center gap-3 p-4 text-left"
              >
                <Icono nombre="report" className="text-amber-700" />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-slate-900">
                    {n.tipo.nombre}
                    {n.moto ? ` · ${n.moto.nombre}` : ''}
                  </span>
                  <span className="line-clamp-2 block text-sm text-slate-600">{n.descripcion}</span>
                  <span className="block text-xs text-slate-500">
                    {formatearFecha(n.reportado_en)} {formatearHora(n.reportado_en)} ·{' '}
                    {n.reportado_por.nombre ?? '—'}
                    {n.devolucion_pendiente
                      ? ` · devolver ${formatearMonto(n.devolucion_pendiente)}`
                      : ''}
                  </span>
                </span>
                <Icono nombre="chevron_right" className="text-slate-400" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {novedad ? (
        <ResolverNovedad key={novedad.id} novedad={novedad} alCerrar={() => setAbierta(null)} />
      ) : null}
    </div>
  );
}
