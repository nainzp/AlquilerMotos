// Campo de formulario con etiqueta, ayuda y error accesibles.
import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react';

interface Base {
  etiqueta: string;
  error?: string | undefined;
  ayuda?: string;
}

const clasesEntrada = (error?: string) =>
  `mt-1 block w-full rounded-lg text-sm ${error ? 'border-rose-400 focus:border-rose-500' : 'border-slate-200 focus:border-primario'}`;

function Envoltura({
  id,
  etiqueta,
  error,
  ayuda,
  children,
}: Base & { id: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium text-slate-700">
        {etiqueta}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="mt-1 text-xs text-rose-700">
          {error}
        </p>
      ) : ayuda ? (
        <p className="mt-1 text-xs text-slate-500">{ayuda}</p>
      ) : null}
    </div>
  );
}

export function Campo({
  etiqueta,
  error,
  ayuda,
  id,
  ...props
}: Base & InputHTMLAttributes<HTMLInputElement> & { id: string }) {
  return (
    <Envoltura id={id} etiqueta={etiqueta} error={error} ayuda={ayuda ?? ''}>
      <input
        id={id}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        className={clasesEntrada(error)}
        {...props}
      />
    </Envoltura>
  );
}

export function Selector({
  etiqueta,
  error,
  ayuda,
  id,
  opciones,
  ...props
}: Base &
  SelectHTMLAttributes<HTMLSelectElement> & {
    id: string;
    opciones: readonly { valor: string; texto: string }[];
  }) {
  return (
    <Envoltura id={id} etiqueta={etiqueta} error={error} ayuda={ayuda ?? ''}>
      <select id={id} aria-invalid={Boolean(error)} className={clasesEntrada(error)} {...props}>
        {opciones.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.texto}
          </option>
        ))}
      </select>
    </Envoltura>
  );
}

export function Interruptor({
  etiqueta,
  marcado,
  alCambiar,
}: {
  etiqueta: string;
  marcado: boolean;
  alCambiar: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-sm text-slate-700">
      <input
        type="checkbox"
        className="h-4 w-4 rounded border-slate-300 text-primario"
        checked={marcado}
        onChange={(e) => alCambiar(e.target.checked)}
      />
      {etiqueta}
    </label>
  );
}
