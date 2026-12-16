// T097 · M-02 Playa hoy (SRS 7.3): tarjetas de las motos de la jornada con cronómetro y acción
// contextual, filtros por estado, botón flotante «Nuevo alquiler» y estado vacío con «Abrir jornada».
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Boton } from '../comun/componentes/Boton.js';
import { EsqueletoTarjetas } from '../comun/componentes/Esqueleto.js';
import { EstadoVacio } from '../comun/componentes/EstadoVacio.js';
import { Icono } from '../comun/componentes/Icono.js';
import { ModalConfirmacion } from '../comun/componentes/ModalConfirmacion.js';
import { useEnLinea } from '../comun/conexion.js';
import { formatearFecha } from '../comun/formato.js';
import { useSesion } from '../comun/sesion/ContextoSesion.js';
import { SoloConSenal } from './componentes/SinConexion.js';
import { TarjetaMoto } from './componentes/TarjetaMoto.js';
import { useAhora } from './hooks/useCronometro.js';
import { useAlertas } from './hooks/useAlertas.js';
import { useJornada, useServiciosPendientes } from './hooks/useJornada.js';
import { useMarcas } from './hooks/useMarcas.js';
import { estadoCronometro, type FiltroMotos, pasaFiltro, servicioDeTarjeta } from './logica.js';

const FILTROS: { valor: FiltroMotos; texto: string }[] = [
  { valor: 'todas', texto: 'Todas' },
  { valor: 'disponible', texto: 'Disponibles' },
  { valor: 'en_agua', texto: 'En el agua' },
  { valor: 'por_vencer', texto: 'Por vencer' },
  { valor: 'mantenimiento', texto: 'Mantenimiento' },
];

export default function PlayaHoy() {
  const { tienePermiso } = useSesion();
  const navegar = useNavigate();
  const { data: estado, isLoading, isError, refetch } = useJornada();
  const [filtro, setFiltro] = useState<FiltroMotos>('todas');
  const marcas = useMarcas();
  const pendientes = useServiciosPendientes();
  const enLinea = useEnLinea();
  const previos = estado?.snapshot.parametros['alerta.minutos_previos'] ?? 3;
  const servicios = estado?.servicios ?? [];
  useAlertas(servicios, previos);
  const ahora = useAhora(servicios.some((s) => s.estado === 'en_agua'));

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
      <EstadoVacio
        icono="wb_sunny"
        titulo="No hay jornada abierta"
        mensaje={
          tienePermiso('M06', 'C')
            ? 'Abra la jornada para registrar alquileres.'
            : 'El jefe de playa debe abrir la jornada.'
        }
        accion={
          tienePermiso('M06', 'C') ? (
            <>
              <Boton
                tactil
                icono="play_arrow"
                disabled={!enLinea}
                onClick={() => navegar('/playa/abrir')}
              >
                Abrir jornada
              </Boton>
              <SoloConSenal accion="Abrir la jornada" />
            </>
          ) : null
        }
      />
    );
  }

  const tarjetas = estado.motos.map((moto) => {
    const servicio = servicioDeTarjeta(moto, servicios);
    const tono =
      servicio?.estado === 'en_agua' && servicio.salida_en
        ? estadoCronometro(servicio.salida_en, servicio.minutos_contratados, ahora, previos).tono
        : null;
    return { moto, servicio, tono };
  });
  const visibles = tarjetas.filter((t) => pasaFiltro(filtro, t.moto, t.tono));
  const puedeMarcar = tienePermiso('M09', 'C');
  const puedeCobrar = tienePermiso('M08', 'C');

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between">
        <h1 className="text-lg font-semibold">Playa hoy</h1>
        <span className="text-sm text-slate-500">{formatearFecha(estado.jornada.fecha)}</span>
      </div>
      <div
        className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1"
        role="group"
        aria-label="Filtrar motos"
      >
        {FILTROS.map((f) => {
          const cuantas = tarjetas.filter((t) => pasaFiltro(f.valor, t.moto, t.tono)).length;
          return (
            <button
              key={f.valor}
              type="button"
              aria-pressed={filtro === f.valor}
              onClick={() => setFiltro(f.valor)}
              className={`min-h-[40px] shrink-0 rounded-full border px-3 text-sm ${filtro === f.valor ? 'border-primario bg-sky-50 font-semibold text-primario' : 'border-slate-200 bg-white text-slate-600'}`}
            >
              {f.texto} <span className="cifra">{cuantas}</span>
            </button>
          );
        })}
      </div>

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
              acciones={puedeMarcar || puedeCobrar}
              alAbrir={(s) => navegar(`/playa/servicios/${s.id}`)}
              alAccion={(accion, s) => {
                if (accion === 'cobrar') navegar(`/playa/servicios/${s.id}/cobro`);
                else if (puedeMarcar) marcas.pedir(accion, s);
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

      <ModalConfirmacion
        abierto={marcas.pendiente !== null}
        titulo={marcas.titulo}
        resumen={marcas.resumen}
        textoConfirmar={marcas.titulo}
        cargando={marcas.cargando}
        alConfirmar={marcas.confirmar}
        alCancelar={marcas.cancelar}
      />
    </div>
  );
}
