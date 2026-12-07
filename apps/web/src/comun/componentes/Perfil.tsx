// Avatar con iniciales en degradado, nombre y rol (SRS 7.2).
import type { Rol } from '@malibu/contratos';

export const NOMBRE_ROL: Record<Rol, string> = {
  administrador: 'Administrador',
  secretaria: 'Secretaria',
  jefe_playa: 'Jefe de playa',
  planillero: 'Planillero(a)',
  motorista: 'Motorista',
  vendedor: 'Vendedor',
  dueno: 'Dueño',
};

export function iniciales(nombre: string): string {
  const partes = nombre.trim().split(/\s+/).filter(Boolean);
  return (
    (partes[0]?.[0] ?? '') + (partes.length > 1 ? (partes[partes.length - 1]?.[0] ?? '') : '')
  ).toUpperCase();
}

export function Avatar({ nombre }: { nombre: string }) {
  return (
    <span
      aria-hidden
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primario to-cian text-sm font-semibold text-white"
    >
      {iniciales(nombre)}
    </span>
  );
}
