// Qué puede hacer cada persona con una novedad sin resolver o un saldo a favor del cliente (RF-029, RF-074), en la
// oficina y en la playa. La API vuelve a validar todo; esto solo decide qué se muestra.
import type { NovedadRespuesta, Rol, ServicioRespuesta } from '@malibu/contratos';

/** Dinero que hay que devolverle al cliente, o `null` si no pagó de más. */
export function porDevolver(s: Pick<ServicioRespuesta, 'estado' | 'saldo'>): string | null {
  if (s.estado === 'anulado' || s.estado === 'liquidado' || Number(s.saldo) >= 0) return null;
  return s.saldo.replace('-', '');
}

/**
 * RF-029: resuelve quien tiene P en M12 y no la reportó; un ajuste de valor o un descuadre solo los aprueba el
 * administrador. El administrador sí resuelve las devoluciones que él mismo originó.
 */
export function accionesNovedad(
  usuario: { id: string; rol: Rol },
  tieneP: boolean,
  novedad: { estado: string; reportadoPor: string | null; valorAjuste: string; tipo?: string },
): { aprobar: boolean; rechazar: boolean } {
  const conAjuste = Number(novedad.valorAjuste) !== 0;
  const esAdministrador = usuario.rol === 'administrador';
  const devolucionPropia = novedad.tipo === 'devolucion' && !conAjuste && esAdministrador;
  if (
    !tieneP ||
    novedad.estado !== 'reportada' ||
    (novedad.reportadoPor === usuario.id && !devolucionPropia) ||
    (novedad.tipo === 'descuadre' && !esAdministrador)
  ) {
    return { aprobar: false, rechazar: false };
  }
  return { aprobar: !conAjuste || esAdministrador, rechazar: true };
}

/** «La reportó Ana. Debe aprobarla el jefe de playa o un administrador». */
export function quienAprueba(
  yo: { id: string; rol: Rol },
  n: Pick<NovedadRespuesta, 'reportado_por' | 'tipo' | 'valor_ajuste'>,
): string {
  const mia = n.reportado_por.id === yo.id;
  const soloAdministrador = n.tipo.codigo === 'descuadre' || Number(n.valor_ajuste) !== 0;
  const administrador =
    mia && yo.rol === 'administrador' ? 'otro administrador' : 'un administrador';
  const jefe = mia && yo.rol === 'jefe_playa' ? 'otro jefe de playa' : 'el jefe de playa';
  return `La reportó ${mia ? 'usted' : (n.reportado_por.nombre ?? 'otra persona')}. Debe aprobarla ${
    soloAdministrador
      ? administrador
      : `${jefe} ${administrador.startsWith('o') ? 'u' : 'o'} ${administrador}`
  }.`;
}

/** Vuelve al cierre de esa fecha si se llegó desde su lista de pendientes. */
export function regresoAlCierre(busqueda: string): { ruta: string; fecha: string } | null {
  const p = new URLSearchParams(busqueda);
  const fecha = p.get('fecha');
  return p.get('volver') === 'cierre' && fecha && /^\d{4}-\d{2}-\d{2}$/.test(fecha)
    ? { ruta: `/admin/cierre?fecha=${fecha}`, fecha }
    : null;
}

/** Enlace de un pendiente del cierre, con el camino de vuelta. */
export const conRegreso = (enlace: string) =>
  `${enlace}${enlace.includes('?') ? '&' : '?'}volver=cierre`;
