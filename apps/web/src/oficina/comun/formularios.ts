// Lógica pura de los formularios y listados de la oficina (probada en apps/web/test/oficina.test.ts).
import { ErrorApi } from '../../comun/api/cliente.js';

export type ErroresCampo = Record<string, string>;

/** Errores de la API por campo (400 DATOS_INVALIDOS); el resto va como error general. */
export function erroresDe(error: unknown): { campos: ErroresCampo; general: string | null } {
  if (!(error instanceof ErrorApi)) {
    return {
      campos: {},
      general: `Error inesperado de la aplicación${error instanceof Error && error.message ? `: ${error.message}` : ''}`,
    };
  }
  const campos: ErroresCampo = {};
  for (const d of error.detalles) if (d.campo && !campos[d.campo]) campos[d.campo] = d.mensaje;
  const general =
    Object.keys(campos).length > 0 && error.codigo === 'DATOS_INVALIDOS' ? null : error.message;
  return { campos, general };
}

/** Texto vacío → `null` (los campos opcionales se borran así); recorta espacios. */
export function sinVacios<T extends Record<string, unknown>>(valores: T): T {
  return Object.fromEntries(
    Object.entries(valores).map(([k, v]) => {
      if (typeof v !== 'string') return [k, v];
      const recortado = v.trim();
      return [k, recortado === '' ? null : recortado];
    }),
  ) as T;
}

/** Solo los campos que cambiaron respecto del original (PATCH). */
export function cambiados<T extends Record<string, unknown>>(
  original: Partial<T>,
  nuevo: T,
): Partial<T> {
  return Object.fromEntries(
    Object.entries(nuevo).filter(([k, v]) => (original[k] ?? null) !== (v ?? null)),
  ) as Partial<T>;
}

/** Query string con los filtros que tienen valor. */
export function consulta(parametros: Record<string, string | number | null | undefined>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(parametros)) {
    if (v !== null && v !== undefined && v !== '') p.set(k, String(v));
  }
  const texto = p.toString();
  return texto ? `?${texto}` : '';
}

export type FiltroEstado = 'activos' | 'inactivos' | 'todos';
export const ETIQUETA_ESTADO: Record<FiltroEstado, string> = {
  activos: 'Activos',
  inactivos: 'Inactivos',
  todos: 'Todos',
};

/** Fecha local de mañana, «aaaa-mm-dd» (mínimo habitual de una vigencia nueva, RN-21). */
export function manana(hoy: Date = new Date()): string {
  const d = new Date(hoy);
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Diferencia entre dos imágenes de un registro auditado: claves con su valor antes y después. */
export function diferencias(
  antes: Record<string, unknown> | null,
  despues: Record<string, unknown> | null,
): { campo: string; antes: unknown; despues: unknown; cambio: boolean }[] {
  const claves = [...new Set([...Object.keys(antes ?? {}), ...Object.keys(despues ?? {})])].sort();
  return claves
    .filter((c) => !['actualizado_en', 'creado_en'].includes(c))
    .map((campo) => {
      const a = antes?.[campo] ?? null;
      const d = despues?.[campo] ?? null;
      return { campo, antes: a, despues: d, cambio: JSON.stringify(a) !== JSON.stringify(d) };
    });
}

/** Esquema de una lista a partir del de su elemento (la web valida sin depender de zod). */
export function lista<T>(esquema: { parse: (valor: unknown) => T }): {
  parse: (valor: unknown) => T[];
} {
  return {
    parse: (valor) => {
      if (!Array.isArray(valor)) throw new Error('Se esperaba una lista');
      return valor.map((v) => esquema.parse(v));
    },
  };
}
