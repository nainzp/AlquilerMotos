// T045 · Matriz de permisos por módulo del SRS v1.3, sección 3.3, como datos (R-09). Es fija por rol:
// cambiarla exige una versión nueva del Sistema (3.4-6). D-10: SEC no anula cobros (M08 sin N).
import { SetMetadata } from '@nestjs/common';
import type { Rol } from '@malibu/contratos';

export type Modulo =
  | 'M01'
  | 'M02'
  | 'M03'
  | 'M04'
  | 'M05'
  | 'M06'
  | 'M07'
  | 'M08'
  | 'M09'
  | 'M10'
  | 'M11'
  | 'M12'
  | 'M13'
  | 'M14'
  | 'M15'
  | 'M16'
  | 'M17'
  | 'M18'
  | 'M19';

/** C crear, L leer, A actualizar, N anular, P aprobar o firmar, E exportar (SRS 3.2). */
export type Accion = 'C' | 'L' | 'A' | 'N' | 'P' | 'E';

/** «todo», o «propio» para «(p)» (3.4-4), o «tarifas» para «L (tarifas)» de M01. */
export type Alcance = 'todo' | 'propio' | 'tarifas';

const ROLES: readonly Rol[] = [
  'administrador',
  'secretaria',
  'jefe_playa',
  'planillero',
  'motorista',
  'vendedor',
  'dueno',
];

/** Columnas: ADM, SEC, JP, PLA, MOT, VEN, DUE. Texto literal de la tabla 3.3 («—» = sin acceso). */
export const MATRIZ_SRS: Record<Modulo, [string, string, string, string, string, string, string]> =
  {
    M01: ['C L A N E', 'L', 'L', 'L (tarifas)', '—', 'L (tarifas)', '—'],
    M02: ['C L A N', '—', '—', '—', '—', '—', '—'],
    M03: ['C L A N E', 'C L A E', 'L', 'L', 'L', 'L', 'L (p)'],
    M04: ['C L A N E', 'C L A E', 'L', '—', '—', '—', 'L (p)'],
    M05: ['C L A N', 'C L A', 'L', '—', '—', '—', '—'],
    M06: ['C L A', 'L', 'C L A', 'L', 'L', 'L', '—'],
    M07: ['C L A N E', 'C L A E', 'C L A', 'C L A', 'L (p)', 'C L (p) A (p)', 'L (p)'],
    M08: ['C L A N E', 'C L A E', 'C L', 'C L', '—', 'C L (p)', '—'],
    M09: ['L A', 'L', 'C L A', 'C L', 'C L (p)', 'L', '—'],
    M10: ['C L A N P E', 'C L E', 'C L P', 'C L', '—', '—', 'L (p)'],
    M11: ['C L A N P E', 'C L A', 'C L', 'C L', '—', '—', 'L (p)'],
    M12: ['C L A N P E', 'C L', 'C L P', 'C L', 'C L (p)', 'C L (p)', 'L (p)'],
    M13: ['C L A N E', 'C L A', 'C L', 'L', '—', '—', '—'],
    M14: ['L P E', 'C L A E', 'L', '—', '—', '—', '—'],
    M15: ['L P', 'C L P', 'L P', '—', '—', '—', '—'],
    M16: ['L A P E', 'L A E', 'L A', 'L (p)', 'L A P (p)', '—', 'L (p) E (p)'],
    M17: ['L E', 'L E', 'L', '—', 'L (p)', 'L (p)', 'L (p) E (p)'],
    M18: ['L E', '—', '—', '—', '—', '—', '—'],
    M19: ['C P', '—', '—', '—', '—', '—', '—'],
  };

/**
 * Interpreta una celda: cada marca «(p)» o «(tarifas)» aplica a las letras escritas desde la marca
 * anterior. «C L (p) A (p)» = C y L propios, A propio; «L A P (p)» = las tres propias.
 */
export function interpretarCelda(celda: string): Map<Accion, Alcance> {
  const permisos = new Map<Accion, Alcance>();
  let pendientes: Accion[] = [];
  for (const parte of celda.split(/\s+/).filter((p) => p && p !== '—')) {
    if (parte === '(p)' || parte === '(tarifas)') {
      const alcance: Alcance = parte === '(p)' ? 'propio' : 'tarifas';
      for (const accion of pendientes) permisos.set(accion, alcance);
      pendientes = [];
    } else {
      const accion = parte as Accion;
      permisos.set(accion, 'todo');
      pendientes.push(accion);
    }
  }
  return permisos;
}

export const PERMISOS: ReadonlyMap<
  Modulo,
  ReadonlyMap<Rol, ReadonlyMap<Accion, Alcance>>
> = new Map(
  (Object.entries(MATRIZ_SRS) as [Modulo, string[]][]).map(([modulo, celdas]) => [
    modulo,
    new Map(ROLES.map((rol, i) => [rol, interpretarCelda(celdas[i]!)])),
  ]),
);

/** Alcance del permiso, o `null` si el rol no lo tiene. */
export function alcanceDe(rol: Rol, modulo: Modulo, accion: Accion): Alcance | null {
  return PERMISOS.get(modulo)?.get(rol)?.get(accion) ?? null;
}

/** Permisos efectivos de un rol, para `GET /auth/yo` y la interfaz: { M03: { L: 'propio' }, ... }. */
export function permisosDeRol(rol: Rol): Partial<Record<Modulo, Partial<Record<Accion, Alcance>>>> {
  const resultado: Partial<Record<Modulo, Partial<Record<Accion, Alcance>>>> = {};
  for (const [modulo, porRol] of PERMISOS) {
    const permisos = porRol.get(rol);
    if (permisos && permisos.size > 0) resultado[modulo] = Object.fromEntries(permisos);
  }
  return resultado;
}

// Decoradores de los endpoints ----------------------------------------------------------------

export const METADATO_PERMISO = 'permiso';
export const METADATO_PUBLICO = 'publico';
export const METADATO_SOLO_SESION = 'soloSesion';
export const METADATO_CLAVE_TEMPORAL = 'permitirConClaveTemporal';

/** El endpoint exige `accion` sobre `modulo` según la matriz. */
export const Permiso = (modulo: Modulo, accion: Accion) =>
  SetMetadata(METADATO_PERMISO, { modulo, accion });
/** El endpoint no exige sesión (ingreso, renovación, salud). */
export const Publico = () => SetMetadata(METADATO_PUBLICO, true);
/** El endpoint exige sesión, pero no un módulo de la matriz (perfil propio, cerrar sesión, archivos). */
export const SoloSesion = () => SetMetadata(METADATO_SOLO_SESION, true);
/** Permite usar el endpoint aunque el usuario tenga `debe_cambiar_clave = true`. */
export const PermitirConClaveTemporal = () => SetMetadata(METADATO_CLAVE_TEMPORAL, true);
