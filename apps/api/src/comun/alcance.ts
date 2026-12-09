// T045 · Alcance «(p)»: filtros obligatorios por usuario, empleado o dueño en la API, nunca solo en la
// interfaz (SRS 3.4-4, R-09).
import { ErrorAcceso } from './errores.js';
import { type Accion, type Alcance, type Modulo, alcanceDe } from './permisos.js';
import type { UsuarioSesion } from './sesion.js';

/** Vínculos de un registro con personas: quién lo creó, a qué empleado se asigna, de qué dueño es. */
export interface PropiedadRegistro {
  usuarioId?: string | null;
  empleadoIds?: readonly (string | null | undefined)[];
  duenoId?: string | null;
}

/** ¿El registro es «propio» del usuario? Dueño: sus motos; empleado: asignado a él; otros: lo creó. */
export function esPropio(usuario: UsuarioSesion, registro: PropiedadRegistro): boolean {
  if (usuario.rol === 'dueno') return !!usuario.duenoId && registro.duenoId === usuario.duenoId;
  if (registro.usuarioId && registro.usuarioId === usuario.id) return true;
  return !!usuario.empleadoId && (registro.empleadoIds ?? []).includes(usuario.empleadoId);
}

/** Lanza 403 `FUERA_DE_ALCANCE` si el alcance es «propio» y el registro no lo es. */
export function exigirAlcance(
  usuario: UsuarioSesion,
  alcance: Alcance | undefined,
  registro: PropiedadRegistro,
): void {
  if (alcance === 'propio' && !esPropio(usuario, registro)) {
    throw new ErrorAcceso('FUERA_DE_ALCANCE', 'El registro no está dentro de su alcance');
  }
}

/**
 * Filtro para listados con alcance «propio»: qué columna comparar y con qué valor. `null` = sin filtro.
 * Si el usuario no tiene el vínculo que su rol necesita, el filtro no deja pasar nada.
 */
export function filtroPropio(
  usuario: UsuarioSesion,
  alcance: Alcance | undefined,
): { columna: 'dueno_id' | 'empleado_id' | 'usuario_id'; valor: string } | null {
  if (alcance !== 'propio') return null;
  if (usuario.rol === 'dueno')
    return { columna: 'dueno_id', valor: usuario.duenoId ?? SIN_VINCULO };
  if (usuario.empleadoId) return { columna: 'empleado_id', valor: usuario.empleadoId };
  return { columna: 'usuario_id', valor: usuario.id };
}

/** UUID que no corresponde a ningún registro: un filtro con él no devuelve filas. */
export const SIN_VINCULO = '00000000-0000-0000-0000-000000000000';

/** Revisa un permiso dentro del endpoint (por ejemplo, exportar con `?formato=xlsx`). 403 registrado. */
export function exigirPermiso(usuario: UsuarioSesion, modulo: Modulo, accion: Accion): Alcance {
  const alcance = alcanceDe(usuario.rol, modulo, accion);
  if (!alcance) throw new ErrorAcceso('SIN_PERMISO', 'No tiene permiso para esta acción');
  return alcance;
}
