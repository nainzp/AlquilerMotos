// Reglas comunes de los registros de la historia 3 (tanqueos, compras, gastos, novedades y dron): medio
// de pago activo, archivos adjuntos confirmados y anulación según RN-18.
import type { UnidadDeTrabajo } from '../bd/unidad-trabajo.js';
import { ErrorAcceso, ErrorNegocio } from './errores.js';
import { type Modulo, alcanceDe } from './permisos.js';
import type { UsuarioSesion } from './sesion.js';

type Bd = UnidadDeTrabajo['bd'];

export interface MedioActivo {
  id: number;
  nombre: string;
  es_efectivo: boolean;
  requiere_referencia: boolean;
  /** Porcentaje que se cobra de más con este medio (datáfono). */
  recargo_pct: string;
}

/** El medio de pago existe y está activo. */
export async function exigirMedio(bd: Bd, id: number): Promise<MedioActivo> {
  const medio = await bd
    .selectFrom('medio_pago')
    .select(['id', 'nombre', 'es_efectivo', 'requiere_referencia', 'recargo_pct', 'activo'])
    .where('id', '=', id)
    .executeTakeFirst();
  if (!medio || !medio.activo) {
    throw new ErrorNegocio(422, 'MEDIO_INVALIDO', 'El medio de pago no existe o no está activo');
  }
  return medio;
}

type TipoAdjunto =
  | 'foto_novedad'
  | 'foto_horometro'
  | 'recibo_tanqueo'
  | 'soporte_gasto'
  | 'comprobante_pago'
  | 'soporte_transferencia'
  | 'soporte_caja';

/** Cada archivo existe, ya se confirmó (T048) y es del tipo esperado. */
export async function exigirAdjuntos(
  bd: Bd,
  ids: readonly (string | null | undefined)[],
  tipo: TipoAdjunto,
): Promise<void> {
  const lista = ids.filter((id): id is string => !!id);
  if (lista.length === 0) return;
  const filas = await bd
    .selectFrom('archivo')
    .select(['id', 'tipo', 'confirmado_en'])
    .where('id', 'in', lista)
    .execute();
  const validos = new Set(filas.filter((f) => f.tipo === tipo && f.confirmado_en).map((f) => f.id));
  const malos = lista.filter((id) => !validos.has(id));
  if (malos.length > 0) {
    throw new ErrorNegocio(
      422,
      'ARCHIVO_INVALIDO',
      'Un archivo adjunto no existe, no se ha confirmado o no es del tipo esperado',
      malos.map((id) => ({ campo: 'archivos', mensaje: id })),
    );
  }
}

/**
 * RN-18: los tanqueos, gastos, compras y registros del dron los anula el ADM (N en el módulo), o el JP
 * si el registro es de la jornada de hoy y lo creó otro usuario. A los demás, 403 registrado.
 */
export function exigirAnulable(
  usuario: UsuarioSesion,
  modulo: Modulo,
  registro: { registradoPor: string | null; fechaJornada: string },
  hoy: string,
): void {
  if (alcanceDe(usuario.rol, modulo, 'N')) return;
  if (
    usuario.rol === 'jefe_playa' &&
    registro.fechaJornada === hoy &&
    registro.registradoPor !== usuario.id
  ) {
    return;
  }
  throw new ErrorAcceso(
    'SIN_PERMISO',
    usuario.rol === 'jefe_playa'
      ? 'El jefe de playa solo anula registros del día creados por otro usuario'
      : 'Solo el administrador anula este registro',
  );
}

/** El registro anulado no se vuelve a anular. */
export const YA_ANULADO = (que: string) =>
  new ErrorNegocio(409, 'YA_ANULADO', `${que} ya está anulado`);

/** Roles que el contrato admite en un endpoint, más allá de la matriz (403 registrado). */
export function exigirRol(usuario: UsuarioSesion, roles: readonly UsuarioSesion['rol'][]): void {
  if (!roles.includes(usuario.rol)) {
    throw new ErrorAcceso('SIN_PERMISO', 'Su rol no registra esta operación');
  }
}

/**
 * Consultas de toda la empresa en un módulo donde otros roles solo tienen «lo suyo» (p): el permiso de la
 * matriz existe, pero el contenido queda fuera de su alcance (403 registrado).
 */
export function exigirAlcanceDe(
  usuario: UsuarioSesion,
  roles: readonly UsuarioSesion['rol'][],
  mensaje: string,
): void {
  if (!roles.includes(usuario.rol)) throw new ErrorAcceso('FUERA_DE_ALCANCE', mensaje);
}

/** Quienes ven el día completo: administrador, secretaria y jefe de playa. */
export const VEN_TODO = ['administrador', 'secretaria', 'jefe_playa'] as const;
