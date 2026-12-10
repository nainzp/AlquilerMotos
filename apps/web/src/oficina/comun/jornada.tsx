// Jornada consultada en las pantallas de registros de la oficina (O-06 a O-08): la del día elegido,
// hoy por defecto. Sin jornada ese día, la pantalla lo dice.
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { JornadaRespuesta, Paginado } from '@malibu/contratos';
import { api } from '../../comun/api/cliente.js';
import { fechaNegocio } from '../../playa/logica.js';

/** Fecha inicial: la de `?fecha=AAAA-MM-DD` (enlaces desde O-19 Jornadas) o la de hoy. */
export function fechaInicial(busqueda: string, hoy: string): string {
  const f = new URLSearchParams(busqueda).get('fecha');
  return f && /^\d{4}-\d{2}-\d{2}$/.test(f) && f <= hoy ? f : hoy;
}

export function useJornadaDelDia() {
  const hoy = fechaNegocio(new Date());
  const [fecha, setFecha] = useState(() => fechaInicial(window.location.search, hoy));
  const consulta = useQuery({
    queryKey: ['jornadas', 'dia', fecha],
    queryFn: async () => {
      const r = await api.get(`/jornadas?desde=${fecha}&hasta=${fecha}&tamano=10`, {
        esquema: Paginado(JornadaRespuesta),
      });
      return r.datos[0] ?? null;
    },
  });
  return { fecha, setFecha, hoy, jornada: consulta.data ?? null, cargando: consulta.isLoading };
}

export function SelectorFecha({
  fecha,
  hoy,
  alCambiar,
}: {
  fecha: string;
  hoy: string;
  alCambiar: (f: string) => void;
}) {
  return (
    <label className="text-sm">
      <span className="sr-only">Fecha de la jornada</span>
      <input
        type="date"
        max={hoy}
        className="rounded-lg border-slate-200 text-sm"
        value={fecha}
        onChange={(e) => e.target.value && alCambiar(e.target.value)}
      />
    </label>
  );
}

/** Pestañas simples de una pantalla de la oficina. */
export function Pestanas<T extends string>({
  opciones,
  valor,
  alCambiar,
}: {
  opciones: { valor: T; texto: string; cuenta?: number }[];
  valor: T;
  alCambiar: (v: T) => void;
}) {
  return (
    <div role="tablist" className="flex gap-1 border-b border-slate-200">
      {opciones.map((o) => (
        <button
          key={o.valor}
          type="button"
          role="tab"
          aria-selected={valor === o.valor}
          onClick={() => alCambiar(o.valor)}
          className={`-mb-px border-b-2 px-4 py-2 text-sm ${
            valor === o.valor
              ? 'border-primario font-semibold text-primario'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          {o.texto}
          {o.cuenta ? (
            <span className="ml-1.5 rounded-full bg-amber-50 px-1.5 text-xs text-amber-700">
              {o.cuenta}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}
