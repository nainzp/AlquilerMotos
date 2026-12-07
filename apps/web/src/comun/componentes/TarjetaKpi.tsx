// T055 · Tarjeta KPI (SRS 7.1): icono en contenedor pastel, rótulo pequeño y cifra tabular.
import { Icono } from './Icono.js';

const FONDOS = {
  info: 'bg-sky-50 text-sky-700',
  exito: 'bg-emerald-50 text-emerald-700',
  alerta: 'bg-amber-50 text-amber-700',
  peligro: 'bg-rose-50 text-rose-700',
};

export function TarjetaKpi({
  rotulo,
  valor,
  icono,
  tono = 'info',
  detalle,
}: {
  rotulo: string;
  valor: string;
  icono: string;
  tono?: keyof typeof FONDOS;
  detalle?: string;
}) {
  return (
    <div className="superficie flex items-start gap-3 p-4">
      <div className={`rounded-xl p-2.5 ${FONDOS[tono]}`}>
        <Icono nombre={icono} />
      </div>
      <div className="min-w-0">
        <p className="text-xs text-slate-500">{rotulo}</p>
        <p className="cifra truncate text-2xl font-semibold text-slate-900">{valor}</p>
        {detalle ? <p className="mt-0.5 text-xs text-slate-500">{detalle}</p> : null}
      </div>
    </div>
  );
}
