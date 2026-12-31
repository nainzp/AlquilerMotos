// RN-28 · Cuánto asume cada moto de la planillera y de los almuerzos del día, como en la planilla de papel (15 y 27 de
// diciembre de 2026), y el ajuste a mano de la oficina antes del cierre. El total del día nunca cambia.
import { type EntradaDecimal, Decimal, aMonto, aTexto, sumar } from './decimal.js';
import { EntradaInvalida } from './errores.js';
import { enPartes } from './reparto-motoristas.js';

/**
 * Partes iguales entre las motos activas, en múltiplos de `multiplo` pesos. Los múltiplos que sobran van de a uno a
 * las primeras de la lista, y lo que no completa un múltiplo, a la siguiente. Con múltiplo 5.000: $57.500 entre 4
 * son 15.000, 15.000, 15.000 y 12.500; $50.000 entre 4 son 15.000, 15.000, 10.000 y 10.000.
 */
export function repartirEnMultiplos(e: {
  total: EntradaDecimal;
  multiplo: EntradaDecimal;
  activas: readonly boolean[];
}): string[] {
  const total = aMonto(e.total, 'total');
  const multiplo = aMonto(e.multiplo, 'planillera.reparto_multiplo');
  if (!multiplo.isInteger() || multiplo.lt(1)) {
    throw new EntradaInvalida('planillera.reparto_multiplo', 'va en pesos enteros, desde 1');
  }
  const n = e.activas.filter(Boolean).length;
  if (n === 0) return e.activas.map(() => aTexto(new Decimal(0)));
  const unidades = total.dividedToIntegerBy(multiplo);
  const partes = enPartes(unidades, n).map((u) => u.times(multiplo));
  const siguiente = unidades.mod(n).toNumber();
  partes[siguiente] = partes[siguiente]!.plus(total.minus(unidades.times(multiplo)));
  let i = 0;
  return e.activas.map((activa) => aTexto(activa ? partes[i++]! : new Decimal(0)));
}

/** Un almuerzo completo a cada moto activa, en el orden de la lista; si hay más almuerzos que motos, otra vuelta. */
export function almuerzosPorMoto(e: {
  valorPorMotorista: EntradaDecimal;
  motoristas: number;
  activas: readonly boolean[];
}): string[] {
  const valor = aMonto(e.valorPorMotorista, 'almuerzo.valor_motorista');
  if (valor.isNegative() || !valor.isInteger()) {
    throw new EntradaInvalida(
      'almuerzo.valor_motorista',
      'el almuerzo va en pesos enteros y no puede ser negativo',
    );
  }
  const n = e.activas.filter(Boolean).length;
  const cuantos = n > 0 ? enPartes(new Decimal(e.motoristas), n) : [];
  let i = 0;
  return e.activas.map((activa) => aTexto(activa ? valor.times(cuantos[i++]!) : new Decimal(0)));
}

export interface RepartoCosto {
  total: string;
  /** Lo que asume cada moto, en el orden recibido. */
  valores: string[];
  /** Lo que propone el Sistema sin el ajuste. */
  propuestos: string[];
  /** `ajustado`: rige lo que escribió la oficina. `vencido`: ese ajuste ya no suma el total y no se aplicó. */
  estado: 'propuesto' | 'ajustado' | 'vencido';
}

/**
 * Aplica el ajuste de la oficina si todavía vale: pesos enteros, sin negativos, solo en motos activas y con la misma
 * suma. Si cambió algo del día y ya no cuadra, rige la propuesta y queda «vencido» para que lo revisen.
 */
export function aplicarAjuste(e: {
  propuestos: readonly string[];
  ajustes: readonly (EntradaDecimal | null | undefined)[];
  activas: readonly boolean[];
}): RepartoCosto {
  const propuestos = [...e.propuestos];
  const total = sumar(propuestos.map((p) => new Decimal(p)));
  const base = { total: aTexto(total), propuestos };
  if (e.ajustes.every((a) => a === null || a === undefined)) {
    return { ...base, valores: propuestos, estado: 'propuesto' };
  }
  const valores = e.ajustes.map((a, i) => aMonto(a ?? '0', `ajustes[${i}]`));
  const vale =
    sumar(valores).eq(total) &&
    valores.every((v, i) => v.isInteger() && !v.isNegative() && (e.activas[i]! || v.isZero()));
  return vale
    ? { ...base, valores: valores.map((v) => aTexto(v)), estado: 'ajustado' }
    : { ...base, valores: propuestos, estado: 'vencido' };
}
