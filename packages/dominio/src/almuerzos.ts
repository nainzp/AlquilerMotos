// Almuerzos de los motoristas (respuesta del cliente, 27-dic-2026): un valor fijo por cada motorista del día, que
// se reparte entre las motos que trabajaron y se resta antes del porcentaje del motorista (RN-04).
import { type EntradaDecimal, Decimal, aMonto, aTexto } from './decimal.js';
import { EntradaInvalida } from './errores.js';
import { enPartes } from './reparto-motoristas.js';

/**
 * Almuerzo que asume cada moto, en el orden recibido. Las que no tuvieron servicios quedan en $0; los pesos que
 * sobran de la división van de a uno a las primeras. Sin motos con servicios no hay a quién cargarlo.
 */
export function repartirAlmuerzos(e: {
  valorPorMotorista: EntradaDecimal;
  motoristas: number;
  /** Servicios de cada moto. */
  servicios: readonly number[];
}): string[] {
  const valor = aMonto(e.valorPorMotorista, 'almuerzo.valor_motorista');
  if (valor.isNegative() || !valor.isInteger()) {
    throw new EntradaInvalida(
      'almuerzo.valor_motorista',
      'el almuerzo va en pesos enteros y no puede ser negativo',
    );
  }
  const activas = e.servicios.filter((n) => n > 0).length;
  const partes = activas > 0 ? enPartes(valor.times(e.motoristas), activas) : [];
  let i = 0;
  return e.servicios.map((n) => aTexto(n > 0 ? partes[i++]! : new Decimal(0)));
}
