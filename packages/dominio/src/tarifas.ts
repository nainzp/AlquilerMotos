// T034 · Tarifas y valor del servicio (RN-01 a RN-04).
import { type EntradaDecimal, aMonto, aPct, aTexto, porcentaje, sumar } from './decimal.js';
import { EntradaInvalida, entero } from './errores.js';

export interface PlanTarifa {
  minutos: number;
  valor: EntradaDecimal;
}

export interface ResultadoContratado {
  minutosContratados: number;
  valorPlan: string;
  valorAdicional: string;
  valorContratado: string;
  /** El bloque de 15 dejó entre 51 y 59 minutos: el de 60 cuesta menos (RF-010). */
  sugerirBloque60: boolean;
}

/**
 * RN-01: valor contratado al vender. Fuera de los bloques, cada minuto vale VM. Con
 * `tarifa.repite_bloque_60` (P-I), sobre un bloque de 60 cada 60 minutos adicionales completos se cobran
 * al valor del bloque.
 */
export function valorContratado(e: {
  plan: PlanTarifa;
  minutosAdicionales: number;
  params: { valorMinuto: EntradaDecimal; repiteBloque60: boolean };
}): ResultadoContratado {
  const minutosPlan = entero(e.plan.minutos, 'plan.minutos', 1, 480);
  const adicionales = entero(e.minutosAdicionales, 'minutosAdicionales', 0, 480);
  const valorMinuto = aMonto(e.params.valorMinuto, 'valorMinuto');
  const valorPlan = aMonto(e.plan.valor, 'plan.valor');

  const valorAdicional =
    e.params.repiteBloque60 && minutosPlan === 60
      ? valorPlan.times(Math.floor(adicionales / 60)).plus(valorMinuto.times(adicionales % 60))
      : valorMinuto.times(adicionales);

  const minutosContratados = minutosPlan + adicionales;
  return {
    minutosContratados,
    valorPlan: aTexto(valorPlan),
    valorAdicional: aTexto(valorAdicional),
    valorContratado: aTexto(valorPlan.plus(valorAdicional)),
    sugerirBloque60: minutosPlan === 15 && minutosContratados >= 51 && minutosContratados <= 59,
  };
}

/** Instante ISO 8601 → milisegundos desde la época. */
function instante(valor: string, campo: string): number {
  const ms = Date.parse(valor);
  if (Number.isNaN(ms)) throw new EntradaInvalida(campo, `«${valor}» no es un instante ISO 8601`);
  return ms;
}

export interface ResultadoExceso {
  minutosReales: number;
  minutosExceso: number;
  valorExceso: string;
}

/**
 * RN-02: exceso al llegar. Las horas llegan ya corregidas por el desfase del dispositivo.
 * minutos_reales = ⌈segundos / 60⌉; minutos_exceso = max(0, reales − contratados − tolerancia).
 */
export function calcularExceso(e: {
  salidaEn: string;
  llegadaEn: string;
  minutosContratados: number;
  params: { valorMinuto: EntradaDecimal; toleranciaMinutos: number; redondeo: 'arriba' };
}): ResultadoExceso {
  const salida = instante(e.salidaEn, 'salidaEn');
  const llegada = instante(e.llegadaEn, 'llegadaEn');
  if (llegada <= salida)
    throw new EntradaInvalida('llegadaEn', 'la llegada debe ser posterior a la salida');
  const contratados = entero(e.minutosContratados, 'minutosContratados');
  const tolerancia = entero(e.params.toleranciaMinutos, 'toleranciaMinutos');
  const valorMinuto = aMonto(e.params.valorMinuto, 'valorMinuto');

  // Cociente de enteros: el redondeo hacia arriba es exacto (milisegundos < 2^53).
  const minutosReales = Math.ceil((llegada - salida) / 60_000);
  const minutosExceso = Math.max(0, minutosReales - contratados - tolerancia);
  return { minutosReales, minutosExceso, valorExceso: aTexto(valorMinuto.times(minutosExceso)) };
}

/** RN-03 y RN-04: VT = plan + adicional + exceso + ajuste; nunca negativo. */
export function valorTotal(e: {
  valorPlan: EntradaDecimal;
  valorAdicional: EntradaDecimal;
  valorExceso: EntradaDecimal;
  valorAjuste: EntradaDecimal;
}): string {
  const total = sumar([
    aMonto(e.valorPlan, 'valorPlan'),
    aMonto(e.valorAdicional, 'valorAdicional'),
    aMonto(e.valorExceso, 'valorExceso'),
    aMonto(e.valorAjuste, 'valorAjuste'),
  ]);
  if (total.isNegative())
    throw new EntradaInvalida('valorAjuste', 'el valor total no puede ser negativo');
  return aTexto(total);
}

/** RN-03: saldo = VT − Σ pagos no anulados. Negativo indica un pago que lo excedería (lo rechaza la API). */
export function saldo(e: { valorTotal: EntradaDecimal; pagos: readonly EntradaDecimal[] }): string {
  const pagado = sumar(e.pagos.map((p, i) => aMonto(p, `pagos[${i}]`)));
  return aTexto(aMonto(e.valorTotal, 'valorTotal').minus(pagado));
}

/**
 * Recargo por pagar con un medio (8 % en el datáfono): se calcula sobre lo que abona al saldo, se redondea al
 * peso y se cobra aparte. No es venta, así que no entra en la liquidación.
 */
export function recargoDe(e: { valor: EntradaDecimal; pct: EntradaDecimal }): {
  recargo: string;
  total: string;
} {
  const valor = aMonto(e.valor, 'valor');
  if (valor.isNegative()) throw new EntradaInvalida('valor', 'el valor no puede ser negativo');
  const recargo = porcentaje(valor, aPct(e.pct, 'pct'));
  return { recargo: aTexto(recargo), total: aTexto(valor.plus(recargo)) };
}

/**
 * Tiempo de cada moto en un servicio (RF-072). Si la moto se cambió en el agua, cada una responde por su tramo:
 * los anteriores se cuentan por minutos completos y la última se queda con el resto, así que las partes suman
 * ⌈fin − salida⌉, los minutos reales del servicio. Una moto que sale, se cambia y vuelve suma sus dos tramos.
 */
export function minutosPorMoto(e: {
  salidaEn: string;
  /** La llegada, o la hora actual si sigue en el agua. */
  finEn: string;
  /** Moto que tiene al final. */
  motoId: string;
  /** En orden: la moto que se dejó y cuándo. */
  cambios: readonly { anteriorId: string; en: string }[];
}): { motoId: string; minutos: number }[] {
  const salida = instante(e.salidaEn, 'salidaEn');
  const total = Math.max(0, Math.ceil((instante(e.finEn, 'finEn') - salida) / 60_000));
  const partes = new Map<string, number>();
  const cargar = (id: string, minutos: number) => partes.set(id, (partes.get(id) ?? 0) + minutos);
  let contados = 0;
  e.cambios.forEach((c, i) => {
    const hasta = Math.floor((instante(c.en, `cambios[${i}].en`) - salida) / 60_000);
    const acumulado = Math.min(total, Math.max(contados, hasta));
    cargar(c.anteriorId, acumulado - contados);
    contados = acumulado;
  });
  cargar(e.motoId, total - contados);
  return [...partes].map(([motoId, minutos]) => ({ motoId, minutos }));
}
