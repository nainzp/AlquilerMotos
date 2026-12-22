// Registro de dispositivos (RF-062, RF-063, SEG-01): el identificador lo genera la PWA al instalarse
// y viaja en `X-Dispositivo-Id`. Al registrarse por primera vez, el servidor emite un secreto de 256 bits
// (almacenado solo como SHA-256 en `dispositivo.secreto_hash`) que viaja en `X-Dispositivo-Secreto`
// para impedir que otra máquina reclame un `dispositivo_id` ajeno o suplante operadores en `POST /sync`.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { sql } from 'kysely';
import type { BaseDatos } from '../../bd/conexion.js';
import { ErrorAcceso, ErrorNegocio } from '../../comun/errores.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const CABECERA_SECRETO_DISPOSITIVO = 'x-dispositivo-secreto';

export function esUuid(valor: string | null | undefined): valor is string {
  return !!valor && UUID.test(valor);
}

export function hashSecretoDispositivo(secreto: string): string {
  return createHash('sha256').update(secreto).digest('hex');
}

export function secretoDispositivoCoincide(
  esperadoHash: string,
  recibido: string | null | undefined,
): boolean {
  if (!recibido) return false;
  const a = Buffer.from(esperadoHash, 'utf8');
  const b = Buffer.from(hashSecretoDispositivo(recibido), 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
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

/**
 * Crea el dispositivo (emitiendo su secreto de 256 bits una sola vez) o verifica el secreto si ya
 * existía, actualizando su último usuario y navegador.
 */
export async function registrarDispositivo(
  bd: BaseDatos,
  d: {
    id: string;
    usuarioId: string;
    userAgent?: string | null;
    secreto?: string | null;
  },
): Promise<{ secretoEmitido?: string }> {
  const existente = await bd
    .selectFrom('dispositivo')
    .select(['id', 'secreto_hash'])
    .where('id', '=', d.id)
    .executeTakeFirst();

  if (existente) {
    if (existente.secreto_hash) {
      if (!secretoDispositivoCoincide(existente.secreto_hash, d.secreto)) {
        throw new ErrorAcceso(
          'SIN_PERMISO',
          'El dispositivo no coincide con la credencial registrada',
        );
      }
      await bd
        .updateTable('dispositivo')
        .set({ usuario_id: d.usuarioId, user_agent: d.userAgent?.slice(0, 500) ?? null })
        .where('id', '=', d.id)
        .execute();
      return {};
    }
    // Dispositivo preexistente a la migración (sin secreto aún): emite uno nuevo.
    const secreto = randomBytes(32).toString('base64url');
    await bd
      .updateTable('dispositivo')
      .set({
        usuario_id: d.usuarioId,
        user_agent: d.userAgent?.slice(0, 500) ?? null,
        secreto_hash: hashSecretoDispositivo(secreto),
      })
      .where('id', '=', d.id)
      .execute();
    return { secretoEmitido: secreto };
  }

  const secreto = randomBytes(32).toString('base64url');
  const secretoHash = hashSecretoDispositivo(secreto);
  const insertado = await bd
    .insertInto('dispositivo')
    .values({
      id: d.id,
      nombre: nombreDispositivo(d.userAgent, d.id),
      usuario_id: d.usuarioId,
      user_agent: d.userAgent?.slice(0, 500) ?? null,
      secreto_hash: secretoHash,
    })
    .onConflict((oc) => oc.column('id').doNothing())
    .returning('id')
    .executeTakeFirst();
  if (!insertado) {
    // Carrera concurrente al registrar el mismo UUID: revalidar contra la fila creada.
    return registrarDispositivo(bd, d);
  }
  return { secretoEmitido: secreto };
}

/**
 * La sesión de la petición debe corresponder al dispositivo declarado y presentar su secreto válido.
 * Una sesión sin dispositivo solo puede vincularse si el dispositivo no existía previamente (impide
 * reclamar un `dispositivo_id` ajeno).
 */
export async function exigirSesionEnDispositivo(
  bd: BaseDatos,
  sesion: {
    sesionId: string;
    usuarioId: string;
    userAgent?: string | null;
    dispositivoSecreto?: string | null;
  },
  dispositivoId: string,
  opciones: { exigirSecreto?: boolean } = {},
): Promise<void> {
  const fila = await bd
    .selectFrom('sesion')
    .select('dispositivo_id')
    .where('id', '=', sesion.sesionId)
    .executeTakeFirst();

  if (fila?.dispositivo_id === dispositivoId) {
    if (opciones.exigirSecreto !== false) {
      const disp = await bd
        .selectFrom('dispositivo')
        .select('secreto_hash')
        .where('id', '=', dispositivoId)
        .executeTakeFirst();
      if (
        disp?.secreto_hash &&
        !secretoDispositivoCoincide(disp.secreto_hash, sesion.dispositivoSecreto)
      ) {
        throw new ErrorAcceso(
          'SIN_PERMISO',
          'La credencial del dispositivo no es válida para esta operación',
        );
      }
    }
    return;
  }

  if (!fila || fila.dispositivo_id) {
    throw new ErrorNegocio(
      422,
      'DISPOSITIVO_NO_COINCIDE',
      'La sesión no corresponde a este dispositivo: ingrese de nuevo',
    );
  }

  // Sesión sin dispositivo_id: no puede reclamar un dispositivo ya registrado sin su secreto válido.
  const yaExiste = await bd
    .selectFrom('dispositivo')
    .select('secreto_hash')
    .where('id', '=', dispositivoId)
    .executeTakeFirst();
  if (yaExiste) {
    if (
      !yaExiste.secreto_hash ||
      !secretoDispositivoCoincide(yaExiste.secreto_hash, sesion.dispositivoSecreto)
    ) {
      throw new ErrorAcceso(
        'SIN_PERMISO',
        'No se puede asociar la sesión a un dispositivo ya registrado',
      );
    }
  } else {
    await registrarDispositivo(bd, {
      id: dispositivoId,
      usuarioId: sesion.usuarioId,
      userAgent: sesion.userAgent,
      secreto: sesion.dispositivoSecreto,
    });
  }
  await bd
    .updateTable('sesion')
    .set({ dispositivo_id: dispositivoId })
    .where('id', '=', sesion.sesionId)
    .execute();
}

/**
 * Sesión del usuario en el dispositivo, vigente o cerrada voluntariamente (cambio de operador / salida)
 * hace menos de 24 h. Rechaza sesiones revocadas por seguridad (`seguridad`, `reutilizacion`,
 * `usuario_actualizado`).
 */
export async function sesionDelUsuario(
  bd: BaseDatos,
  usuarioId: string,
  dispositivoId: string,
): Promise<string | null> {
  const fila = await bd
    .selectFrom('sesion')
    .select(['id', 'motivo_revocacion'])
    .where('usuario_id', '=', usuarioId)
    .where('dispositivo_id', '=', dispositivoId)
    .where(
      sql<boolean>`least(expira_en, coalesce(revocada_en, expira_en))
                   > now() - make_interval(hours => ${GRACIA_SESION_HORAS})`,
    )
    .orderBy('creada_en', 'desc')
    .limit(1)
    .executeTakeFirst();
  if (!fila) return null;
  if (
    fila.motivo_revocacion &&
    fila.motivo_revocacion !== 'cambio_operador' &&
    fila.motivo_revocacion !== 'salir'
  ) {
    return null;
  }
  return fila.id;
}
