// T164 · O-02 Tablero (RF-046, SRS 7.4): ventas, servicios, horas en el agua y caja; ventas por moto,
// medios de pago, motos en el agua con cronómetro, alertas abiertas y actividad, todo en vivo. Recharts
// se carga solo con esta pantalla.
import { memo } from 'react';
import { Link } from 'react-router';
import { Bar, BarChart, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Tablero as DatosTablero } from '@malibu/contratos';
import { Boton } from '../../comun/componentes/Boton.js';
import { EsqueletoTarjetas } from '../../comun/componentes/Esqueleto.js';
import { EstadoVacio } from '../../comun/componentes/EstadoVacio.js';
import { Icono } from '../../comun/componentes/Icono.js';
import { Insignia } from '../../comun/componentes/Insignia.js';
import { TarjetaKpi } from '../../comun/componentes/TarjetaKpi.js';
import {
  formatearCronometro,
  formatearFecha,
  formatearHora,
  formatearMonto,
} from '../../comun/formato.js';
import { BotonAbrirJornada } from '../../playa/componentes/BotonAbrirJornada.js';
import { useAhora } from '../../playa/hooks/useCronometro.js';
import { estadoCronometro } from '../../playa/logica.js';
import { Encabezado } from '../comun/Encabezado.js';
import {
  ALERTA_GRAVE,
  CAJA,
  ICONO_MOVIMIENTO,
  minutosEnAgua,
  porcionesMedios,
  textoDuracion,
} from './datos.js';
import { useTablero } from './useTablero.js';

export default function Tablero() {
  const { data: t, isLoading, isError, error, refetch } = useTablero();
  if (isLoading) return <EsqueletoTarjetas />;
  if (!t) {
    return (
      <EstadoVacio
        icono="cloud_off"
        titulo="No se pudo cargar el tablero"
        mensaje={isError ? error.message : ''}
        accion={<Boton onClick={() => void refetch()}>Reintentar</Boton>}
      />
    );
  }
  return (
    <div className="space-y-4">
      <Encabezado
        titulo="Tablero"
        descripcion={
          t.jornada
            ? `Jornada del ${formatearFecha(t.jornada.fecha)} · actualizado a las ${formatearHora(t.calculado_en)}`
            : 'No hay una jornada en curso'
        }
      />
      {t.jornada ? (
        <EnVivo t={t} />
      ) : (
        <EstadoVacio
          icono="wb_sunny"
          titulo="No hay jornada abierta"
          mensaje="El jefe de playa abre la jornada; las cifras aparecen aquí apenas empiece."
          accion={<BotonAbrirJornada />}
        />
      )}
    </div>
  );
}

function KpiHorasAgua({ t }: { t: DatosTablero }) {
  const ahora = useAhora(t.en_agua.length > 0);
  return (
    <TarjetaKpi
      rotulo="Horas en el agua"
      icono="schedule"
      valor={textoDuracion(minutosEnAgua(t, ahora))}
    />
  );
}

function EnVivo({ t }: { t: DatosTablero }) {
  const caja = CAJA[t.kpis.caja];
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <TarjetaKpi
          rotulo="Ventas del día"
          icono="sell"
          valor={formatearMonto(t.kpis.ventas)}
          detalle={`${Number(t.kpis.dron) > 0 ? `Dron ${formatearMonto(t.kpis.dron)} · ` : ''}Cobrado ${formatearMonto(t.kpis.cobrado)}`}
        />
        <TarjetaKpi
          rotulo="Servicios"
          icono="receipt_long"
          valor={String(t.kpis.servicios)}
          detalle={`${t.en_agua.length} en el agua`}
        />
        <KpiHorasAgua t={t} />
        <TarjetaKpi
          rotulo="Estado de caja"
          icono={caja.icono}
          tono={caja.tono}
          valor={caja.texto}
        />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel titulo="Ventas por moto">
          <VentasPorMoto ventas={t.ventas_por_moto} />
        </Panel>
        <Panel titulo="Medios de pago">
          <MediosPago medios={t.medios_pago} />
        </Panel>
        <Panel titulo="Motos en el agua">
          <EnAgua t={t} />
        </Panel>
        <Panel titulo="Alertas abiertas">
          <Alertas alertas={t.alertas} />
        </Panel>
      </div>
      <Panel titulo="Actividad reciente">
        <Actividad actividad={t.actividad} />
      </Panel>
    </>
  );
}

function Panel({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="superficie min-w-0 p-4" aria-label={titulo}>
      <h2 className="mb-3 text-sm font-semibold text-slate-700">{titulo}</h2>
      {children}
    </section>
  );
}

const Vacio = ({ children }: { children: string }) => (
  <p className="py-6 text-center text-sm text-slate-500">{children}</p>
);

function GloboVentas({
  active,
  payload,
}: {
  active?: boolean;
  payload?: readonly { payload?: { moto: string; valor: number; servicios: number } }[];
}) {
  const d = payload?.[0]?.payload;
  if (!active || !d) return null;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm shadow-lg">
      <p className="cifra font-semibold text-slate-900">{formatearMonto(d.valor)}</p>
      <p className="text-slate-600">
        {d.moto} · {d.servicios} {d.servicios === 1 ? 'servicio' : 'servicios'}
      </p>
    </div>
  );
}

/** Una sola serie: un solo color, el nombre en el eje y el monto a la derecha de cada barra. */
const VentasPorMoto = memo(function VentasPorMoto({
  ventas,
}: {
  ventas: DatosTablero['ventas_por_moto'];
}) {
  const datos = ventas.map((v) => ({
    moto: v.moto.nombre,
    valor: Number(v.valor),
    servicios: v.servicios,
  }));
  if (!datos.some((d) => d.valor > 0)) return <Vacio>Todavía no hay ventas.</Vacio>;
  return (
    <>
      <div style={{ height: datos.length * 36 + 8 }} aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={datos}
            layout="vertical"
            margin={{ top: 4, right: 88, bottom: 4, left: 0 }}
            accessibilityLayer={false}
          >
            <XAxis type="number" hide domain={[0, 'dataMax']} />
            <YAxis
              type="category"
              dataKey="moto"
              width={128}
              axisLine={{ stroke: '#cbd5e1' }}
              tickLine={false}
              tick={{ fill: '#475569', fontSize: 12 }}
            />
            <Tooltip cursor={{ fill: '#f1f5f9' }} content={<GloboVentas />} />
            <Bar
              dataKey="valor"
              fill="#0071BB"
              barSize={18}
              radius={[0, 4, 4, 0]}
              isAnimationActive={false}
            >
              <LabelList
                dataKey="valor"
                position="right"
                formatter={(v) => formatearMonto(Number(v))}
                fill="#0f172a"
                fontSize={12}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ul className="sr-only">
        {datos.map((d) => (
          <li key={d.moto}>
            {d.moto}: {formatearMonto(d.valor)} en {d.servicios} servicios
          </li>
        ))}
      </ul>
    </>
  );
});

/** Barra apilada con su tabla: nombre, monto y porcentaje de cada medio (la identidad no es solo color). */
function MediosPago({ medios }: { medios: DatosTablero['medios_pago'] }) {
  const porciones = porcionesMedios(medios);
  const total = porciones.reduce((s, p) => s + p.valor, 0);
  if (total === 0) return <Vacio>Todavía no hay pagos.</Vacio>;
  return (
    <>
      <div className="flex h-5 gap-0.5 overflow-hidden rounded" aria-hidden>
        {porciones
          .filter((p) => p.valor > 0)
          .map((p) => (
            <div
              key={p.id}
              title={`${p.nombre}: ${formatearMonto(p.valor)} (${p.pct} %)`}
              style={{ flexGrow: p.valor, flexBasis: 0, minWidth: 4, backgroundColor: p.color }}
              className="transition-opacity hover:opacity-80"
            />
          ))}
      </div>
      <table className="mt-3 w-full text-sm">
        <thead className="sr-only">
          <tr>
            <th>Medio</th>
            <th>Valor</th>
            <th>Porcentaje</th>
          </tr>
        </thead>
        <tbody>
          {porciones.map((p) => (
            <tr key={p.id} data-medio={p.nombre} className={p.valor > 0 ? '' : 'text-slate-500'}>
              <td className="py-1">
                <span
                  aria-hidden
                  className="mr-2 inline-block h-2.5 w-2.5 rounded-sm"
                  style={{ backgroundColor: p.color }}
                />
                {p.nombre}
              </td>
              <td className="cifra py-1 text-right">{formatearMonto(p.valor)}</td>
              <td className="cifra w-14 py-1 text-right text-slate-500">{p.pct} %</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t border-slate-200 font-semibold">
          <tr>
            <td className="py-1">Total recibido</td>
            <td className="cifra py-1 text-right">{formatearMonto(total)}</td>
            <td />
          </tr>
        </tfoot>
      </table>
    </>
  );
}

function EnAgua({ t }: { t: DatosTablero }) {
  const ahora = useAhora(t.en_agua.length > 0);
  if (t.en_agua.length === 0) return <Vacio>Ninguna moto está en el agua.</Vacio>;
  return (
    <ul className="divide-y divide-slate-100">
      {t.en_agua.map((s) => {
        const c = estadoCronometro(s.salida_en, s.minutos_contratados, ahora, t.minutos_previos);
        return (
          <li key={s.servicio_id} className="flex items-center gap-3 py-2 text-sm">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium text-slate-900">{s.moto.nombre}</p>
              <p className="truncate text-xs text-slate-500">
                {s.motorista ? `${s.motorista} · ` : ''}
                {s.minutos_contratados} min
              </p>
            </div>
            <Insignia
              estado={
                c.tono === 'vencido'
                  ? 'vencido'
                  : c.tono === 'por_vencer'
                    ? 'por_vencer'
                    : 'en_agua'
              }
            />
            <span
              className={`cifra w-20 text-right text-base font-semibold ${c.tono === 'vencido' ? 'text-rose-700' : c.tono === 'por_vencer' ? 'text-amber-700' : 'text-slate-900'}`}
            >
              {c.tono === 'vencido'
                ? `+${formatearCronometro(-c.restanteS)}`
                : formatearCronometro(c.transcurridoS)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function Alertas({ alertas }: { alertas: DatosTablero['alertas'] }) {
  if (alertas.length === 0) {
    return (
      <p className="flex items-center justify-center gap-2 py-6 text-sm text-emerald-700">
        <Icono nombre="check_circle" />
        Sin alertas abiertas
      </p>
    );
  }
  return (
    <ul className="space-y-2">
      {alertas.map((a) => {
        const grave = ALERTA_GRAVE.has(a.codigo);
        return (
          <li key={a.codigo}>
            <Link
              to={a.enlace}
              className={`flex items-start gap-2 rounded-lg px-3 py-2 text-sm ${grave ? 'bg-rose-50 text-rose-700 hover:bg-rose-100' : 'bg-amber-50 text-amber-800 hover:bg-amber-100'}`}
            >
              <Icono nombre={grave ? 'error' : 'warning'} className="!text-lg" />
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{a.mensaje}</span>
                {a.detalle.length > 0 ? (
                  <span className="block truncate text-xs">{a.detalle.join(', ')}</span>
                ) : null}
              </span>
              <Icono nombre="chevron_right" className="!text-lg" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function Actividad({ actividad }: { actividad: DatosTablero['actividad'] }) {
  if (actividad.length === 0) return <Vacio>Sin movimientos todavía.</Vacio>;
  return (
    <ul className="divide-y divide-slate-100 text-sm">
      {actividad.map((m) => (
        <li key={m.id} className="flex items-center gap-3 py-2">
          <span className="cifra w-12 text-xs text-slate-500">{formatearHora(m.en)}</span>
          <Icono nombre={ICONO_MOVIMIENTO[m.tipo]} className="!text-lg text-slate-500" />
          <span className="min-w-0 flex-1 truncate">
            <span className="font-medium text-slate-900">{m.sujeto}</span>{' '}
            <span className="text-slate-600">{m.detalle}</span>
          </span>
          {m.valor ? <span className="cifra">{formatearMonto(m.valor)}</span> : null}
        </li>
      ))}
    </ul>
  );
}
