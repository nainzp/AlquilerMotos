// T164 · Lógica pura de O-02 (probada en apps/web/test/tablero.test.ts).
import type { CajaTablero, MovimientoTablero, Tablero } from '@malibu/contratos';

export const EVENTOS_TABLERO = [
  'jornada.estado',
  'moto.estado',
  'servicio.creado',
  'servicio.actualizado',
  'caja.actualizada',
  'novedad.creada',
  'novedad.resuelta',
  'cronometro.alerta',
  'dispositivo.estado',
  'liquidacion.preliminar',
] as const;

/** Minutos en el agua del día: los terminados más los que van corriendo. */
export function minutosEnAgua(t: Pick<Tablero, 'kpis' | 'en_agua'>, ahoraMs: number): number {
  const corriendo = t.en_agua.reduce(
    (s, x) => s + Math.max(0, Math.floor((ahoraMs - Date.parse(x.salida_en)) / 60_000)),
    0,
  );
  return t.kpis.minutos_agua_terminados + corriendo;
}

/** `3 h 25 min`, `45 min`. */
export function textoDuracion(minutos: number): string {
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return h === 0 ? `${m} min` : `${h} h ${String(m).padStart(2, '0')} min`;
}

export const CAJA: Record<
  CajaTablero,
  { texto: string; tono: 'exito' | 'peligro' | 'info'; icono: string }
> = {
  cuadrada: { texto: 'Cuadrada', tono: 'exito', icono: 'task_alt' },
  con_diferencias: { texto: 'Con diferencias', tono: 'peligro', icono: 'error' },
  sin_arqueo: { texto: 'Sin arqueo', tono: 'info', icono: 'point_of_sale' },
};

/**
 * Colores de los medios de pago, en orden fijo por medio (no por valor): validados para daltonismo entre
 * vecinos. Cuatro quedan por debajo de 3:1 sobre blanco, por eso cada medio lleva su nombre, valor y %.
 */
export const COLORES_MEDIO = [
  '#0071BB',
  '#f47230',
  '#00b894',
  '#f2a600',
  '#ee7fac',
  '#008a17',
  '#6a4ce2',
] as const;
const COLOR_OTROS = '#94a3b8';

export interface PorcionMedio {
  id: number;
  nombre: string;
  valor: number;
  color: string;
  pct: number;
}

/** Porción de cada medio. Los porcentajes enteros suman 100 (restos mayores). */
export function porcionesMedios(medios: Tablero['medios_pago']): PorcionMedio[] {
  const orden = [...medios].sort((a, b) => a.id - b.id);
  const total = orden.reduce((s, m) => s + Number(m.valor), 0);
  const filas = orden.map((m, i) => {
    const exacto = total > 0 ? (Number(m.valor) / total) * 100 : 0;
    return {
      id: m.id,
      nombre: m.nombre,
      valor: Number(m.valor),
      color: COLORES_MEDIO[i] ?? COLOR_OTROS,
      pct: Math.floor(exacto),
      resto: exacto - Math.floor(exacto),
    };
  });
  let faltan = total > 0 ? 100 - filas.reduce((s, f) => s + f.pct, 0) : 0;
  for (const f of [...filas].sort((a, b) => b.resto - a.resto)) {
    if (faltan <= 0) break;
    f.pct += 1;
    faltan -= 1;
  }
  return filas.map(({ resto: _resto, ...f }) => f);
}

export const ICONO_MOVIMIENTO: Record<MovimientoTablero['tipo'], string> = {
  venta: 'shopping_cart',
  devolucion: 'undo',
  pago: 'payments',
  salida: 'directions_boat',
  llegada: 'anchor',
  cambio_moto: 'swap_horiz',
  anulacion: 'block',
  tanqueo: 'local_gas_station',
  gasto: 'receipt_long',
  novedad: 'report',
  dron: 'flight',
};

/** Alertas que piden atención inmediata (carmesí); las demás van en ámbar. */
export const ALERTA_GRAVE: ReadonlySet<string> = new Set([
  'vencidos',
  'descuadre',
  'dueno_en_contra',
]);
