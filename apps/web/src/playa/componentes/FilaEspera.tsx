// Fila de espera en M-02 y O-03: los alquileres con contrato que aún no tienen moto, con su turno, lo que falta
// por cobrar y la hora estimada. Con una moto libre, resalta a quién le toca.
import type { EstadoJornadaActual, ServicioRespuesta } from '@malibu/contratos';
import { Boton } from '../../comun/componentes/Boton.js';
import { Icono } from '../../comun/componentes/Icono.js';
import { formatearHora, formatearMonto } from '../../comun/formato.js';
import { motosLibres, turnosDeFila } from '../fila.js';
import { InsigniaDron, InsigniaMenor } from './Distintivos.js';
import { IconoPendiente } from './SinConexion.js';

export function FilaEspera({
  estado,
  ahora,
  pendientes,
  puedeSalir,
  puedeCobrar,
  alAbrir,
  alSalir,
  alCobrar,
}: {
  estado: EstadoJornadaActual;
  ahora: number;
  /** Con operaciones sin sincronizar (T152). */
  pendientes?: ReadonlySet<string>;
  puedeSalir: boolean;
  puedeCobrar: boolean;
  alAbrir: (s: ServicioRespuesta) => void;
  alSalir: (s: ServicioRespuesta) => void;
  alCobrar: (s: ServicioRespuesta) => void;
}) {
  const turnos = turnosDeFila(estado, ahora);
  if (turnos.length === 0) return null;
  const libres = motosLibres(estado.motos).map((m) => m.nombre);
  return (
    <section
      aria-label="Fila de espera"
      className={`superficie p-3 ${libres.length > 0 ? 'ring-2 ring-primario/50' : ''}`}
    >
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <Icono nombre="hourglass_top" className="!text-base" />
        Fila de espera
        <span className="cifra rounded-full bg-slate-100 px-2 py-0.5 text-xs">{turnos.length}</span>
      </h2>
      <p role="status" className="mt-1 text-sm text-slate-600">
        {libres.length > 0
          ? `${libres.length === 1 ? 'Está libre' : 'Están libres'}: ${libres.join(', ')}.`
          : 'Todas las motos están ocupadas.'}
      </p>
      <ol className="mt-2 divide-y divide-slate-100">
        {turnos.map(({ turno, servicio: s, puedeSalir: toca, estimada }) => {
          const debe = Number(s.saldo) > 0;
          return (
            <li key={s.id} className="flex items-center gap-3 py-2" data-turno={turno}>
              <span
                className={`cifra flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${toca ? 'bg-sky-200 text-slate-900' : 'bg-slate-100 text-slate-700'}`}
              >
                {turno}
              </span>
              <button
                type="button"
                className="min-h-tactil min-w-0 flex-1 text-left"
                onClick={() => alAbrir(s)}
              >
                <span className="flex flex-wrap items-center gap-1 font-medium">
                  <span className="truncate">{s.cliente_nombre ?? 'Sin nombre'}</span>
                  <InsigniaDron servicio={s} />
                  <InsigniaMenor servicio={s} />
                  {pendientes?.has(s.id) ? <IconoPendiente /> : null}
                </span>
                <span className="block text-xs text-slate-600">
                  <span className="cifra">{s.minutos_contratados}</span> min ·{' '}
                  {debe ? (
                    <span className="text-amber-700">
                      debe <span className="cifra">{formatearMonto(s.saldo)}</span>
                    </span>
                  ) : (
                    'pagado'
                  )}
                  {!toca && estimada !== null ? (
                    <>
                      {' '}
                      · hacia las{' '}
                      <span className="cifra">
                        {formatearHora(new Date(estimada).toISOString())}
                      </span>
                    </>
                  ) : null}
                </span>
              </button>
              {toca && puedeSalir && (!debe || puedeCobrar) ? (
                <Boton tactil className="shrink-0 !px-3 text-sm" onClick={() => alSalir(s)}>
                  Dar salida
                </Boton>
              ) : debe && puedeCobrar ? (
                <Boton
                  tactil
                  variante="secundario"
                  className="shrink-0 !px-3 text-sm"
                  onClick={() => alCobrar(s)}
                >
                  Cobrar
                </Boton>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
