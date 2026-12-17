// RF-052, SRS 7.7 · Dispositivos que llevan más de 15 minutos sin contacto y reportaron operaciones por
// enviar en la jornada: se avisan en el tablero (O-02), en la operación en vivo (O-03) y en la campana.
import { sql } from 'kysely';
import type { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';

export const MINUTOS_REZAGO = 15;

export interface DispositivoRezagado {
  id: string;
  nombre: string;
  pendientes: number;
  ultimo_latido: Date;
  pendientes_desde: Date;
}

/**
 * Con pendientes y sin sincronizar durante 15 minutos: o no da señal desde entonces, o sigue dando señal
 * pero no logra vaciar la cola (`pendientes_desde`).
 */
export async function dispositivosRezagados(
  bd: UnidadDeTrabajo['bd'],
  jornadaId: string,
  ahora: Date,
): Promise<DispositivoRezagado[]> {
  const limite = new Date(ahora.getTime() - MINUTOS_REZAGO * 60_000);
  const r = await sql<DispositivoRezagado>`
    SELECT d.id, d.nombre, d.pendientes, d.ultimo_latido, d.pendientes_desde
      FROM alquiler.dispositivo d
      JOIN alquiler.jornada j ON j.id = ${jornadaId}
     WHERE d.pendientes > 0 AND d.ultimo_latido >= j.abierta_en AND d.pendientes_desde <= ${limite}
     ORDER BY d.nombre`.execute(bd);
  return r.rows.map((d) => ({ ...d, pendientes: Number(d.pendientes) }));
}
