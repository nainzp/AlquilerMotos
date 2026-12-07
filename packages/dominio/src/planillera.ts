// T036 · Pago de la planillera por moto en la jornada (RF-034, RN-07, P-J).
import { type EntradaDecimal, aMonto, aTexto } from './decimal.js';
import { EntradaInvalida, entero } from './errores.js';

export interface TramoPlanillera {
  desde: number;
  hasta: number;
  valor: EntradaDecimal;
}

/** Ordena los tramos y exige que empiecen en 1 y sean contiguos, sin huecos ni solapes. */
function validarTramos(tramos: readonly TramoPlanillera[]): TramoPlanillera[] {
  const ordenados = [...tramos].sort((a, b) => a.desde - b.desde);
  if (ordenados.length === 0 || ordenados[0]!.desde !== 1) {
    throw new EntradaInvalida('tramos', 'los tramos deben empezar en el minuto 1');
  }
  ordenados.forEach((tramo, i) => {
    if (tramo.hasta < tramo.desde)
      throw new EntradaInvalida('tramos', 'un tramo termina antes de empezar');
    const siguiente = ordenados[i + 1];
    if (siguiente && siguiente.desde !== tramo.hasta + 1) {
      throw new EntradaInvalida('tramos', 'los tramos tienen huecos o se solapan');
    }
  });
  return ordenados;
}

/**
 * RN-07: 0 minutos → $0; dentro de un tramo → su valor; después del último tramo → valor del último más
 * `valorHoraAdicional` por cada hora siguiente, contada hacia arriba o hacia abajo según
 * `planillera.redondeo_hora` (P-J). Se aplica a los minutos facturados de cada moto en el día.
 */
export function pagoPlanillera(e: {
  minutosFacturados: number;
  tramos: readonly TramoPlanillera[];
  params: { valorHoraAdicional: EntradaDecimal; redondeoHora: 'arriba' | 'abajo' };
}): string {
  const minutos = entero(e.minutosFacturados, 'minutosFacturados');
  const tramos = validarTramos(e.tramos);
  if (minutos === 0) return aTexto(aMonto('0'));

  const tramo = tramos.find((t) => minutos >= t.desde && minutos <= t.hasta);
  if (tramo) return aTexto(aMonto(tramo.valor, 'tramos.valor'));

  const ultimo = tramos[tramos.length - 1]!;
  const fraccion = (minutos - ultimo.hasta) / 60;
  const horas = e.params.redondeoHora === 'arriba' ? Math.ceil(fraccion) : Math.floor(fraccion);
  const valorHora = aMonto(e.params.valorHoraAdicional, 'valorHoraAdicional');
  return aTexto(aMonto(ultimo.valor, 'tramos.valor').plus(valorHora.times(horas)));
}
