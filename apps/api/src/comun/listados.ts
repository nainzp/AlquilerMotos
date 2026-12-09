// Utilidades de los listados: búsqueda segura con ILIKE, paginación y errores de «no encontrado».
import { ErrorNegocio } from './errores.js';

/** Patrón ILIKE «contiene» con %, _ y \ escapados (la búsqueda del usuario no es un patrón). */
export function contiene(busqueda: string): string {
  return `%${busqueda.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

export function desplazamiento(pagina: number, tamano: number): number {
  return (pagina - 1) * tamano;
}

export function noEncontrado(que: string): ErrorNegocio {
  return new ErrorNegocio(404, 'NO_ENCONTRADO', `${que} no existe`);
}

/** Instante de la base como ISO 8601 con zona, o `null`. */
export function iso(valor: Date | string | null | undefined): string | null {
  if (!valor) return null;
  return (valor instanceof Date ? valor : new Date(valor)).toISOString();
}
