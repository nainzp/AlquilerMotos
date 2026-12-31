// Lógica pura de O-11 Liquidaciones y M-11 Mi día (probada en apps/web/test/liquidacion.test.ts):
// marca de la versión, totales de la planilla, acciones sobre las líneas y validación del ahorro.
import type {
  LineaBeneficiario,
  LiquidacionJornada,
  LiquidacionMoto,
  Rol,
  TipoBeneficiario,
} from '@malibu/contratos';
import { Decimal } from '@malibu/dominio';

/** «Preliminar», «Definitiva v2» o «Definitiva v1 (sin efecto)» si se reabrió. */
export function marcaVersion(l: Pick<LiquidacionJornada, 'tipo' | 'version' | 'vigente'>): string {
  if (l.tipo === 'preliminar') return 'Preliminar';
  return `Definitiva v${l.version}${l.vigente ? '' : ' (sin efecto)'}`;
}

/** Solo los dígitos de un valor en pesos: «$15.000» → «15000». */
export const soloPesos = (texto: string): string => texto.replace(/\D/g, '').slice(0, 9);

/** Lo que falta (positivo) o sobra (negativo) para que las partes sumen el total del día. */
export const cuadreReparto = (total: string, partes: readonly string[]): number =>
  Number(total) - partes.reduce((t, p) => t + Number(soloPesos(p)), 0);

/** Columnas numéricas de la liquidación por moto que se suman en el pie de la tabla. */
export const COLUMNAS_SUMABLES = [
  'valor_venta',
  'ingreso_empresa',
  'neto',
  'galones',
  'gasolina',
  'otros_playa',
  'planillera',
  'almuerzo',
  'base_calculo',
  'motorista',
  'mantenimiento',
  'motorista_neto',
  'ingreso_dueno',
] as const;
export type ColumnaSumable = (typeof COLUMNAS_SUMABLES)[number];

/** Totales de la planilla: cada columna monetaria y los minutos. */
export function totalesPorMoto(
  filas: readonly LiquidacionMoto[],
): Record<ColumnaSumable, string> & { minutos: number; servicios: number } {
  const totales = Object.fromEntries(
    COLUMNAS_SUMABLES.map((c) => [
      c,
      filas.reduce((t, f) => t.plus(f[c]), new Decimal(0)).toFixed(2),
    ]),
  ) as Record<ColumnaSumable, string>;
  return {
    ...totales,
    minutos: filas.reduce((t, f) => t + f.minutos_facturados, 0),
    servicios: filas.reduce((t, f) => t + f.servicios, 0),
  };
}

export const NOMBRE_TIPO: Record<TipoBeneficiario, string> = {
  empresa: 'Empresa',
  diferencia_gasolina: 'Diferencia de gasolina',
  costos_operacion: 'Costos de operación',
  dueno: 'Dueño',
  motorista: 'Motorista',
  planillero: 'Planillera',
  operador_dron: 'Operador del dron',
  fondo_mantenimiento: 'Fondo de mantenimiento',
  ahorro_motorista: 'Ahorro retenido',
};

/** Roles que registran transferencias y retenciones (RF-037). */
const REGISTRAN: readonly Rol[] = ['administrador', 'secretaria'];

/** Acciones posibles sobre una línea: solo definitivas vigentes, por ADM y SEC. */
export function accionesLinea(
  linea: Pick<LineaBeneficiario, 'id' | 'estado_transferencia' | 'valor'>,
  rol: Rol | undefined,
  vigente: boolean,
): { transferir: boolean; retener: boolean } {
  const base =
    !!rol &&
    REGISTRAN.includes(rol) &&
    vigente &&
    linea.id !== null &&
    (linea.estado_transferencia === 'pendiente' || linea.estado_transferencia === 'retenido');
  return {
    transferir: base && new Decimal(linea.valor).greaterThan(0),
    retener: base && linea.estado_transferencia === 'pendiente',
  };
}

/**
 * Valida el ahorro digitado: pesos enteros ≥ 0 y, con retención, no mayor que el pago neto (RF-064).
 * Devuelve el valor para la API o el mensaje del problema.
 */
export function validarAhorro(
  texto: string,
  neto: string,
  retiene: boolean,
): { valor: string } | { error: string } {
  const limpio = texto.replace(/[$.\s]/g, '');
  if (limpio === '') return { error: 'Digite el ahorro (0 si no ahorra hoy)' };
  if (!/^\d{1,9}$/.test(limpio)) return { error: 'El ahorro va en pesos enteros, sin decimales' };
  if (retiene && new Decimal(limpio).greaterThan(neto)) {
    return { error: 'El ahorro no puede superar el pago neto de hoy' };
  }
  return { valor: String(Number(limpio)) };
}
