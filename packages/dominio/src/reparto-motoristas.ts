// T038 · Reparto del motorista de una moto entre varios motoristas (RN-11).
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
