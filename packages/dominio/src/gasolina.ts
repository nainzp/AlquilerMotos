// T035 · Diferencia de gasolina (RN-12) y precio real sugerido (S-11).
import { Decimal as DecimalBase } from 'decimal.js';
import { type EntradaDecimal, R, aGalones, aMonto, aTexto, sumar } from './decimal.js';
import { EntradaInvalida } from './errores.js';

/**
 * RN-12: COSTO_REAL_GAS = R(GAL × PR); DIF_GASOLINA = Σ G(m) − COSTO_REAL_GAS. Se usa Σ G(m) para que el
 * redondeo no rompa la identidad de RN-23. Si PR > PF la diferencia es negativa.
 */
export function diferenciaGasolina(e: {
  sumaGasolinaMotos: EntradaDecimal;
  galonesTotales: EntradaDecimal;
  precioRealGalon: EntradaDecimal;
}): { costoReal: string; diferencia: string } {
  const precio = aMonto(e.precioRealGalon, 'precioRealGalon');
  if (precio.lte(0)) {
    throw new EntradaInvalida(
      'precioRealGalon',
      'el precio real del galón debe ser mayor que cero',
    );
  }
  const costoReal = R(aGalones(e.galonesTotales, 'galonesTotales').times(precio));
  const diferencia = aMonto(e.sumaGasolinaMotos, 'sumaGasolinaMotos').minus(costoReal);
  return { costoReal: aTexto(costoReal), diferencia: aTexto(diferencia) };
}

export interface CompraGasolina {
  galones: EntradaDecimal;
  valor: EntradaDecimal;
}

/**
 * S-11: precio real sugerido del galón = Σ valor ÷ Σ galones de las compras del día o, si no hubo, de la
 * última compra. Dos decimales. `null` si no hay compras de referencia.
 */
export function precioRealSugerido(e: {
  comprasDelDia: readonly CompraGasolina[];
  ultimaCompra?: CompraGasolina;
}): string | null {
  const compras =
    e.comprasDelDia.length > 0 ? e.comprasDelDia : e.ultimaCompra ? [e.ultimaCompra] : [];
  if (compras.length === 0) return null;
  const galones = sumar(compras.map((c, i) => aGalones(c.galones, `compras[${i}].galones`)));
  if (galones.isZero()) throw new EntradaInvalida('compras', 'las compras no suman galones');
  const valor = sumar(compras.map((c, i) => aMonto(c.valor, `compras[${i}].valor`)));
  return aTexto(valor.dividedBy(galones).toDecimalPlaces(2, DecimalBase.ROUND_HALF_UP));
}
