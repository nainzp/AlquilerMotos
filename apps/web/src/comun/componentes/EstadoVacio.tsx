// T055 · Estado vacío (SRS 7.1): ilustración lineal, mensaje y acción principal.
import type { ReactNode } from 'react';
import { Icono } from './Icono.js';

export function EstadoVacio({
  icono = 'inbox',
  titulo,
  mensaje,
  accion,
}: {
  icono?: string;
  titulo: string;
  mensaje?: string;
  accion?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="rounded-full border-2 border-dashed border-cielo p-4 text-primario">
        <Icono nombre={icono} className="!text-4xl" />
      </div>
      <h2 className="mt-4 text-base font-semibold">{titulo}</h2>
      {mensaje ? <p className="mt-1 max-w-sm text-sm text-slate-500">{mensaje}</p> : null}
      {accion ? <div className="mt-5">{accion}</div> : null}
    </div>
  );
}
