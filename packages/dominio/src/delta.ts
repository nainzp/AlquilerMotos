// T040 · Reliquidación (RN-19): delta = valor(N+1) − valor(N) por tipo y beneficiario.
import { Decimal, aTexto } from './decimal.js';
import type { LineaBeneficiario } from './liquidacion-jornada.js';

function clave(l: LineaBeneficiario): string {
  const modoDron =
    l.tipo === 'operador_dron' ? (l.estadoTransferencia === 'no_aplica' ? 'operador' : 'caja') : '';
  return JSON.stringify([
    l.tipo,
    l.duenoId ?? null,
    l.empleadoId ?? null,
    l.motoId ?? null,
    l.operadorNombre ?? null,
    modoDron,
  ]);
}

/**
 * Devuelve las líneas de la versión nueva con su `deltaVersionAnterior` y, al final, las líneas que
 * desaparecen, en $0 y con el delta negativo. Σ deltas = Σ nueva − Σ anterior.
 */
export function deltaBeneficiarios(
  anterior: readonly LineaBeneficiario[],
  nueva: readonly LineaBeneficiario[],
): LineaBeneficiario[] {
  const previas = new Map(anterior.map((l) => [clave(l), l]));
  const resultado = nueva.map((l) => {
    const previa = previas.get(clave(l));
    previas.delete(clave(l));
    const antes = new Decimal(previa?.valor ?? '0');
    return { ...l, deltaVersionAnterior: aTexto(new Decimal(l.valor).minus(antes)) };
  });
  for (const l of previas.values()) {
    resultado.push({
      ...l,
      valor: '0.00',
      estadoTransferencia: 'no_aplica',
      motivoRetencion: undefined,
      deltaVersionAnterior: aTexto(new Decimal(l.valor).negated()),
    });
  }
  return resultado;
}
