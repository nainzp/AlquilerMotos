// Recuadro para firmar con el dedo, un lápiz o el ratón. Guarda trazos (números), no una imagen: pesa poco
// en la cola sin conexión y se ve nítido en el PDF.
import { useRef } from 'react';
import { type Firma, LIENZO_FIRMA, trazosASvg } from '@malibu/contratos';
import { Icono } from '../componentes/Icono.js';
import { empezarTrazo, puntoDe, seguirTrazo } from './firma.js';

export function RecuadroFirma({
  etiqueta,
  valor,
  alCambiar,
}: {
  etiqueta: string;
  valor: Firma;
  alCambiar: (f: Firma) => void;
}) {
  const puntero = useRef<number | null>(null);
  // Varios movimientos pueden llegar antes de que React vuelva a pintar: se acumulan aquí.
  const actual = useRef(valor);
  actual.current = valor;
  const cambiar = (f: Firma) => {
    if (f === actual.current) return;
    actual.current = f;
    alCambiar(f);
  };
  const soltar = (e: React.PointerEvent) => {
    if (puntero.current === e.pointerId) puntero.current = null;
  };
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-slate-700">{etiqueta}</span>
        <button
          type="button"
          className="flex min-h-tactil items-center gap-1 px-2 text-sm text-primario disabled:text-slate-500"
          disabled={valor.length === 0}
          aria-label={`Borrar ${etiqueta.toLowerCase()}`}
          onClick={() => cambiar([])}
        >
          <Icono nombre="ink_eraser" className="!text-lg" />
          Borrar
        </button>
      </div>
      <svg
        role="img"
        aria-label={`${etiqueta}: ${valor.length > 0 ? 'firmada' : 'sin firmar'}`}
        viewBox={`0 0 ${LIENZO_FIRMA.ancho} ${LIENZO_FIRMA.alto}`}
        // El recuadro conserva la proporción para que la firma no se deforme; el gesto no mueve la página.
        className="block aspect-[3/1] w-full touch-none select-none rounded-lg border-2 border-dashed border-campo bg-white"
        onPointerDown={(e) => {
          if (e.button !== 0 || puntero.current !== null) return;
          e.preventDefault();
          puntero.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          const caja = e.currentTarget.getBoundingClientRect();
          cambiar(empezarTrazo(actual.current, puntoDe(e.clientX, e.clientY, caja)));
        }}
        onPointerMove={(e) => {
          if (puntero.current !== e.pointerId) return;
          const caja = e.currentTarget.getBoundingClientRect();
          cambiar(seguirTrazo(actual.current, puntoDe(e.clientX, e.clientY, caja)));
        }}
        onPointerUp={soltar}
        onPointerCancel={soltar}
      >
        <line x1="40" x2="560" y1="160" y2="160" stroke="#CBD5E1" strokeWidth="2" />
        <path
          d={trazosASvg(valor)}
          fill="none"
          stroke="#0f172a"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}
