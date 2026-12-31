// T036 · Pago de la planillera (RF-034, RN-07): por el total de minutos de la jornada, repartido entre las motos
// según los minutos de cada una (respuesta del cliente, 30-dic-2026), o por moto en las jornadas anteriores.
import { type EntradaDecimal, Decimal, R, aMonto, aTexto, sumar } from './decimal.js';
import { EntradaInvalida, entero } from './errores.js';

/** Qué se hace con la hora incompleta después del último tramo. */
export type RedondeoHora = 'arriba' | 'abajo' | 'proporcional' | 'media_hora';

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
 * `valorHoraAdicional` por cada hora siguiente. La hora incompleta se paga por medias horas hacia arriba
 * (`media_hora`), por la fracción (`proporcional`), completa o nada, según `planillera.redondeo_hora`. Se aplica a los minutos facturados de todas las motos del
 * día o a los de cada moto, según `planillera.base`.
 */
export function pagoPlanillera(e: {
  minutosFacturados: number;
  tramos: readonly TramoPlanillera[];
  params: { valorHoraAdicional: EntradaDecimal; redondeoHora: RedondeoHora };
}): string {
  const minutos = entero(e.minutosFacturados, 'minutosFacturados');
  const tramos = validarTramos(e.tramos);
  if (minutos === 0) return aTexto(aMonto('0'));

  const tramo = tramos.find((t) => minutos >= t.desde && minutos <= t.hasta);
  if (tramo) return aTexto(aMonto(tramo.valor, 'tramos.valor'));

  const ultimo = tramos[tramos.length - 1]!;
  const siguientes = minutos - ultimo.hasta;
  const valorHora = aMonto(e.params.valorHoraAdicional, 'valorHoraAdicional');
  const adicional =
    e.params.redondeoHora === 'proporcional' || e.params.redondeoHora === 'media_hora'
      ? R(
          valorHora
            .times(
              e.params.redondeoHora === 'media_hora' ? Math.ceil(siguientes / 30) * 30 : siguientes,
            )
            .dividedBy(60),
        )
      : valorHora.times(
          e.params.redondeoHora === 'arriba'
            ? Math.ceil(siguientes / 60)
            : Math.floor(siguientes / 60),
        );
  return aTexto(aMonto(ultimo.valor, 'tramos.valor').plus(adicional));
}

/**
 * Reparte el pago del día entre las motos, en el orden recibido, según los minutos facturados de cada una:
 * R(pago × minutos / total). La diferencia de redondeo va a la de más minutos (en empate, a la primera), así
 * que las partes siempre suman el pago. Una moto sin minutos no asume nada.
 */
export function repartirPlanillera(e: {
  pago: EntradaDecimal;
  minutos: readonly number[];
}): string[] {
  const pago = aMonto(e.pago, 'pago');
  const minutos = e.minutos.map((m, i) => entero(m, `minutos[${i}]`));
  const total = minutos.reduce((t, m) => t + m, 0);
  if (total === 0) return minutos.map(() => aTexto(new Decimal(0)));
  const partes = minutos.map((m) => R(pago.times(m).dividedBy(total)));
  const mayor = minutos.indexOf(Math.max(...minutos));
  partes[mayor] = partes[mayor]!.plus(pago.minus(sumar(partes)));
  return partes.map((p) => aTexto(p));
}
