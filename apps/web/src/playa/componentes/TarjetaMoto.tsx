// T097 · Tarjeta de una moto en M-02 (y en O-03, T165): nombre, insignia, cronómetro de 30 px, barra de
// 6 px azul/ámbar/carmesí, gasolina inicial, motorista y la acción contextual.
import type { MotoJornada, ServicioRespuesta } from '@malibu/contratos';
import { Boton } from '../../comun/componentes/Boton.js';
import { Icono } from '../../comun/componentes/Icono.js';
import { type EstadoInsignia, Insignia } from '../../comun/componentes/Insignia.js';
import { formatearCronometro, formatearHora, formatearMonto } from '../../comun/formato.js';
import { duracion, type UsoDeMoto } from '../fila.js';
import { useCronometro } from '../hooks/useCronometro.js';
import { InsigniaDron, InsigniaMenor } from './Distintivos.js';
import { IconoPendiente } from './SinConexion.js';
import { type AccionTarjeta, accionDe, TEXTO_ACCION, type TonoCronometro } from '../logica.js';

const BARRA: Record<TonoCronometro, string> = {
  normal: 'bg-primario',
  por_vencer: 'bg-alerta',
  vencido: 'bg-peligro',
};

function insigniaDe(
  moto: MotoJornada,
  tono: TonoCronometro | null,
): { estado: EstadoInsignia; texto?: string } {
  if (tono === 'vencido') return { estado: 'vencido' };
  if (tono === 'por_vencer') return { estado: 'por_vencer' };
  if (moto.estado === 'fuera_servicio')
    return { estado: 'mantenimiento', texto: 'Fuera de servicio' };
  return { estado: moto.estado };
}

export function TarjetaMoto({
  moto,
  servicio,
  minutosPrevios,
  alAccion,
  alAbrir,
  acciones = () => true,
  pendiente = false,
  uso,
}: {
  moto: MotoJornada;
  servicio: ServicioRespuesta | null;
  minutosPrevios: number;
  alAccion: (accion: Exclude<AccionTarjeta, null>, servicio: ServicioRespuesta) => void;
  alAbrir: (servicio: ServicioRespuesta) => void;
  /** Acciones que puede hacer el rol; sin ninguna, la tarjeta es solo de consulta. */
  acciones?: (accion: Exclude<AccionTarjeta, null>) => boolean;
  /** Su servicio tiene operaciones sin sincronizar (T152). */
  pendiente?: boolean;
  /** Lo que lleva hoy la moto en el agua. */
  uso?: UsoDeMoto;
}) {
  const enAgua = servicio?.estado === 'en_agua' ? servicio : null;
  const crono = useCronometro(
    enAgua?.salida_en ?? null,
    enAgua?.minutos_contratados ?? 0,
    minutosPrevios,
  );
  const accion = accionDe(servicio);
  // Las motos no tienen motorista fijo: solo se muestra si alguien tomó el alquiler en curso.
  const atiende = servicio ? servicio.motorista : moto.motorista;
  const salida = servicio?.salida_en ?? null;
  const insignia = insigniaDe(moto, crono?.tono ?? null);
  const tonoTexto =
    crono?.tono === 'vencido'
      ? 'text-rose-700'
      : crono?.tono === 'por_vencer'
        ? 'text-amber-700'
        : 'text-slate-900';

  return (
    <article
      data-moto={moto.codigo}
      className={`superficie flex flex-col gap-3 p-4 ${crono?.tono === 'vencido' ? 'ring-2 ring-peligro/60' : ''}`}
    >
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold">{moto.nombre}</h2>
          <p className="text-xs text-slate-500">
            {moto.codigo}
            {pendiente ? <IconoPendiente /> : null}
          </p>
        </div>
        <Insignia {...insignia} />
      </header>
      {servicio && (servicio.dron || servicio.con_menor) ? (
        <p className="flex flex-wrap gap-1">
          <InsigniaDron servicio={servicio} />
          <InsigniaMenor servicio={servicio} />
        </p>
      ) : null}

      {crono && enAgua ? (
        <button type="button" className="text-left" onClick={() => alAbrir(enAgua)}>
          <p
            className={`cifra text-[30px] font-semibold leading-none ${tonoTexto}`}
            aria-live="off"
          >
            {crono.tono === 'vencido'
              ? `+${formatearCronometro(-crono.restanteS)}`
              : formatearCronometro(crono.transcurridoS)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {crono.tono === 'vencido'
              ? `Exceso de ${crono.excesoMin} min · contratados ${enAgua.minutos_contratados} min`
              : `Quedan ${formatearCronometro(crono.restanteS)} de ${enAgua.minutos_contratados} min`}
          </p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100" aria-hidden>
            <div
              className={`h-full rounded-full ${BARRA[crono.tono]}`}
              style={{ width: `${Math.round(crono.progreso * 100)}%` }}
            />
          </div>
        </button>
      ) : servicio ? (
        <button
          type="button"
          className="min-h-tactil text-left text-sm text-slate-600"
          onClick={() => alAbrir(servicio)}
        >
          {servicio.plan.nombre}
          {servicio.minutos_adicionales > 0 ? ` + ${servicio.minutos_adicionales} min` : ''} ·{' '}
          <span className="cifra">{formatearMonto(servicio.valor_total)}</span>
          {Number(servicio.saldo) > 0 ? (
            <span className="block text-amber-700">
              Saldo <span className="cifra">{formatearMonto(servicio.saldo)}</span>
            </span>
          ) : null}
        </button>
      ) : moto.observacion ? (
        <p className="text-sm text-slate-500">{moto.observacion}</p>
      ) : null}

      <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
        <div className="flex items-center gap-1">
          <Icono nombre="local_gas_station" className="!text-base" />
          <dt className="sr-only">Gasolina inicial</dt>
          <dd className="cifra">{moto.gasolina_inicial_pct} %</dd>
        </div>
        {salida ? (
          <div className="flex items-center gap-1">
            <Icono nombre="directions_boat" className="!text-base" />
            <dt>Salió</dt>
            <dd className="cifra font-semibold">{formatearHora(salida)}</dd>
          </div>
        ) : null}
        {uso && uso.salidas > 0 ? (
          <div className="flex items-center gap-1">
            <Icono nombre="timer" className="!text-base" />
            <dt>Uso de hoy</dt>
            <dd className="cifra">
              {duracion(uso.minutos)} · {uso.salidas} {uso.salidas === 1 ? 'salida' : 'salidas'}
            </dd>
          </div>
        ) : null}
        {atiende ? (
          <div className="flex min-w-0 items-center gap-1">
            <Icono nombre="person" className="!text-base" />
            <dt className="sr-only">Motorista</dt>
            <dd className="truncate">{atiende.nombre}</dd>
          </div>
        ) : null}
      </dl>

      {accion && servicio && acciones(accion) ? (
        <Boton
          tactil
          variante={accion === 'cobrar' ? 'secundario' : 'primario'}
          icono={
            accion === 'salida' ? 'directions_boat' : accion === 'llegada' ? 'anchor' : 'payments'
          }
          onClick={() => alAccion(accion, servicio)}
        >
          {TEXTO_ACCION[accion]}
        </Boton>
      ) : null}
    </article>
  );
}
