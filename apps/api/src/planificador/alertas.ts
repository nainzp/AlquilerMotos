// RF-019 · Cálculo de la alerta de un servicio en el agua (lo usan el planificador y el estado de la
// jornada). «por_vencer» cuando faltan `alerta.minutos_previos` o menos; «vencido» al cumplirse.
import type { AlertaCronometro } from '@malibu/contratos';

export interface EnElAgua {
  servicio_id: string;
  moto_id: string;
  salida_en: Date;
  minutos_contratados: number;
}

export function alertaDe(
  s: EnElAgua,
  minutosPrevios: number,
  ahora: number,
): AlertaCronometro | null {
  const restanteMs = s.minutos_contratados * 60_000 - (ahora - s.salida_en.getTime());
  const base = { servicio_id: s.servicio_id, moto_id: s.moto_id };
  if (restanteMs <= 0) {
    return {
      ...base,
      tipo: 'vencido',
      minutos_restantes: 0,
      minutos_exceso: Math.floor(-restanteMs / 60_000),
    };
  }
  if (restanteMs <= minutosPrevios * 60_000) {
    return {
      ...base,
      tipo: 'por_vencer',
      minutos_restantes: Math.ceil(restanteMs / 60_000),
      minutos_exceso: 0,
    };
  }
  return null;
}
