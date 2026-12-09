// T117 · Lógica pura del formulario del dron (O-08; probada en apps/web/test/registros.test.ts). Con
// `dron.recaudo_en_caja` los pagos suman lo producido; sin él, solo lo de la empresa (RN-10, RF-030).
import type { MedioPagoBreve } from '@malibu/contratos';
import { Decimal, liquidarDron } from '@malibu/dominio';
import { pesosDigitados } from '../../playa/registros.js';

export interface LineaDron {
  clave: string;
  medioId: number | null;
  valor: string;
  referencia: string;
}

export interface FormularioDron {
  operador: string;
  descripcion: string;
  producido: string;
  lineas: LineaDron[];
}

/** Reparto del valor producido; `null` mientras no haya un valor mayor que 0. */
export function repartoDron(producido: string, pct: string) {
  const valor = pesosDigitados(producido);
  return valor
    ? { producido: valor, ...liquidarDron({ valorProducido: valor, pctEmpresa: pct }) }
    : null;
}

/** Lo que deben sumar los pagos: lo producido si el recaudo entra a la caja; si no, lo de la empresa. */
export function totalAPagar(producido: string, pct: string, recaudoEnCaja: boolean): string | null {
  const r = repartoDron(producido, pct);
  if (!r) return null;
  return recaudoEnCaja ? r.producido : r.empresa;
}

export function sumaLineas(lineas: LineaDron[]): string {
  return lineas.reduce((s, l) => s.plus(pesosDigitados(l.valor) ?? 0), new Decimal(0)).toFixed(2);
}

export function problemaDron(
  f: FormularioDron,
  pct: string,
  recaudoEnCaja: boolean,
  medios: MedioPagoBreve[],
): string | null {
  if (f.operador.trim().length < 3) return 'Indique el operador';
  const total = totalAPagar(f.producido, pct, recaudoEnCaja);
  if (!total) return 'El valor producido debe ser mayor que 0';
  for (const l of f.lineas) {
    const medio = medios.find((m) => m.id === l.medioId);
    if (!medio) return 'Seleccione el medio de cada pago';
    if (!pesosDigitados(l.valor)) return 'Cada pago debe ser mayor que 0';
    if (medio.requiere_referencia && l.referencia.trim().length < 4) {
      return `${medio.nombre} exige referencia (4 a 60 caracteres)`;
    }
  }
  if (!new Decimal(sumaLineas(f.lineas)).equals(total)) {
    return recaudoEnCaja
      ? 'Los pagos deben sumar lo producido'
      : 'Los pagos deben sumar lo que corresponde a la empresa';
  }
  return null;
}

export function cuerpoDron(id: string, f: FormularioDron) {
  return {
    id,
    operador_nombre: f.operador.trim(),
    descripcion: f.descripcion.trim() || null,
    valor_producido: pesosDigitados(f.producido)!,
    pagos: f.lineas.map((l) => ({
      id: l.clave,
      medio_pago_id: l.medioId!,
      valor: pesosDigitados(l.valor)!,
      referencia: l.referencia.trim() || null,
    })),
  };
}
