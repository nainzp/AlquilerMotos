// T046 · Tokens (RF-058, R-08): acceso JWT de 15 min firmado con `jose` (HS256 con `kid` rotable) y
// renovación opaca de 32 bytes guardada como SHA-256 en `sesion`, rotativa y por familias (D-13):
// reutilizar un token ya rotado revoca toda la familia (CP-21).
import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { SignJWT, jwtVerify } from 'jose';
import type { Rol } from '@malibu/contratos';
import { BD, type BaseDatos } from '../../bd/conexion.js';
import { ErrorNegocio } from '../../comun/errores.js';
import { registrarEventoSeguridad } from '../../comun/permisos.guard.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { CONFIG, type Configuracion } from '../../config.js';
import { esUuid, registrarDispositivo } from './dispositivos.js';

export const VIDA_ACCESO_SEGUNDOS = 15 * 60;
const HORA = 60 * 60 * 1000;
const ROLES_PLAYA: ReadonlySet<Rol> = new Set([
  'jefe_playa',
  'planillero',
  'motorista',
  'vendedor',
]);

/** Vida de la sesión: 12 h en playa, 8 h en oficina y 30 días para dueños (RF-058). */
export function vidaSesionMs(rol: Rol): number {
  if (rol === 'dueno') return 30 * 24 * HORA;
  return ROLES_PLAYA.has(rol) ? 12 * HORA : 8 * HORA;
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export interface TokenAcceso {
  token: string;
  expiraEn: Date;
}

export interface Renovacion {
  token: string;
  sesionId: string;
  expiraEn: Date;
  usuarioId: string;
  dispositivoSecreto?: string;
}

export type MotivoRevocacion =
  'salir' | 'cambio_operador' | 'seguridad' | 'reutilizacion' | 'usuario_actualizado';

export interface EventoRevocacion {
  usuarioId: string;
  sesionId?: string;
  conservarSesionId?: string;
}

export interface EstadoSesion {
  vigente: boolean;
  activo: boolean;
  debeCambiarClave: boolean;
}

const NO_AUTENTICADO = () =>
  new ErrorNegocio(401, 'NO_AUTENTICADO', 'La sesión no es válida o venció');

@Injectable()
export class TokensService {
  private readonly clave: Uint8Array;
  /** Callback registrado por TiempoRealGateway para desconectar sockets sin dependencia circular. */
  alRevocar?: (evento: EventoRevocacion) => void;

  constructor(
    @Inject(CONFIG) private readonly config: Configuracion,
    @Inject(BD) private readonly bd: BaseDatos,
  ) {
    this.clave = new TextEncoder().encode(config.JWT_CLAVE);
  }

  async emitirAcceso(usuario: UsuarioSesion): Promise<TokenAcceso> {
    const expiraEn = new Date(Date.now() + VIDA_ACCESO_SEGUNDOS * 1000);
    const token = await new SignJWT({
      rol: usuario.rol,
      emp: usuario.empleadoId,
      due: usuario.duenoId,
      ses: usuario.sesionId,
    })
      .setProtectedHeader({ alg: 'HS256', kid: this.config.JWT_KID })
      .setSubject(usuario.id)
      .setIssuedAt()
      .setExpirationTime(Math.floor(expiraEn.getTime() / 1000))
      .setAudience('malibu-api')
      .sign(this.clave);
    return { token, expiraEn };
  }

  /** Verifica un token de acceso y devuelve el usuario y el vencimiento; 401 si no sirve. */
  async verificarAcceso(token: string): Promise<{ usuario: UsuarioSesion; expiraEn: Date }> {
    try {
      const { payload } = await jwtVerify(token, this.clave, {
        algorithms: ['HS256'],
        audience: 'malibu-api',
      });
      return {
        usuario: {
          id: payload.sub!,
          rol: payload.rol as Rol,
          empleadoId: (payload.emp as string | null) ?? null,
          duenoId: (payload.due as string | null) ?? null,
          sesionId: payload.ses as string,
        },
        expiraEn: new Date(payload.exp! * 1000),
      };
    } catch {
      throw NO_AUTENTICADO();
    }
  }

  /** Crea una sesión (familia nueva) y devuelve el token de renovación en claro, una sola vez. */
  async crearSesion(e: {
    usuarioId: string;
    rol: Rol;
    dispositivoId?: string | null;
    dispositivoSecreto?: string | null;
    ip?: string | null;
    userAgent?: string | null;
    expiraEn?: Date;
  }): Promise<Renovacion> {
    const token = randomBytes(32).toString('base64url');
    const expiraEn = e.expiraEn ?? new Date(Date.now() + vidaSesionMs(e.rol));
    // RF-062: al iniciar sesión (o cambiar de operador con el PIN) se registra/verifica el dispositivo.
    const dispositivoId = esUuid(e.dispositivoId) ? e.dispositivoId : null;
    let dispositivoSecreto: string | undefined;
    if (dispositivoId) {
      const r = await registrarDispositivo(this.bd, {
        id: dispositivoId,
        usuarioId: e.usuarioId,
        userAgent: e.userAgent,
        secreto: e.dispositivoSecreto,
      });
      dispositivoSecreto = r.secretoEmitido;
    }
    const fila = await this.bd
      .insertInto('sesion')
      .values({
        usuario_id: e.usuarioId,
        dispositivo_id: dispositivoId,
        refresh_hash: hashToken(token),
        expira_en: expiraEn,
        ip: e.ip ?? null,
        user_agent: e.userAgent ?? null,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    return {
      token,
      sesionId: fila.id,
      expiraEn,
      usuarioId: e.usuarioId,
      ...(dispositivoSecreto ? { dispositivoSecreto } : {}),
    };
  }

  /**
   * Rota el token de renovación: marca el actual como reemplazado y crea otro en la misma familia,
   * con el mismo vencimiento. Si el token ya había sido rotado, revoca la familia entera.
   */
  async renovar(token: string, ip?: string | null): Promise<Renovacion> {
    let comprometido: string | null = null;
    const resultado = await this.bd.transaction().execute(async (trx) => {
      const sesion = await trx
        .selectFrom('sesion')
        .selectAll()
        .where('refresh_hash', '=', hashToken(token))
        .forUpdate()
        .executeTakeFirst();
      if (!sesion || sesion.revocada_en) throw NO_AUTENTICADO();
      if (sesion.reemplazada_en) {
        // La revocación debe confirmarse: se devuelve la marca y el 401 se lanza después del COMMIT.
        await trx
          .updateTable('sesion')
          .set({ revocada_en: new Date(), motivo_revocacion: 'reutilizacion' })
          .where('familia_id', '=', sesion.familia_id)
          .where('revocada_en', 'is', null)
          .execute();
        await registrarEventoSeguridad(trx, {
          tipo: 'reutilizacion_token',
          usuarioId: sesion.usuario_id,
          ip: ip ?? null,
          detalle: { familia_id: sesion.familia_id },
        });
        comprometido = sesion.usuario_id;
        return null;
      }
      if (sesion.expira_en.getTime() <= Date.now()) throw NO_AUTENTICADO();

      const nuevo = randomBytes(32).toString('base64url');
      await trx
        .updateTable('sesion')
        .set({ reemplazada_en: new Date() })
        .where('id', '=', sesion.id)
        .execute();
      const fila = await trx
        .insertInto('sesion')
        .values({
          usuario_id: sesion.usuario_id,
          dispositivo_id: sesion.dispositivo_id,
          refresh_hash: hashToken(nuevo),
          expira_en: sesion.expira_en,
          ip: ip ?? sesion.ip,
          user_agent: sesion.user_agent,
          familia_id: sesion.familia_id,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      return {
        token: nuevo,
        sesionId: fila.id,
        expiraEn: sesion.expira_en,
        usuarioId: sesion.usuario_id,
      };
    });
    if (!resultado) {
      if (comprometido) this.alRevocar?.({ usuarioId: comprometido });
      throw NO_AUTENTICADO();
    }
    return resultado;
  }

  /** Revoca la familia de la sesión dada (cerrar sesión o cambio de operador). */
  async revocarFamiliaDe(
    sesionId: string,
    motivo: MotivoRevocacion = 'salir',
    bd: BaseDatos = this.bd,
  ): Promise<void> {
    const sesion = await bd
      .selectFrom('sesion')
      .select(['familia_id', 'usuario_id'])
      .where('id', '=', sesionId)
      .executeTakeFirst();
    if (!sesion) return;
    await bd
      .updateTable('sesion')
      .set({ revocada_en: new Date(), motivo_revocacion: motivo })
      .where('familia_id', '=', sesion.familia_id)
      .where('revocada_en', 'is', null)
      .execute();
    // En el cambio de operador con PIN el propio dispositivo reconecta su tiempo real con el token nuevo:
    // desconectarlo desde aquí le haría renovar con la cookie anterior y perder la sesión recién creada.
    if (motivo !== 'cambio_operador') this.alRevocar?.({ usuarioId: sesion.usuario_id, sesionId });
  }

  /** Revoca todas las sesiones de un usuario (restablecer contraseña, cambio de rol/vínculo, RF-061). */
  async revocarTodas(
    usuarioId: string,
    motivo: MotivoRevocacion = 'seguridad',
    bd: BaseDatos = this.bd,
  ): Promise<void> {
    await bd
      .updateTable('sesion')
      .set({ revocada_en: new Date(), motivo_revocacion: motivo })
      .where('usuario_id', '=', usuarioId)
      .where('revocada_en', 'is', null)
      .execute();
    this.alRevocar?.({ usuarioId });
  }

  /** Revoca todas las sesiones del usuario excepto la actual (al cambiar su propia contraseña). */
  async revocarOtras(
    usuarioId: string,
    conservarSesionId: string,
    motivo: MotivoRevocacion = 'seguridad',
    bd: BaseDatos = this.bd,
  ): Promise<void> {
    const actual = await bd
      .selectFrom('sesion')
      .select('familia_id')
      .where('id', '=', conservarSesionId)
      .executeTakeFirst();
    let q = bd
      .updateTable('sesion')
      .set({ revocada_en: new Date(), motivo_revocacion: motivo })
      .where('usuario_id', '=', usuarioId)
      .where('revocada_en', 'is', null);
    if (actual) q = q.where('familia_id', '<>', actual.familia_id);
    else q = q.where('id', '<>', conservarSesionId);
    await q.execute();
    this.alRevocar?.({ usuarioId, conservarSesionId });
  }

  /** Estado de la sesión y del usuario asociado (1 consulta). */
  async estadoSesion(sesionId: string): Promise<EstadoSesion> {
    const fila = await this.bd
      .selectFrom('sesion as s')
      .innerJoin('usuario as u', 'u.id', 's.usuario_id')
      .select(['s.revocada_en', 's.expira_en', 'u.activo', 'u.debe_cambiar_clave'])
      .where('s.id', '=', sesionId)
      .executeTakeFirst();
    if (!fila) return { vigente: false, activo: false, debeCambiarClave: false };
    return {
      vigente: !fila.revocada_en && fila.expira_en.getTime() > Date.now(),
      activo: fila.activo,
      debeCambiarClave: fila.debe_cambiar_clave,
    };
  }

  /** ¿Sigue vigente la sesión? (no revocada ni vencida, y usuario activo). */
  async sesionVigente(sesionId: string): Promise<boolean> {
    const e = await this.estadoSesion(sesionId);
    return e.vigente && e.activo;
  }
}
