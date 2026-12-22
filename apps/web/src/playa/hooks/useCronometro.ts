// T096 · Cronómetro de un servicio en el agua (RF-018): transcurrido, restante y progreso calculados con
// la hora corregida por el desfase del servidor (R-15) y la salida registrada. Un único reloj compartido
// (`useSyncExternalStore`, PERF-10) evita múltiples intervalos por segundo.
import { useSyncExternalStore } from 'react';
import { reloj } from '../../offline/reloj.js';
import { type EstadoCronometro, estadoCronometro } from '../logica.js';

const oyentes = new Set<() => void>();
let instante = reloj.ahoraCorregido().getTime();
let temporizador: ReturnType<typeof setInterval> | null = null;

function suscribirActivo(aviso: () => void): () => void {
  if (oyentes.size === 0) {
    instante = reloj.ahoraCorregido().getTime();
    temporizador = setInterval(() => {
      instante = reloj.ahoraCorregido().getTime();
      for (const fn of oyentes) fn();
    }, 1000);
  }
  oyentes.add(aviso);
  return () => {
    oyentes.delete(aviso);
    if (oyentes.size === 0 && temporizador !== null) {
      clearInterval(temporizador);
      temporizador = null;
    }
  };
}

const suscribirInactivo = () => () => undefined;
const leerInstante = () => instante;

/** Hora corregida que se actualiza cada segundo mientras `activo`, compartiendo un solo temporizador. */
export function useAhora(activo = true): number {
  return useSyncExternalStore(
    activo ? suscribirActivo : suscribirInactivo,
    leerInstante,
    leerInstante,
  );
}

export function useCronometro(
  salidaEn: string | null,
  minutosContratados: number,
  minutosPrevios: number,
): EstadoCronometro | null {
  const ahora = useAhora(salidaEn !== null);
  return salidaEn ? estadoCronometro(salidaEn, minutosContratados, ahora, minutosPrevios) : null;
}
