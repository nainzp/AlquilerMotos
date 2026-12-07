// T035 · Dron (RN-10): EMPRESA_DRON = R(D × pD / 100); OPERADOR_DRON = D − EMPRESA_DRON.
import { type EntradaDecimal, aMonto, aPct, aTexto, porcentaje } from './decimal.js';
import { EntradaInvalida } from './errores.js';

export function liquidarDron(e: { valorProducido: EntradaDecimal; pctEmpresa: EntradaDecimal }): {
  empresa: string;
  operador: string;
} {
  const producido = aMonto(e.valorProducido, 'valorProducido');
  if (producido.lte(0)) {
    throw new EntradaInvalida('valorProducido', 'el valor producido debe ser mayor que cero');
  }
  const empresa = porcentaje(producido, aPct(e.pctEmpresa, 'pctEmpresa'));
  return { empresa: aTexto(empresa), operador: aTexto(producido.minus(empresa)) };
}
