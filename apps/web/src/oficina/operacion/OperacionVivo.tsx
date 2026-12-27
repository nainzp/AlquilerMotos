// T165 · O-03 Operación en vivo (RF-047, SRS 7.4): las tarjetas de M-02 en la oficina, con los filtros por
// estado, las acciones del rol, el detalle del servicio en el panel lateral y el *banner* de los
// dispositivos que llevan más de 15 minutos sin sincronizar.
import { useState } from 'react';
import { Link } from 'react-router';
import { Boton } from '../../comun/componentes/Boton.js';
import { EsqueletoTarjetas } from '../../comun/componentes/Esqueleto.js';
import { EstadoVacio } from '../../comun/componentes/EstadoVacio.js';
import { Icono } from '../../comun/componentes/Icono.js';
import { formatearFecha } from '../../comun/formato.js';
import { fijarSilencio, sonidoSilenciado } from '../../comun/preferencias.js';
import { useSesion } from '../../comun/sesion/ContextoSesion.js';
import { BotonAbrirJornada } from '../../playa/componentes/BotonAbrirJornada.js';
import { FiltroDeMotos } from '../../playa/componentes/FiltroDeMotos.js';
import { FilaEspera } from '../../playa/componentes/FilaEspera.js';
import { HorometrosDelDia } from '../../playa/componentes/Horometro.js';
import { ModalMarca } from '../../playa/componentes/ModalMarca.js';
import { MotoristasDelDia } from '../../playa/componentes/MotoristasDelDia.js';
import { TarjetaMoto } from '../../playa/componentes/TarjetaMoto.js';
import { useAlertas } from '../../playa/hooks/useAlertas.js';
import { useAhora } from '../../playa/hooks/useCronometro.js';
import { useJornada } from '../../playa/hooks/useJornada.js';
import { useMarcas } from '../../playa/hooks/useMarcas.js';
import { usoPorMoto } from '../../playa/fila.js';
import { type FiltroMotos, pasaFiltro, tarjetasDe } from '../../playa/logica.js';
import { Encabezado } from '../comun/Encabezado.js';
import { PanelServicio } from '../servicios/PanelServicio.js';
import { useTablero } from '../tablero/useTablero.js';

export default function OperacionVivo() {
  const { tienePermiso } = useSesion();
  const { data: estado, isLoading, isError, refetch } = useJornada();
  const { data: tablero } = useTablero();
  const [filtro, setFiltro] = useState<FiltroMotos>('todas');
  const [abierto, setAbierto] = useState<string | null>(null);
  const [silencio, setSilencio] = useState(sonidoSilenciado);
  // En la oficina el saldo se cobra en el panel del servicio, sin salir de la cuadrícula.
  const marcas = useMarcas(setAbierto);
  const previos = estado?.snapshot.parametros['alerta.minutos_previos'] ?? 3;
  const servicios = estado?.servicios ?? [];
  useAlertas(estado);
  const ahora = useAhora(servicios.some((s) => s.estado === 'en_agua'));
  const rezagados = tablero?.alertas.find((a) => a.codigo === 'dispositivos_sin_sincronizar');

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
        mensaje="El jefe de playa abre la jornada; las motos aparecen aquí apenas empiece."
        accion={<BotonAbrirJornada />}
      />
    );
  }

  const tarjetas = tarjetasDe(estado, ahora, previos);
  const visibles = tarjetas.filter((t) => pasaFiltro(filtro, t.moto, t.tono));
  const puedeMarcar = tienePermiso('M09', 'C');
  const puedeCobrar = tienePermiso('M08', 'C');
  const usos = new Map(usoPorMoto(servicios, ahora).map((u) => [u.id, u]));

  return (
    <div className="space-y-4">
      <Encabezado
        titulo="Operación en vivo"
        descripcion={`Jornada del ${formatearFecha(estado.jornada.fecha)}`}
        acciones={
          <>
            <MotoristasDelDia estado={estado} />
            <HorometrosDelDia estado={estado} />
            <Boton
              variante="secundario"
              icono={silencio ? 'volume_off' : 'volume_up'}
              aria-pressed={silencio}
              onClick={() => {
                fijarSilencio(!silencio);
                setSilencio(!silencio);
              }}
            >
              {silencio ? 'Sonido apagado' : 'Sonido encendido'}
            </Boton>
          </>
        }
      />
      {rezagados ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800"
        >
          <Icono nombre="sync_problem" className="!text-lg" />
          <p className="flex-1">
            <span className="font-medium">{rezagados.mensaje}</span>: {rezagados.detalle.join(', ')}
            . Lo que se registró allí todavía no aparece en esta pantalla.
          </p>
          <Link to="/admin/cierre" className="font-medium underline">
            Ver dispositivos
          </Link>
        </div>
      ) : null}
      <FilaEspera
        estado={estado}
        ahora={ahora}
        puedeSalir={puedeMarcar}
        puedeCobrar={puedeCobrar}
        alAbrir={(s) => setAbierto(s.id)}
        alSalir={(s) => marcas.pedir('salida', s)}
        alCobrar={(s) => setAbierto(s.id)}
      />
      <FiltroDeMotos tarjetas={tarjetas} valor={filtro} alCambiar={setFiltro} />
      {visibles.length === 0 ? (
        <EstadoVacio icono="filter_alt_off" titulo="Ninguna moto en este filtro" />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visibles.map(({ moto, servicio }) => (
            <TarjetaMoto
              key={moto.moto_id}
              moto={moto}
              servicio={servicio}
              minutosPrevios={previos}
              uso={usos.get(moto.moto_id)}
              acciones={(accion) => (accion === 'cobrar' ? puedeCobrar : puedeMarcar)}
              alAbrir={(s) => setAbierto(s.id)}
              alAccion={(accion, s) =>
                accion === 'cobrar' ? setAbierto(s.id) : marcas.pedir(accion, s)
              }
            />
          ))}
        </div>
      )}
      {abierto ? <PanelServicio id={abierto} alCerrar={() => setAbierto(null)} /> : null}
      <ModalMarca marcas={marcas} />
    </div>
  );
}
