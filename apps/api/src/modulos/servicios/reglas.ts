// Reglas comunes de las escrituras sobre un servicio: alcance «(p)», versión optimista (RNF-06) y
// moto disponible en la jornada.
import type { PropiedadRegistro } from '../../comun/alcance.js';
import { ErrorAcceso, ErrorNegocio } from '../../comun/errores.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import type { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import type { FilaServicio } from './lectura.service.js';

export function propiedad(f: FilaServicio): PropiedadRegistro {
  return {
    usuarioId: f.creado_por,
    empleadoIds: [f.motorista_id, f.vendedor_id],
    duenoId: f.dueno_id,
  };
}

/** ¿Está en la lista de motoristas de la jornada (RF-006)? */
export async function enTurno(
  bd: UnidadDeTrabajo['bd'],
  jornadaId: string,
  empleadoId: string,
): Promise<boolean> {
  const f = await bd
    .selectFrom('jornada_motorista')
    .select('id')
    .where('jornada_id', '=', jornadaId)
    .where('empleado_id', '=', empleadoId)
    .where('en_turno', '=', true)
    .executeTakeFirst();
  return !!f;
}

export async function exigirEnTurno(
  bd: UnidadDeTrabajo['bd'],
  jornadaId: string,
  empleadoId: string,
): Promise<void> {
  if (!(await enTurno(bd, jornadaId, empleadoId))) {
    throw new ErrorNegocio(
      422,
      'MOTORISTA_FUERA_DE_TURNO',
      'El motorista no está en la lista de hoy: agréguelo antes de asignarle una salida',
      [{ campo: 'motorista_id', mensaje: 'No está en la lista de hoy' }],
    );
  }
}

/**
 * Propiedad del servicio para leerlo, marcar sus horas y reportar novedades: mientras nadie lo atiende, es de
 * cualquier motorista del día (rotan, no tienen moto fija).
 */
export async function propiedadEnPlaya(
  bd: UnidadDeTrabajo['bd'],
  usuario: UsuarioSesion,
  f: FilaServicio,
): Promise<PropiedadRegistro> {
  const p = propiedad(f);
  const libre =
    usuario.rol === 'motorista' &&
    usuario.empleadoId !== null &&
    f.motorista_id === null &&
    (await enTurno(bd, f.jornada_id, usuario.empleadoId));
  return libre ? { ...p, empleadoIds: [...(p.empleadoIds ?? []), usuario.empleadoId] } : p;
}

/** Quién queda atendiendo al marcar una hora: el motorista que marca un servicio libre, él mismo. */
export async function quienAtiende(
  bd: UnidadDeTrabajo['bd'],
  usuario: UsuarioSesion,
  f: FilaServicio,
  pedido?: string | null,
): Promise<string | null> {
  if (usuario.rol === 'motorista') {
    if (pedido && pedido !== usuario.empleadoId) {
      throw new ErrorAcceso('FUERA_DE_ALCANCE', 'Un motorista solo marca salidas a su nombre');
    }
    return f.motorista_id ?? usuario.empleadoId;
  }
  if (pedido) await exigirEnTurno(bd, f.jornada_id, pedido);
  return pedido === undefined ? f.motorista_id : pedido;
}

/** Motorista que acompaña al menor: el pedido, si va un menor y está en la lista del día; si falta, el que tuviera. */
export async function acompananteDelMenor(
  bd: UnidadDeTrabajo['bd'],
  f: FilaServicio,
  pedido: string | null | undefined,
): Promise<string | null> {
  if (pedido === undefined) return f.motorista_menor_id;
  if (pedido && !f.con_menor) {
    throw new ErrorNegocio(422, 'SIN_MENOR', 'En este alquiler no va un menor de edad', [
      { campo: 'motorista_menor_id', mensaje: 'Agregue primero al menor en el contrato' },
    ]);
  }
  if (pedido) await exigirEnTurno(bd, f.jornada_id, pedido);
  return pedido;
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
