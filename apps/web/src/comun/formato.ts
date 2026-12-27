// T056 · Formato de cifras y fechas para la interfaz (es-CO, America/Bogota). Los montos llegan como
// texto decimal (R-05) y se muestran sin decimales: $1.250.000.
import { Decimal } from '@malibu/dominio';

export const ZONA_NEGOCIO = 'America/Bogota';

/** `$1.250.000`: sin decimales (redondeo a la unidad, mitad hacia arriba), punto de miles, sin espacio. */
export function formatearMonto(valor: string | number | Decimal): string {
  const entero = new Decimal(valor).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  const signo = entero.isNegative() && !entero.isZero() ? '-' : '';
  const cifras = entero
    .abs()
    .toFixed(0)
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${signo}$${cifras}`;
}

function partes(fecha: Date, opciones: Intl.DateTimeFormatOptions): Record<string, string> {
  const fmt = new Intl.DateTimeFormat('es-CO', { timeZone: ZONA_NEGOCIO, ...opciones });
  return Object.fromEntries(fmt.formatToParts(fecha).map((p) => [p.type, p.value]));
}

const FECHA_LOCAL = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * `dd/mm/aaaa`. Una fecha local `aaaa-mm-dd` (la de la jornada) se muestra tal cual; un instante se
 * convierte a la zona del negocio.
 */
export function formatearFecha(valor: Date | string): string {
  if (typeof valor === 'string') {
    const local = FECHA_LOCAL.exec(valor);
    if (local) return `${local[3]}/${local[2]}/${local[1]}`;
  }
  const p = partes(new Date(valor), { day: '2-digit', month: '2-digit', year: 'numeric' });
  return `${p.day}/${p.month}/${p.year}`;
}

/** Lectura del horómetro en horas, con coma decimal: «811,9». */
export function formatearHorometro(lectura: string): string {
  return String(Number(lectura)).replace('.', ',');
}

/** `HH:mm` en 24 horas, en la zona del negocio. */
export function formatearHora(valor: Date | string): string {
  const p = partes(new Date(valor), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return `${p.hour}:${p.minute}`;
}

const dos = (n: number) => String(n).padStart(2, '0');

/** Cronómetro: `mm:ss` hasta 59:59 y `h:mm:ss` desde una hora. Los negativos llevan `-`. */
export function formatearCronometro(segundosTotales: number): string {
  const signo = segundosTotales < 0 ? '-' : '';
  const s = Math.floor(Math.abs(segundosTotales));
  const horas = Math.floor(s / 3600);
  const minutos = Math.floor((s % 3600) / 60);
  const segundos = s % 60;
  return horas > 0
    ? `${signo}${horas}:${dos(minutos)}:${dos(segundos)}`
    : `${signo}${dos(minutos)}:${dos(segundos)}`;
}
