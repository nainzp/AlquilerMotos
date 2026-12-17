// T168 · D-02 Liquidación del día (RF-051, SRS 7.6): la cuenta de la planilla de cada moto, sus servicios, el
// aporte al fondo de mantenimiento, la transferencia y el PDF.
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { LiquidacionDueno } from '@malibu/contratos';
import { api } from '../comun/api/cliente.js';
import { Boton } from '../comun/componentes/Boton.js';
import { EsqueletoFilas } from '../comun/componentes/Esqueleto.js';
import { EstadoVacio } from '../comun/componentes/EstadoVacio.js';
import { Icono } from '../comun/componentes/Icono.js';
import { Insignia } from '../comun/componentes/Insignia.js';
import { useToast } from '../comun/componentes/Toast.js';
import { descargarArchivo } from '../comun/descargas.js';
import { formatearFecha, formatearHora, formatearMonto } from '../comun/formato.js';
import { cuentaDeMoto, TEXTO_TRANSFERENCIA } from './dueno.js';

export default function LiquidacionDia() {
  const { jornada_id: id } = useParams();
  const toast = useToast();
  const consulta = useQuery({
    queryKey: ['dueno', 'liquidacion', id],
    queryFn: () => api.get(`/dueno/liquidaciones/${id}`, { esquema: LiquidacionDueno }),
  });
  const pdf = useMutation({
    mutationFn: (ruta: string) => descargarArchivo(ruta),
    onError: (e) => toast('error', e.message),
  });
  const volver = (
    <Link to="/dueno" className="inline-flex min-h-tactil items-center gap-1 text-sm text-primario">
      <Icono nombre="arrow_back" className="!text-lg" />
      Mis motos
    </Link>
  );
  if (consulta.isLoading) return <EsqueletoFilas />;
  const l = consulta.data;
  if (!l) {
    return (
      <>
        {volver}
        <EstadoVacio
          icono="lock"
          titulo="No se puede mostrar la liquidación"
          mensaje={consulta.error?.message ?? ''}
        />
      </>
    );
  }
  const t = l.transferencia;
  return (
    <div className="space-y-4">
      {volver}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">
            Liquidación del {formatearFecha(l.jornada.fecha)}
          </h1>
          <p
            className={`mt-1 inline-block rounded-full px-3 py-1 text-sm font-semibold ${l.tipo === 'preliminar' ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'}`}
          >
            {l.tipo === 'preliminar'
              ? 'Preliminar: puede cambiar hasta el cierre'
              : `Definitiva v${l.version}`}
          </p>
        </div>
        {l.pdf ? (
          <Boton
            tactil
            icono="download"
            cargando={pdf.isPending}
            onClick={() => pdf.mutate(l.pdf!)}
          >
            Descargar PDF
          </Boton>
        ) : null}
      </div>

      <section className="superficie flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <p className="text-sm text-slate-500">Ingreso del día</p>
          <p
            className={`cifra text-3xl font-semibold ${l.total.startsWith('-') ? 'text-rose-700' : ''}`}
          >
            {formatearMonto(l.total)}
          </p>
        </div>
        {t ? (
          <div className="text-sm sm:text-right">
            <Insignia estado={t.estado} />
            <p className="mt-1 text-slate-600">{TEXTO_TRANSFERENCIA[t.estado]}</p>
            {t.referencia ? (
              <p className="text-slate-500">
                Referencia <span className="cifra">{t.referencia}</span>
                {t.transferido_en
                  ? ` · ${formatearFecha(t.transferido_en)} ${formatearHora(t.transferido_en)}`
                  : ''}
              </p>
            ) : null}
            {t.motivo_retencion ? <p className="text-rose-700">{t.motivo_retencion}</p> : null}
          </div>
        ) : null}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        {l.por_moto.map((m) => {
          const servicios = l.servicios.filter((s) => s.moto.id === m.moto.id);
          return (
            <section key={m.moto.id} className="superficie p-4" aria-label={m.moto.nombre}>
              <h2 className="font-semibold">{m.moto.nombre}</h2>
              <p className="text-sm text-slate-500">
                {servicios.length} {servicios.length === 1 ? 'servicio' : 'servicios'} ·{' '}
                {m.minutos_facturados} min cobrados
              </p>
              <dl className="mt-3 text-sm">
                {cuentaDeMoto(m).map((f) => (
                  <div
                    key={f.rotulo}
                    className={`flex justify-between gap-4 py-1.5 ${f.total ? 'border-t border-slate-200 font-semibold' : 'text-slate-600'}`}
                  >
                    <dt>{f.rotulo}</dt>
                    <dd
                      className={`cifra ${f.total && f.valor.startsWith('-') ? 'text-rose-700' : ''}`}
                    >
                      {formatearMonto(f.valor)}
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                Aporte del día al fondo de mantenimiento:{' '}
                <span className="cifra font-medium">{formatearMonto(m.mantenimiento)}</span>. Lo
                asume el motorista; no se descuenta de su ingreso.
              </p>
              {servicios.length > 0 ? (
                <table className="mt-3 w-full text-sm">
                  <thead className="text-left text-[11px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="py-1.5">Hora</th>
                      <th className="py-1.5">Plan</th>
                      <th className="py-1.5 text-right">Min</th>
                      <th className="py-1.5 text-right">Valor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {servicios.map((s) => (
                      <tr key={s.id}>
                        <td className="cifra whitespace-nowrap py-1.5">
                          {s.salida_en ? formatearHora(s.salida_en) : '—'}
                          {s.llegada_en ? `–${formatearHora(s.llegada_en)}` : ''}
                        </td>
                        <td className="py-1.5">{s.plan}</td>
                        <td className="cifra py-1.5 text-right">{s.minutos}</td>
                        <td className="cifra py-1.5 text-right">{formatearMonto(s.valor_total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : null}
            </section>
          );
        })}
      </div>
      {l.saldo_fondo ? (
        <p className="text-sm text-slate-500">
          Saldo del fondo de mantenimiento (bolsa común de la flota):{' '}
          <span className="cifra">{formatearMonto(l.saldo_fondo)}</span>
        </p>
      ) : null}
    </div>
  );
}
