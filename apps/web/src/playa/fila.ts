// Fila de espera: los alquileres con contrato que todavía no tienen moto, en orden de llegada. La moto se elige
// al marcar la salida; cuando una queda libre, sigue el primero (probado en apps/web/test/fila.test.ts).
import type { EstadoJornadaActual, MotoJornada, ServicioRespuesta } from '@malibu/contratos';
import { Decimal, minutosPorMoto } from '@malibu/dominio';

const MIN = 60_000;

/** Alquileres sin moto que no han salido, del más antiguo al más nuevo. */
export function fila(servicios: readonly ServicioRespuesta[]): ServicioRespuesta[] {
  return servicios
    .filter((s) => s.moto === null && (s.estado === 'vendido' || s.estado === 'pagado'))
    .sort((a, b) => a.creado_en.localeCompare(b.creado_en) || a.id.localeCompare(b.id));
}

/** Motos que pueden salir ahora mismo. */
export const motosLibres = (motos: readonly MotoJornada[]): MotoJornada[] =>
  motos.filter((m) => m.estado === 'disponible' && m.servicio_actual_id === null);

export interface TurnoFila {
  turno: number;
  servicio: ServicioRespuesta;
  /** Hay una moto para este turno ya. */
  puedeSalir: boolean;
  /** Hora estimada en que habrá moto, si todas vuelven a tiempo; `null` si no hay cómo saberlo. */
  estimada: number | null;
}

/** La fila con el turno y la hora estimada de cada uno, según lo que les queda a las motos en el agua. */
export function turnosDeFila(
  estado: Pick<EstadoJornadaActual, 'motos' | 'servicios'>,
  ahoraMs: number,
): TurnoFila[] {
  const libres: number[] = motosLibres(estado.motos).map(() => ahoraMs);
  for (const s of estado.servicios) {
    if (s.estado === 'en_agua' && s.salida_en)
      libres.push(Math.max(ahoraMs + MIN, Date.parse(s.salida_en) + s.minutos_contratados * MIN));
  }
  return fila(estado.servicios).map((servicio, i) => {
    libres.sort((a, b) => a - b);
    const estimada = libres.shift() ?? null;
    if (estimada !== null) libres.push(estimada + servicio.minutos_contratados * MIN);
    return {
      turno: i + 1,
      servicio,
      puedeSalir: estimada !== null && estimada <= ahoraMs,
      estimada,
    };
  });
}

/** Cómo se nombra un alquiler: por su moto o, si espera, por su cliente. */
export const nombreServicio = (s: Pick<ServicioRespuesta, 'moto' | 'cliente_nombre'>): string =>
  s.moto?.nombre ?? s.cliente_nombre ?? 'Sin moto';

/** Todo lo que paga el cliente: el alquiler y el dron. */
export const totalDe = (s: Pick<ServicioRespuesta, 'valor_total' | 'dron'>): string =>
  new Decimal(s.valor_total).plus(s.dron?.valor ?? 0).toFixed(2);

export interface UsoDeMoto {
  id: string;
  nombre: string;
  salidas: number;
  /** Minutos entre salidas y llegadas; los alquileres en el agua cuentan hasta ahora. */
  minutos: number;
  enAgua: boolean;
}

/** Tiempo total de uso de cada moto en el día, de la más usada a la menos. */
export function usoPorMoto(servicios: readonly ServicioRespuesta[], ahoraMs: number): UsoDeMoto[] {
  const usos = new Map<string, UsoDeMoto>();
  for (const s of servicios) {
    if (!s.moto || !s.salida_en || s.estado === 'anulado') continue;
    // Una copia guardada por una versión anterior de la aplicación no trae los cambios.
    const cambios = s.cambios_moto ?? [];
    const nombres = new Map([
      [s.moto.id, s.moto.nombre],
      ...cambios.map((c) => [c.anterior.id, c.anterior.nombre] as const),
    ]);
    // Si cambió de moto en el agua, cada una responde por su tramo.
    const tramos = minutosPorMoto({
      salidaEn: s.salida_en,
      finEn: s.llegada_en ?? new Date(ahoraMs).toISOString(),
      motoId: s.moto.id,
      cambios: cambios.map((c) => ({ anteriorId: c.anterior.id, en: c.en })),
    });
    for (const t of tramos) {
      const u = usos.get(t.motoId) ?? {
        id: t.motoId,
        nombre: nombres.get(t.motoId) ?? '',
        salidas: 0,
        minutos: 0,
        enAgua: false,
      };
      u.salidas += 1;
      u.minutos += t.minutos;
      u.enAgua ||= s.estado === 'en_agua' && t.motoId === s.moto.id;
      usos.set(t.motoId, u);
    }
  }
  return [...usos.values()].sort(
    (a, b) => b.minutos - a.minutos || a.nombre.localeCompare(b.nombre, 'es'),
  );
}

/** «1 h 15 min». */
export function duracion(minutos: number): string {
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}
