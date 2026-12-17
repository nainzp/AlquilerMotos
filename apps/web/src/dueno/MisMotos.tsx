// T168 · D-01 Mis motos (RF-051, SRS 7.6): indicadores del mes (solo liquidaciones definitivas) y lista por
// día y moto, con filtro por mes y por moto.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { ResumenDueno } from '@malibu/contratos';
import { api } from '../comun/api/cliente.js';
import { Boton } from '../comun/componentes/Boton.js';
import { EsqueletoTarjetas } from '../comun/componentes/Esqueleto.js';
import { EstadoVacio } from '../comun/componentes/EstadoVacio.js';
import { Icono } from '../comun/componentes/Icono.js';
import { Insignia } from '../comun/componentes/Insignia.js';
import { TarjetaKpi } from '../comun/componentes/TarjetaKpi.js';
import { formatearFecha, formatearMonto } from '../comun/formato.js';
import { fechaNegocio } from '../playa/logica.js';
import { moverMes, nombreMes } from './dueno.js';

export default function MisMotos() {
  // Los filtros van en la dirección: al volver de un día se conservan.
  const [parametros, setParametros] = useSearchParams();
  const actual = fechaNegocio(new Date()).slice(0, 7);
  const pedido = parametros.get('mes') ?? '';
  const mes = /^\d{4}-(0[1-9]|1[0-2])$/.test(pedido) && pedido <= actual ? pedido : actual;
  const moto = parametros.get('moto') ?? '';
  const fijar = (cambio: { mes?: string; moto?: string }) => {
    const p = { mes, moto, ...cambio };
    setParametros(
      { ...(p.mes !== actual ? { mes: p.mes } : {}), ...(p.moto ? { moto: p.moto } : {}) },
      { replace: true },
    );
  };
  const resumen = useQuery({
    queryKey: ['dueno', 'resumen', mes, moto],
    queryFn: () =>
      api.get(`/dueno/resumen?mes=${mes}${moto ? `&moto_id=${moto}` : ''}`, {
        esquema: ResumenDueno,
      }),
    placeholderData: keepPreviousData,
  });
  const r = resumen.data;
  if (resumen.isLoading) return <EsqueletoTarjetas />;
  if (!r) {
    return (
      <EstadoVacio
        icono="cloud_off"
        titulo="No se pudo cargar"
        mensaje={resumen.error?.message ?? ''}
        accion={<Boton onClick={() => void resumen.refetch()}>Reintentar</Boton>}
      />
    );
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-xl font-semibold">Mis motos</h1>
        <div className="flex flex-wrap items-end gap-3">
          {r.motos.length > 1 ? (
            <label className="text-sm">
              <span className="text-slate-600">Moto</span>
              <select
                className="mt-1 block min-h-tactil rounded-lg border-campo text-sm"
                value={moto}
                onChange={(e) => fijar({ moto: e.target.value })}
              >
                <option value="">Todas</option>
                {r.motos.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nombre}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <div className="flex items-center rounded-lg border border-campo bg-white">
            <button
              type="button"
              aria-label="Mes anterior"
              onClick={() => fijar({ mes: moverMes(mes, -1) })}
              className="flex min-h-tactil min-w-[48px] items-center justify-center text-slate-600"
            >
              <Icono nombre="chevron_left" />
            </button>
            <span className="min-w-40 text-center text-sm font-medium" aria-live="polite">
              {nombreMes(mes)}
            </span>
            <button
              type="button"
              aria-label="Mes siguiente"
              disabled={mes >= actual}
              onClick={() => fijar({ mes: moverMes(mes, 1) })}
              className="flex min-h-tactil min-w-[48px] items-center justify-center text-slate-600 disabled:text-slate-300"
            >
              <Icono nombre="chevron_right" />
            </button>
          </div>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <TarjetaKpi
          rotulo="Ventas de sus motos"
          icono="sell"
          valor={formatearMonto(r.kpis.ventas)}
        />
        <TarjetaKpi
          rotulo="Ingreso del dueño"
          icono="payments"
          tono="exito"
          valor={formatearMonto(r.kpis.ingreso_dueno)}
        />
        <TarjetaKpi
          rotulo="Transferido"
          icono="task_alt"
          tono="exito"
          valor={formatearMonto(r.kpis.transferido)}
        />
        <TarjetaKpi
          rotulo="Pendiente"
          icono="hourglass_empty"
          tono="alerta"
          valor={formatearMonto(r.kpis.pendiente)}
        />
      </div>
      {r.dias.length === 0 ? (
        <EstadoVacio
          icono="event_busy"
          titulo="Sin movimiento este mes"
          mensaje="Cada día aparece aquí cuando la empresa cierra la jornada."
        />
      ) : (
        <ul className="superficie divide-y divide-slate-100">
          {r.dias.map((d) => (
            <li key={`${d.jornada_id}-${d.moto.id}`}>
              <Link
                to={`/dueno/liquidaciones/${d.jornada_id}`}
                className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-slate-900">
                    <span className="cifra">{formatearFecha(d.fecha)}</span> · {d.moto.nombre}
                  </p>
                  <p className="text-sm text-slate-500">
                    {d.servicios} {d.servicios === 1 ? 'servicio' : 'servicios'} · venta{' '}
                    <span className="cifra">{formatearMonto(d.venta)}</span>
                  </p>
                </div>
                <div className="text-right">
                  <p
                    className={`cifra font-semibold ${d.ingreso_dueno.startsWith('-') ? 'text-rose-700' : 'text-slate-900'}`}
                  >
                    {formatearMonto(d.ingreso_dueno)}
                  </p>
                  {d.transferencia ? (
                    <Insignia estado={d.transferencia} />
                  ) : (
                    <Insignia estado="pendiente" texto="Preliminar" />
                  )}
                </div>
                <Icono nombre="chevron_right" className="text-slate-400" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
