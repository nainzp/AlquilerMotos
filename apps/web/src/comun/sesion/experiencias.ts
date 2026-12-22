// Experiencias de la PWA y a cuáles entra cada rol (R-01). Es navegación: la API aplica la matriz 3.3
// en cada endpoint, así que esto no da ni quita permisos.
import type { Rol } from '@malibu/contratos';

export type Experiencia = 'playa' | 'admin' | 'dueno';

const POR_ROL: Record<Rol, readonly Experiencia[]> = {
  administrador: ['admin', 'playa'],
  secretaria: ['admin'],
  // El jefe de playa opera en la playa y firma el cierre del día (O-10) en la oficina.
  jefe_playa: ['playa', 'admin'],
  planillero: ['playa'],
  motorista: ['playa'],
  vendedor: ['playa'],
  dueno: ['dueno'],
};

/** Experiencia de inicio del rol (la primera de su lista). */
export function experienciaDeRol(rol: Rol): Experiencia {
  return POR_ROL[rol][0]!;
}

export function puedeEntrar(rol: Rol, experiencia: Experiencia): boolean {
  return POR_ROL[rol].includes(experiencia);
}

export const RUTA_DE: Record<Experiencia, string> = {
  playa: '/playa',
  admin: '/admin',
  dueno: '/dueno',
};

/**
 * Adónde ir después de ingresar: la ruta pedida (`desde`) si el rol entra a esa experiencia; si no, la
 * de inicio del rol.
 */
export function destinoTrasIngreso(rol: Rol, desde: string | null | undefined): string {
  const experiencia = desde?.match(/^\/(playa|admin|dueno)(?:[/?#]|$)/)?.[1] as
    Experiencia | undefined;
  return desde && experiencia && puedeEntrar(rol, experiencia)
    ? desde
    : RUTA_DE[experienciaDeRol(rol)];
}
