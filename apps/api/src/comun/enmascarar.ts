// T045 · Números de cuenta enmascarados salvo para ADM y SEC (principio VI, RF-001).
import type { Rol } from '@malibu/contratos';

const VEN_COMPLETO: ReadonlySet<Rol> = new Set(['administrador', 'secretaria']);

/** `••••1234` (los últimos 4 dígitos) para todos menos ADM y SEC. */
export function enmascararCuenta<T extends string | null | undefined>(
  numero: T,
  rol: Rol,
): T | string {
  if (!numero || VEN_COMPLETO.has(rol)) return numero;
  if (numero.length <= 4) return '••••';
  return `••••${numero.slice(-4)}`;
}
