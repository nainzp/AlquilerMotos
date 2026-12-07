// T055 · Botones del SRS 7.1: primario (degradado), secundario y de peligro (solo «Anular» y
// «Rechazar», siempre con confirmación). `tactil` da 48 px de alto para la playa.
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Icono } from './Icono.js';

export type VarianteBoton = 'primario' | 'secundario' | 'peligro';

const VARIANTES: Record<VarianteBoton, string> = {
  primario:
    'bg-gradient-to-r from-sky-600 to-cyan-600 text-white hover:from-sky-700 hover:to-cyan-700',
  secundario: 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
  peligro: 'bg-rose-600 text-white hover:bg-rose-700',
};

export interface PropsBoton extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: VarianteBoton;
  icono?: string;
  tactil?: boolean;
  cargando?: boolean;
  children?: ReactNode;
}

export function Boton({
  variante = 'primario',
  icono,
  tactil,
  cargando,
  className = '',
  children,
  disabled,
  type = 'button',
  ...resto
}: PropsBoton) {
  return (
    <button
      type={type}
      disabled={disabled || cargando}
      aria-busy={cargando || undefined}
      className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 font-semibold transition focus-visible:ring-2 focus-visible:ring-cian focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${tactil ? 'min-h-tactil' : ''} ${VARIANTES[variante]} ${className}`}
      {...resto}
    >
      {cargando ? (
        <Icono nombre="progress_activity" className="animate-spin" />
      ) : icono ? (
        <Icono nombre={icono} />
      ) : null}
      {children}
    </button>
  );
}
