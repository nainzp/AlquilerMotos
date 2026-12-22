// Texto vigente del contrato: la versión más reciente. Los contratos firmados conservan la suya.
import type { PlantillaContrato } from '@malibu/contratos';
import type { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';

type Bd = UnidadDeTrabajo['bd'];

const consulta = (bd: Bd) =>
  bd
    .selectFrom('contrato_plantilla')
    .select(['id', 'titulo', 'clausulas', 'declaracion', 'instrucciones', 'creado_en']);

const armar = (
  f: Awaited<ReturnType<ReturnType<typeof consulta>['execute']>>[number] | undefined,
): PlantillaContrato | null =>
  f ? { ...f, creado_en: new Date(f.creado_en).toISOString() } : null;

export async function plantillaVigente(bd: Bd): Promise<PlantillaContrato | null> {
  return armar(await consulta(bd).orderBy('id', 'desc').limit(1).executeTakeFirst());
}

export async function plantillaPorId(bd: Bd, id: number): Promise<PlantillaContrato | null> {
  return armar(await consulta(bd).where('id', '=', id).executeTakeFirst());
}
