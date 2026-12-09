// Reglas de pantalla de los registros de la historia 3 en la oficina (O-06 a O-08). La API vuelve a
// validar todo; esto solo decide qué acciones se muestran.
import type { Rol } from '@malibu/contratos';

/** Mínimo de caracteres del motivo de anulación de un registro (RN-18, AnulacionRegistro). */
export const MOTIVO_ANULACION = 15;

/**
 * RN-18: anula el ADM (N en el módulo) o el JP si el registro es de la jornada de hoy y lo creó otro
 * usuario.
 */
export function puedeAnular(
  usuario: { id: string; rol: Rol },
  tieneN: boolean,
  registro: { registradoPor: string | null; fechaJornada: string },
  hoy: string,
): boolean {
  if (tieneN) return true;
  return (
    usuario.rol === 'jefe_playa' &&
    registro.fechaJornada === hoy &&
    registro.registradoPor !== usuario.id
  );
}

/** «Quien registra no aprueba» (regla 3.4-1): el aprobador es otro usuario. */
export function puedeAprobar(
  usuario: { id: string },
  tieneP: boolean,
  registradoPor: string | null,
): boolean {
  return tieneP && registradoPor !== usuario.id;
}

/** Precio sugerido corregido → el motivo es obligatorio (RF-025). */
export function exigeMotivoPrecio(precio: string | null, sugerido: string | null): boolean {
  if (!precio || !sugerido) return false;
  return Number(precio) !== Number(sugerido);
}

/**
 * RF-029: resuelve quien tiene P en M12 y no la reportó; un ajuste de valor solo lo aprueba el
 * administrador (el JP puede rechazarlo).
 */
export function accionesNovedad(
  usuario: { id: string; rol: Rol },
  tieneP: boolean,
  novedad: { estado: string; reportadoPor: string | null; valorAjuste: string },
): { aprobar: boolean; rechazar: boolean } {
  if (!tieneP || novedad.estado !== 'reportada' || novedad.reportadoPor === usuario.id) {
    return { aprobar: false, rechazar: false };
  }
  const conAjuste = Number(novedad.valorAjuste) !== 0;
  return { aprobar: !conAjuste || usuario.rol === 'administrador', rechazar: true };
}
