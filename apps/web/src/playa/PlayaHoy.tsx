// T097 · M-02 Playa hoy (SRS 7.3): tarjetas de las motos de la jornada con cronómetro y acción
// contextual, filtros por estado, botón flotante «Nuevo alquiler» y estado vacío con «Abrir jornada».
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Boton } from '../comun/componentes/Boton.js';
import { EsqueletoTarjetas } from '../comun/componentes/Esqueleto.js';
import { EstadoVacio } from '../comun/componentes/EstadoVacio.js';
import { Icono } from '../comun/componentes/Icono.js';
import { formatearFecha } from '../comun/formato.js';
import { useSesion, useYo } from '../comun/sesion/ContextoSesion.js';
import { BotonAbrirJornada } from './componentes/BotonAbrirJornada.js';
import { FiltroDeMotos } from './componentes/FiltroDeMotos.js';
import { HorometrosDelDia } from './componentes/Horometro.js';
import { ModalMarca } from './componentes/ModalMarca.js';
import { MotoristasDelDia } from './componentes/MotoristasDelDia.js';
import { FilaEspera } from './componentes/FilaEspera.js';
import { TarjetaMoto } from './componentes/TarjetaMoto.js';
import { useAhora } from './hooks/useCronometro.js';
import { useJornada, useServiciosPendientes } from './hooks/useJornada.js';
import { useMarcas } from './hooks/useMarcas.js';
import { usePorAprobar } from './PorAprobar.js';
import { fila, motosLibres, usoPorMoto } from './fila.js';
import { type FiltroMotos, pasaFiltro, tarjetasDe } from './logica.js';

export default function PlayaHoy() {
  const { tienePermiso } = useSesion();
  const yo = useYo();
  const navegar = useNavigate();
  const { data: estado, isLoading, isError, refetch } = useJornada();
  const [filtro, setFiltro] = useState<FiltroMotos>('todas');
  const marcas = useMarcas();
  const pendientes = useServiciosPendientes();
  const porAprobar = usePorAprobar().data?.total ?? 0;
  const previos = estado?.snapshot.parametros['alerta.minutos_previos'] ?? 3;
  const servicios = estado?.servicios ?? [];
  const ahora = useAhora(servicios.some((s) => s.estado === 'en_agua'));

  // Al volver del cobro (M-05): sigue la salida del que esperaba, o el turno para la moto que quedó libre.
  const [parametros, setParametros] = useSearchParams();
  const salir = parametros.get('salir');
  const motoParametro = parametros.get('moto');
  useEffect(() => {
    if (!estado || (!salir && !motoParametro)) return;
    setParametros({}, { replace: true });
    if (!tienePermiso('M09', 'C')) return;
    const moto = motosLibres(estado.motos).find((m) => m.moto_id === motoParametro);
    const sale = fila(estado.servicios).find((s) => s.id === salir);
    if (sale) marcas.pedir('salida', sale, moto?.moto_id);
    else if (!salir && moto) marcas.proponerTurno({ id: moto.moto_id, nombre: moto.nombre });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estado, salir, motoParametro]);

  const avisoAprobar =
    porAprobar > 0 ? (
      <Link
        to="/playa/por-aprobar"
        className="flex min-h-tactil items-center gap-2 rounded-lg bg-amber-50 p-3 text-sm font-semibold text-amber-800"
      >
        <Icono nombre="report" className="!text-base" />
        <span className="flex-1">
          {porAprobar} {porAprobar === 1 ? 'novedad' : 'novedades'} por aprobar
        </span>
        <span className="underline">Ver</span>
      </Link>
    ) : null;

  if (isLoading) return <EsqueletoTarjetas />;
  if (isError) {
    return (
      <EstadoVacio
        icono="cloud_off"
        titulo="No se pudo cargar la jornada"
        accion={<Boton onClick={() => void refetch()}>Reintentar</Boton>}
      />
    );
  }
  if (!estado) {
    return (
      <>
        {avisoAprobar}
        <EstadoVacio
          icono="wb_sunny"
          titulo="No hay jornada abierta"
          mensaje={
            tienePermiso('M06', 'C')
              ? 'Abra la jornada para registrar alquileres.'
              : 'El jefe de playa debe abrir la jornada.'
          }
          accion={<BotonAbrirJornada />}
        />
      </>
    );
  }

  const tarjetas = tarjetasDe(estado, ahora, previos);
  const visibles = tarjetas.filter((t) => pasaFiltro(filtro, t.moto, t.tono));
  const puedeMarcar = tienePermiso('M09', 'C');
  const puedeCobrar = tienePermiso('M08', 'C');
  // El motorista solo ve sus alquileres: no tiene con qué ordenar la rotación de los demás.
  const veRotacion = puedeMarcar && yo.rol !== 'motorista';
  const usos = new Map(usoPorMoto(servicios, ahora).map((u) => [u.id, u]));
  const cobrar = (id: string) => navegar(`/playa/servicios/${id}/cobro`);

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between">
        <h1 className="text-lg font-semibold">Playa hoy</h1>
        <span className="text-sm text-slate-500">{formatearFecha(estado.jornada.fecha)}</span>
      </div>
      {avisoAprobar}
      {veRotacion ? (
        <div className="flex flex-wrap gap-2">
          <MotoristasDelDia estado={estado} />
          <HorometrosDelDia estado={estado} />
        </div>
      ) : null}
      <FilaEspera
        estado={estado}
        ahora={ahora}
        pendientes={pendientes}
        puedeSalir={puedeMarcar}
        puedeCobrar={puedeCobrar}
        alAbrir={(s) => navegar(`/playa/servicios/${s.id}`)}
        alSalir={(s) => marcas.pedir('salida', s)}
        alCobrar={(s) => cobrar(s.id)}
      />
      <FiltroDeMotos tarjetas={tarjetas} valor={filtro} alCambiar={setFiltro} />

      {visibles.length === 0 ? (
        <EstadoVacio icono="filter_alt_off" titulo="Ninguna moto en este filtro" />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {visibles.map(({ moto, servicio }) => (
            <TarjetaMoto
              key={moto.moto_id}
              moto={moto}
              servicio={servicio}
              pendiente={servicio !== null && pendientes.has(servicio.id)}
              minutosPrevios={previos}
              uso={usos.get(moto.moto_id)}
              acciones={(accion) => (accion === 'cobrar' ? puedeCobrar : puedeMarcar)}
              alAbrir={(s) => navegar(`/playa/servicios/${s.id}`)}
              alAccion={(accion, s) => {
                if (accion === 'cobrar') cobrar(s.id);
                else marcas.pedir(accion, s);
              }}
            />
          ))}
        </div>
      )}

      {tienePermiso('M07', 'C') && estado.jornada.estado === 'abierta' ? (
        <button
          type="button"
          onClick={() => navegar('/playa/nuevo')}
          className="fixed bottom-20 right-4 z-20 flex h-14 items-center gap-2 rounded-full bg-gradient-to-r from-sky-600 to-cyan-600 px-5 font-semibold text-white shadow-lg"
        >
          <Icono nombre="add" />
          Nuevo alquiler
        </button>
      ) : null}

      <ModalMarca marcas={marcas} />
    </div>
  );
}
