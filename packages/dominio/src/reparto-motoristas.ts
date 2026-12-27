// T038 · Reparto de la comisión de los motoristas (RN-11): en partes iguales entre los del día o, con la regla
// por servicio, según las ventas que atendió cada uno en la moto.
import { Decimal as DecimalBase } from 'decimal.js';
import {
  type EntradaDecimal,
  Decimal,
  R,
  aMonto,
  aPct,
  aTexto,
  porcentaje,
  sumar,
} from './decimal.js';

export interface VentasMotorista {
  motoristaId: string;
  ventas: EntradaDecimal;
}

export interface ParteMotorista {
  motoristaId: string;
  ventas: string;
  /** MOTORISTA_k: su comisión en esta moto. */
  motorista: string;
  /** MANTENIM._k = R(MOTORISTA_k × pK / 100), descontado de su pago. */
  mantenimiento: string;
  /** MOTOR_NETO_k = MOTORISTA_k − MANTENIM._k: lo que se le transfiere. */
  motoristaNeto: string;
}

/**
 * MOTORISTA_k = R(MOTORISTA × V_k / V). El residuo de redondeo va al motorista de mayor V_k; en empate,
 * al primero de la lista. Así Σ MOTORISTA_k = MOTORISTA siempre.
 */
export function repartirMotoristas(e: {
  motorista: EntradaDecimal;
  pctMantenimiento: EntradaDecimal;
  ventas: readonly VentasMotorista[];
}): ParteMotorista[] {
  if (e.ventas.length === 0) return [];
  const motorista = aMonto(e.motorista, 'motorista');
  const pctMantenimiento = aPct(e.pctMantenimiento, 'pctMantenimiento');
  const ventas = e.ventas.map((v, i) => aMonto(v.ventas, `ventas[${i}]`));
  const total = sumar(ventas);

  const partes: DecimalBase[] = ventas.map((v) =>
    total.isZero() ? new Decimal(0) : R(motorista.times(v).dividedBy(total)),
  );
  let mayor = 0;
  ventas.forEach((v, i) => {
    if (v.gt(ventas[mayor]!)) mayor = i;
  });
  partes[mayor] = partes[mayor]!.plus(motorista.minus(sumar(partes)));

  return e.ventas.map((v, i) => {
    const parte = partes[i]!;
    const mantenimiento = porcentaje(parte, pctMantenimiento);
    return {
      motoristaId: v.motoristaId,
      ventas: aTexto(ventas[i]!),
      motorista: aTexto(parte),
      mantenimiento: aTexto(mantenimiento),
      motoristaNeto: aTexto(parte.minus(mantenimiento)),
    };
  });
}

export interface ParteBolsa {
  motoristaId: string;
  comision: string;
  mantenimiento: string;
  neto: string;
}

/** Divide pesos enteros entre `n`; los que sobran de la división van de a uno a los primeros. */
export function enPartes(total: DecimalBase, n: number): DecimalBase[] {
  const parte = total.dividedToIntegerBy(n);
  const sobran = total.minus(parte.times(n));
  return Array.from({ length: n }, (_, i) => (sobran.gt(i) ? parte.plus(1) : parte));
}

/**
 * RN-11: bolsa de comisiones del día en partes iguales. El mantenimiento que se divide es el que ya se calculó
 * en cada moto, así que lo que se descuenta a los motoristas suma lo mismo que recibe el fondo.
 */
export function repartirBolsa(e: {
  comision: EntradaDecimal;
  mantenimiento: EntradaDecimal;
  motoristas: readonly string[];
}): ParteBolsa[] {
  const n = e.motoristas.length;
  if (n === 0) return [];
  const comisiones = enPartes(aMonto(e.comision, 'comision'), n);
  const mantenimientos = enPartes(aMonto(e.mantenimiento, 'mantenimiento'), n);
  return e.motoristas.map((motoristaId, i) => ({
    motoristaId,
    comision: aTexto(comisiones[i]!),
    mantenimiento: aTexto(mantenimientos[i]!),
    neto: aTexto(comisiones[i]!.minus(mantenimientos[i]!)),
  }));
}
