// Reglas comunes de las escrituras sobre un servicio: alcance «(p)», versión optimista (RNF-06) y
// moto disponible en la jornada.
import type { PropiedadRegistro } from '../../comun/alcance.js';
import { ErrorNegocio } from '../../comun/errores.js';
import type { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import type { FilaServicio } from './lectura.service.js';

export function propiedad(f: FilaServicio): PropiedadRegistro {
  return {
    usuarioId: f.creado_por,
    empleadoIds: [f.motorista_id, f.vendedor_id],
    duenoId: f.dueno_id,
  };
}

export const VERSION_DESACTUALIZADA = () =>
  new ErrorNegocio(
    409,
    'VERSION_DESACTUALIZADA',
    'Otro usuario cambió este servicio: actualice la vista y vuelva a intentar',
  );

export function exigirVersion(f: FilaServicio, version: number): void {
  if (f.version !== version) throw VERSION_DESACTUALIZADA();
}

export const ESTADO_INVALIDO = (mensaje: string) =>
  new ErrorNegocio(409, 'ESTADO_INVALIDO', mensaje);

export const MOTO_NO_DISPONIBLE = () =>
  new ErrorNegocio(409, 'MOTO_NO_DISPONIBLE', 'La moto no está disponible en la jornada');

/** La moto está en la jornada y «disponible». Bloquea la fila hasta el final de la transacción. */
export async function exigirMotoDisponible(
  bd: UnidadDeTrabajo['bd'],
  jornadaId: string,
  motoId: string,
): Promise<{ motorista_id: string | null }> {
  const jm = await bd
    .selectFrom('jornada_moto')
    .select(['estado', 'motorista_id'])
    .where('jornada_id', '=', jornadaId)
    .where('moto_id', '=', motoId)
    .forUpdate()
    .executeTakeFirst();
  if (!jm || jm.estado !== 'disponible') throw MOTO_NO_DISPONIBLE();
  return jm;
}

/** Dispositivo registrado que hizo la operación, si lo está (la columna tiene llave foránea). */
export async function dispositivoRegistrado(
  bd: UnidadDeTrabajo['bd'],
  id: string | null | undefined,
): Promise<string | null> {
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const d = await bd.selectFrom('dispositivo').select('id').where('id', '=', id).executeTakeFirst();
  return d?.id ?? null;
}

/** Compara montos con dos decimales en centavos exactos. */
export function centavos(v: string): bigint {
  const [e = '0', d = ''] = v.replace('-', '').split('.');
  const c = BigInt(e) * 100n + BigInt((d + '00').slice(0, 2));
  return v.startsWith('-') ? -c : c;
}
