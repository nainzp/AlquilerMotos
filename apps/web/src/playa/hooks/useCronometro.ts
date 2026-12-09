// T096 · Cronómetro de un servicio en el agua (RF-018): transcurrido, restante y progreso calculados con
// la hora corregida por el desfase del servidor (R-15) y la salida registrada. Sigue funcionando sin
// conexión porque solo depende del reloj del dispositivo.
import { useEffect, useState } from 'react';
import { reloj } from '../../offline/reloj.js';
import { type EstadoCronometro, estadoCronometro } from '../logica.js';

/** Hora corregida que se actualiza cada segundo mientras `activo`. */
export function useAhora(activo = true): number {
  const [ahora, setAhora] = useState(() => reloj.ahoraCorregido().getTime());
  useEffect(() => {
    if (!activo) return;
    const id = setInterval(() => setAhora(reloj.ahoraCorregido().getTime()), 1000);
    return () => clearInterval(id);
  }, [activo]);
  return ahora;
}

export function useCronometro(
  salidaEn: string | null,
  minutosContratados: number,
  minutosPrevios: number,
): EstadoCronometro | null {
  const ahora = useAhora(salidaEn !== null);
  return salidaEn ? estadoCronometro(salidaEn, minutosContratados, ahora, minutosPrevios) : null;
}
