/**
 * Entrada imposible para el motor (minutos negativos, llegada no posterior a la salida, porcentajes
 * fuera de 0 a 100, tramos con huecos o solapes...). Las reglas de negocio de la operación las valida
 * la API; el motor solo rechaza lo que no se puede calcular (contrato del motor, §3).
 */
export class EntradaInvalida extends Error {
  readonly campo: string;

  constructor(campo: string, detalle: string) {
    super(`Entrada inválida en «${campo}»: ${detalle}`);
    this.name = 'EntradaInvalida';
    this.campo = campo;
  }
}

/** Exige un entero entre `min` y `max` (incluidos). */
export function entero(
  valor: number,
  campo: string,
  min = 0,
  max = Number.MAX_SAFE_INTEGER,
): number {
  if (!Number.isInteger(valor) || valor < min || valor > max) {
    throw new EntradaInvalida(campo, `se esperaba un entero entre ${min} y ${max}`);
  }
  return valor;
}
