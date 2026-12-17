// Filtros por estado de las tarjetas de M-02 y O-03, con cuántas motos hay en cada uno.
import { type FiltroMotos, pasaFiltro, type tarjetasDe } from '../logica.js';

const FILTROS: { valor: FiltroMotos; texto: string }[] = [
  { valor: 'todas', texto: 'Todas' },
  { valor: 'disponible', texto: 'Disponibles' },
  { valor: 'en_agua', texto: 'En el agua' },
  { valor: 'por_vencer', texto: 'Por vencer' },
  { valor: 'mantenimiento', texto: 'Mantenimiento' },
];

export function FiltroDeMotos({
  tarjetas,
  valor,
  alCambiar,
}: {
  tarjetas: ReturnType<typeof tarjetasDe>;
  valor: FiltroMotos;
  alCambiar: (f: FiltroMotos) => void;
}) {
  return (
    <div
      className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1"
      role="group"
      aria-label="Filtrar motos"
    >
      {FILTROS.map((f) => (
        <button
          key={f.valor}
          type="button"
          aria-pressed={valor === f.valor}
          onClick={() => alCambiar(f.valor)}
          className={`min-h-[40px] shrink-0 rounded-full border px-3 text-sm ${valor === f.valor ? 'border-primario bg-sky-50 font-semibold text-primario' : 'border-slate-200 bg-white text-slate-600'}`}
        >
          {f.texto}{' '}
          <span className="cifra">
            {tarjetas.filter((t) => pasaFiltro(f.valor, t.moto, t.tono)).length}
          </span>
        </button>
      ))}
    </div>
  );
}
