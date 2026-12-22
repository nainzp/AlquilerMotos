// Lógica pura de la firma dibujada (probada en apps/web/test/contrato.test.ts): los puntos se guardan en el
// recuadro de 600 × 200 del contrato, no en píxeles de la pantalla, y se descartan los que casi se repiten.
import {
  type Firma,
  LIENZO_FIRMA,
  MAXIMO_PUNTOS_FIRMA,
  MAXIMO_TRAZOS_FIRMA,
  MINIMO_PUNTOS_FIRMA,
} from '@malibu/contratos';

export type Punto = Firma[number][number];

/** Distancia mínima entre puntos, en unidades del recuadro: la firma se ve igual con muchos menos datos. */
const DISTANCIA_MINIMA = 4;

const acotar = (v: number, maximo: number) => Math.min(maximo, Math.max(0, Math.round(v)));

/** Posición del puntero → punto del recuadro. */
export function puntoDe(
  x: number,
  y: number,
  caja: { left: number; top: number; width: number; height: number },
): Punto {
  return [
    acotar(((x - caja.left) / caja.width) * LIENZO_FIRMA.ancho, LIENZO_FIRMA.ancho),
    acotar(((y - caja.top) / caja.height) * LIENZO_FIRMA.alto, LIENZO_FIRMA.alto),
  ];
}

const puntosDe = (f: Firma) => f.reduce((t, x) => t + x.length, 0);

/** Empieza un trazo; con la firma llena, no agrega más. */
export function empezarTrazo(f: Firma, p: Punto): Firma {
  if (f.length >= MAXIMO_TRAZOS_FIRMA || puntosDe(f) >= MAXIMO_PUNTOS_FIRMA) return f;
  return [...f, [p]];
}

/** Sigue el último trazo si el puntero se movió lo suficiente. */
export function seguirTrazo(f: Firma, p: Punto): Firma {
  const ultimo = f.at(-1);
  const previo = ultimo?.at(-1);
  if (!ultimo || !previo || puntosDe(f) >= MAXIMO_PUNTOS_FIRMA) return f;
  if (Math.hypot(p[0] - previo[0], p[1] - previo[1]) < DISTANCIA_MINIMA) return f;
  return [...f.slice(0, -1), [...ultimo, p]];
}

export const firmaCompleta = (f: Firma): boolean => puntosDe(f) >= MINIMO_PUNTOS_FIRMA;
