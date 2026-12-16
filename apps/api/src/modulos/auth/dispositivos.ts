// Registro de dispositivos (RF-062, RF-063): el identificador lo genera la PWA al instalarse y viaja en
// `X-Dispositivo-Id`. La fila se crea al iniciar sesión y guarda el último usuario activo; la sesión
// queda vinculada al dispositivo para poder verificar quién operó en él sin conexión.
import { sql } from 'kysely';
import type { BaseDatos } from '../../bd/conexion.js';
import { ErrorNegocio } from '../../comun/errores.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function esUuid(valor: string | null | undefined): valor is string {
  return !!valor && UUID.test(valor);
}

/** Margen tras terminar una sesión en el que aún se aceptan sus operaciones hechas sin señal. */
export const GRACIA_SESION_HORAS = 24;

/** «Celular Android · 3F2A»: tipo y sistema del dispositivo más el final de su identificador. */
export function nombreDispositivo(userAgent: string | null | undefined, id: string): string {
  const ua = userAgent ?? '';
  const sufijo = id.replace(/-/g, '').slice(-4).toUpperCase();
  const tipo = /iPad|Tablet/i.test(ua)
    ? 'Tableta'
    : /iPhone/i.test(ua)
      ? 'Celular iPhone'
      : /Android/i.test(ua)
        ? /Mobile/i.test(ua)
          ? 'Celular Android'
          : 'Tableta Android'
        : /Windows/i.test(ua)
          ? 'Computador Windows'
          : /Macintosh|Mac OS/i.test(ua)
            ? 'Computador Mac'
            : /Linux/i.test(ua)
              ? 'Computador Linux'
              : 'Dispositivo';
  return `${tipo} · ${sufijo}`;
}

/** Crea el dispositivo o actualiza su último usuario y navegador. */
export async function registrarDispositivo(
  bd: BaseDatos,
  d: { id: string; usuarioId: string; userAgent?: string | null },
): Promise<void> {
  const datos = { usuario_id: d.usuarioId, user_agent: d.userAgent?.slice(0, 500) ?? null };
  await bd
    .insertInto('dispositivo')
    .values({ id: d.id, nombre: nombreDispositivo(d.userAgent, d.id), ...datos })
    .onConflict((oc) => oc.column('id').doUpdateSet(datos))
    .execute();
}

/**
 * La sesión de la petición debe ser la del dispositivo que se declara. Una sesión anterior al registro
 * de dispositivos se vincula en su primer latido o lote; una de otro dispositivo se rechaza.
 */
export async function exigirSesionEnDispositivo(
  bd: BaseDatos,
  sesion: { sesionId: string; usuarioId: string; userAgent?: string | null },
  dispositivoId: string,
): Promise<void> {
  const fila = await bd
    .selectFrom('sesion')
    .select('dispositivo_id')
    .where('id', '=', sesion.sesionId)
    .executeTakeFirst();
  if (fila?.dispositivo_id === dispositivoId) return;
  if (!fila || fila.dispositivo_id) {
    throw new ErrorNegocio(
      422,
      'DISPOSITIVO_NO_COINCIDE',
      'La sesión no corresponde a este dispositivo: ingrese de nuevo',
    );
  }
  await registrarDispositivo(bd, {
    id: dispositivoId,
    usuarioId: sesion.usuarioId,
    userAgent: sesion.userAgent,
  });
  await bd
    .updateTable('sesion')
    .set({ dispositivo_id: dispositivoId })
    .where('id', '=', sesion.sesionId)
    .execute();
}

/**
 * Sesión del usuario en el dispositivo, vigente o terminada hace menos de 24 h. No se compara con la
 * hora de la operación porque el reloj del dispositivo puede estar mal (D-9), y la sesión de quien
 * operó pudo cerrarse antes de sincronizar (cambio de operador con el PIN). Devuelve su id, o `null`.
 */
export async function sesionDelUsuario(
  bd: BaseDatos,
  usuarioId: string,
  dispositivoId: string,
): Promise<string | null> {
  const fila = await bd
    .selectFrom('sesion')
    .select('id')
    .where('usuario_id', '=', usuarioId)
    .where('dispositivo_id', '=', dispositivoId)
    .where(
      sql<boolean>`least(expira_en, coalesce(revocada_en, expira_en))
                   > now() - make_interval(hours => ${GRACIA_SESION_HORAS})`,
    )
    .orderBy('creada_en', 'desc')
    .limit(1)
    .executeTakeFirst();
  return fila?.id ?? null;
}
