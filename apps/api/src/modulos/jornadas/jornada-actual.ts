// Jornada vigente para operar: la del día local o, si no hay, la más reciente sin cerrar (una jornada
// de ayer que quedó abierta sigue recibiendo la operación hasta su cierre).
import { sql } from 'kysely';
import { SnapshotJornada } from '@malibu/contratos';
import type { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { ErrorNegocio } from '../../comun/errores.js';

export interface JornadaVigente {
  id: string;
  fecha: string;
  estado: 'abierta' | 'en_cierre' | 'revisada' | 'conciliada' | 'cerrada';
  version: number;
  snapshot: SnapshotJornada;
}

export const SIN_JORNADA = () =>
  new ErrorNegocio(404, 'SIN_JORNADA', 'No hay una jornada abierta hoy');
export const JORNADA_NO_ABIERTA = () =>
  new ErrorNegocio(409, 'JORNADA_NO_ABIERTA', 'La jornada no está abierta: no admite operación');

async function buscar(
  bd: UnidadDeTrabajo['bd'],
  filtro: { id: string } | { hoy: string },
): Promise<JornadaVigente | null> {
  let q = bd
    .selectFrom('jornada')
    .select([
      'id',
      sql<string>`to_char(fecha, 'YYYY-MM-DD')`.as('fecha'),
      'estado',
      'version',
      'parametros_snapshot',
    ]);
  if ('id' in filtro) q = q.where('id', '=', filtro.id);
  else {
    q = q
      .where(
        sql<boolean>`fecha = ${filtro.hoy}::date OR (fecha < ${filtro.hoy}::date AND estado <> 'cerrada')`,
      )
      .orderBy('fecha', 'desc')
      .limit(1);
  }
  const j = await q.executeTakeFirst();
  if (!j) return null;
  return {
    id: j.id,
    fecha: j.fecha,
    estado: j.estado,
    version: j.version,
    snapshot: j.parametros_snapshot as unknown as SnapshotJornada,
  };
}

export async function jornadaActual(
  bd: UnidadDeTrabajo['bd'],
  hoy: string,
): Promise<JornadaVigente> {
  const j = await buscar(bd, { hoy });
  if (!j) throw SIN_JORNADA();
  return j;
}

export async function jornadaPorId(bd: UnidadDeTrabajo['bd'], id: string): Promise<JornadaVigente> {
  const j = await buscar(bd, { id });
  if (!j) throw new ErrorNegocio(404, 'NO_ENCONTRADO', 'La jornada no existe');
  return j;
}

/** La operación (vender, salir, llegar, reasignar) exige la jornada en estado «abierta». */
export function exigirAbierta(j: JornadaVigente): void {
  if (j.estado !== 'abierta') throw JORNADA_NO_ABIERTA();
}
