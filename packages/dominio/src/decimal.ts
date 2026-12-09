// T024 · Aritmética decimal exacta del motor (principio III, RN-20). Nunca coma flotante para montos.
import { Decimal as DecimalBase } from 'decimal.js';
import { EntradaInvalida } from './errores.js';

/** Decimal con redondeo ROUND_HALF_UP: las mitades se alejan de cero, igual que R(x) y round() de PostgreSQL. */
export const Decimal = DecimalBase.clone({ precision: 40, rounding: DecimalBase.ROUND_HALF_UP });
export type Decimal = DecimalBase;

/** Monto, porcentaje o galones de entrada: texto decimal ("120000", "16.50") o Decimal. */
export type EntradaDecimal = string | DecimalBase;

/** Texto decimal con hasta dos decimales (la forma de NUMERIC(14,2) y de los esquemas de contratos). */
const PATRON = /^-?\d+(\.\d{1,2})?$/;

function aDecimal(valor: EntradaDecimal, campo: string): DecimalBase {
  if (DecimalBase.isDecimal(valor)) {
    if (!valor.isFinite() || valor.decimalPlaces() > 2) {
      throw new EntradaInvalida(campo, 'se esperaba un número finito con hasta dos decimales');
    }
    return new Decimal(valor);
  }
  if (!PATRON.test(valor)) {
    throw new EntradaInvalida(campo, `«${valor}» no es un número decimal con hasta dos decimales`);
  }
  return new Decimal(valor);
}

/** Convierte un monto de entrada (puede ser negativo: ajustes, base, diferencias). */
export function aMonto(valor: EntradaDecimal, campo = 'monto'): DecimalBase {
  return aDecimal(valor, campo);
}

/** Convierte un porcentaje de entrada y exige que esté entre 0 y 100. */
export function aPct(valor: EntradaDecimal, campo = 'porcentaje'): DecimalBase {
  const pct = aDecimal(valor, campo);
  if (pct.isNegative() || pct.gt(100)) {
    throw new EntradaInvalida(campo, 'el porcentaje debe estar entre 0 y 100');
  }
  return pct;
}

/** Convierte galones de entrada (dos decimales, no negativos). */
export function aGalones(valor: EntradaDecimal, campo = 'galones'): DecimalBase {
  const galones = aDecimal(valor, campo);
  if (galones.isNegative()) {
    throw new EntradaInvalida(campo, 'los galones no pueden ser negativos');
  }
  return galones;
}

/** R(x): redondeo al peso entero más cercano, con las mitades alejándose de cero. */
export function R(x: DecimalBase): DecimalBase {
  return x.toDecimalPlaces(0, DecimalBase.ROUND_HALF_UP);
}

/** R(base × pct / 100): cada resultado porcentual se redondea al peso, en el orden de las fórmulas. */
export function porcentaje(base: DecimalBase, pct: DecimalBase): DecimalBase {
  return R(base.times(pct).dividedBy(100));
}

/** Texto con dos decimales ("46000.00"), la forma en que se guarda y se transmite un monto. */
export function aTexto(x: DecimalBase): string {
  return x.isZero() ? '0.00' : x.toFixed(2);
}

/** Suma una lista de Decimal. */
export function sumar(valores: readonly DecimalBase[]): DecimalBase {
  return valores.reduce((total, v) => total.plus(v), new Decimal(0));
}
