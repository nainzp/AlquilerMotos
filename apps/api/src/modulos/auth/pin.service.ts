// T075 · PIN de playa (RF-059): cada usuario de playa fija un PIN de 6 dígitos (no trivial) con su
// contraseña. En un dispositivo bloqueado, otro usuario de playa lo desbloquea con su usuario y PIN:
// recibe su propia sesión y el cambio de operador queda auditado. Tras 5 PIN errados, solo la
// contraseña completa vuelve a habilitar el PIN.
import { Inject, Injectable } from '@nestjs/common';
import { type SqlBool, sql } from 'kysely';
import type { Rol } from '@malibu/contratos';
import { BD, type BaseDatos } from '../../bd/conexion.js';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { ErrorAcceso, ErrorNegocio } from '../../comun/errores.js';
import { registrarEventoSeguridad } from '../../comun/permisos.guard.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import type { Origen } from './auth.service.js';
import { ContrasenasService } from './contrasenas.service.js';
import { esUuid, exigirSesionEnDispositivo } from './dispositivos.js';
import { TokensService } from './tokens.service.js';

export const ROLES_PLAYA: readonly Rol[] = ['jefe_playa', 'planillero', 'motorista', 'vendedor'];
export const MAX_FALLOS_PIN = 5;

const PIN_INCORRECTO = () => new ErrorNegocio(401, 'PIN_INCORRECTO', 'Usuario o PIN incorrectos');

export function exigirRolPlaya(usuario: UsuarioSesion): void {
  if (!ROLES_PLAYA.includes(usuario.rol)) {
    throw new ErrorAcceso('SIN_PERMISO', 'El PIN es solo para los usuarios de playa');
  }
}

@Injectable()
export class PinService {
  constructor(
    @Inject(BD) private readonly bd: BaseDatos,
    private readonly unidad: UnidadDeTrabajo,
    private readonly contrasenas: ContrasenasService,
    private readonly tokens: TokensService,
  ) {}

  async fijar(
    usuario: UsuarioSesion,
    contrasena: string,
    pin: string,
    origen: Pick<Origen, 'ip' | 'userAgent'> = {},
  ): Promise<void> {
    exigirRolPlaya(usuario);
    const fila = await this.unidad.bd
      .selectFrom('usuario')
      .select(['usuario', 'password_hash'])
      .where('id', '=', usuario.id)
      .executeTakeFirstOrThrow();
    if (!(await this.contrasenas.verificar(fila.password_hash, contrasena))) {
      await registrarEventoSeguridad(this.bd, {
        tipo: 'login_fallido',
        usuarioId: usuario.id,
        usuarioIntentado: String(fila.usuario),
        ip: origen.ip ?? null,
        userAgent: origen.userAgent ?? null,
        detalle: { motivo: 'fijar_pin' },
      });
      throw new ErrorNegocio(
        422,
        'CONTRASENA_ACTUAL_INCORRECTA',
        'La contraseña actual no es correcta',
      );
    }
    await this.unidad.bd
      .updateTable('usuario')
      .set({ pin_hash: await this.contrasenas.hash(pin), actualizado_por: usuario.id })
      .where('id', '=', usuario.id)
      .execute();
  }

  /** PIN errados desde el último ingreso con contraseña, desbloqueo por PIN o del administrador. */
  private async fallos(usuarioId: string): Promise<number> {
    const fila = await this.bd
      .selectFrom('auditoria.evento_seguridad')
      .select((eb) => eb.fn.countAll<string>().as('n'))
      .where('tipo', '=', 'pin_fallido')
      .where('usuario_id', '=', usuarioId)
      .where(
        sql<SqlBool>`ocurrido_en > coalesce((SELECT max(r.ocurrido_en) FROM auditoria.evento_seguridad r
          WHERE r.usuario_id = ${usuarioId} AND r.tipo IN ('login_ok', 'pin_ok', 'desbloqueo')), '-infinity')`,
      )
      .executeTakeFirstOrThrow();
    return Number(fila.n);
  }

  /**
   * Verifica el PIN del propio usuario para confirmar una operación (firma del motorista, RF-065).
   * Cuenta los fallos igual que el desbloqueo: tras 5, solo la contraseña vuelve a habilitarlo.
   */
  async verificarPropio(
    usuario: UsuarioSesion,
    pin: string,
    origen: Pick<Origen, 'ip' | 'userAgent'>,
  ): Promise<void> {
    const u = await this.bd
      .selectFrom('usuario')
      .select(['usuario', 'pin_hash', 'activo', 'bloqueado_hasta'])
      .where('id', '=', usuario.id)
      .executeTakeFirst();
    const cuentaBloqueada = !!u?.bloqueado_hasta && u.bloqueado_hasta.getTime() > Date.now();
    const habilitado = !!u && u.activo && !cuentaBloqueada && !!u.pin_hash;
    if (habilitado && (await this.fallos(usuario.id)) >= MAX_FALLOS_PIN) {
      throw new ErrorNegocio(
        401,
        'PIN_BLOQUEADO',
        'Demasiados intentos con el PIN: ingrese con su contraseña',
      );
    }
    const valido = await this.contrasenas.verificar(habilitado ? u.pin_hash : null, pin);
    if (!habilitado || !valido) {
      await registrarEventoSeguridad(this.bd, {
        tipo: 'pin_fallido',
        usuarioId: usuario.id,
        usuarioIntentado: u?.usuario ?? null,
        ip: origen.ip,
        userAgent: origen.userAgent,
        detalle: { uso: 'confirmacion' },
      });
      throw PIN_INCORRECTO();
    }
  }

  async desbloquear(operador: UsuarioSesion, nombreUsuario: string, pin: string, origen: Origen) {
    exigirRolPlaya(operador);
    if (esUuid(origen.dispositivoId)) {
      await exigirSesionEnDispositivo(
        this.bd,
        {
          sesionId: operador.sesionId,
          usuarioId: operador.id,
          userAgent: origen.userAgent,
          dispositivoSecreto: origen.dispositivoSecreto,
        },
        origen.dispositivoId,
      );
    }
    const u = await this.bd
      .selectFrom('usuario')
      .select([
        'id',
        'nombre_completo',
        'rol',
        'pin_hash',
        'activo',
        'bloqueado_hasta',
        'debe_cambiar_clave',
      ])
      .where('usuario', '=', nombreUsuario)
      .executeTakeFirst();
    const evento = { usuarioIntentado: nombreUsuario, ip: origen.ip, userAgent: origen.userAgent };
    const cuentaBloqueada = !!u?.bloqueado_hasta && u.bloqueado_hasta.getTime() > Date.now();
    const habilitado =
      !!u &&
      u.activo &&
      !cuentaBloqueada &&
      !u.debe_cambiar_clave &&
      ROLES_PLAYA.includes(u.rol) &&
      !!u.pin_hash;

    const pinBloqueado = habilitado && (await this.fallos(u.id)) >= MAX_FALLOS_PIN;
    // Solo el propio operador recibe el detalle `PIN_BLOQUEADO`; para otro usuario se evita enumerar.
    if (pinBloqueado && u.id === operador.id) {
      throw new ErrorNegocio(
        401,
        'PIN_BLOQUEADO',
        'Demasiados intentos con el PIN: ingrese con su contraseña',
      );
    }
    // Sin PIN, bloqueado o inexistente: igual se verifica contra un hash ficticio (tiempo constante).
    const valido = await this.contrasenas.verificar(
      habilitado && !pinBloqueado ? u.pin_hash : null,
      pin,
    );
    if (!habilitado || pinBloqueado || !valido) {
      await registrarEventoSeguridad(this.bd, {
        ...evento,
        tipo: 'pin_fallido',
        usuarioId: u?.id ?? null,
        detalle: { dispositivo_de: operador.id },
      });
      throw PIN_INCORRECTO();
    }

    const cambio = u.id !== operador.id;
    let expiraOriginal: Date | undefined;
    if (!cambio) {
      const sesionActual = await this.bd
        .selectFrom('sesion')
        .select('expira_en')
        .where('id', '=', operador.sesionId)
        .executeTakeFirst();
      if (sesionActual && sesionActual.expira_en.getTime() > Date.now()) {
        expiraOriginal = sesionActual.expira_en;
      }
    }
    const renovacion = await this.tokens.crearSesion({
      usuarioId: u.id,
      rol: u.rol,
      dispositivoId: origen.dispositivoId,
      dispositivoSecreto: origen.dispositivoSecreto,
      ip: origen.ip,
      userAgent: origen.userAgent,
      expiraEn: expiraOriginal,
    });
    const [empleado] = await this.bd
      .selectFrom('empleado')
      .select('id')
      .where('usuario_id', '=', u.id)
      .execute();
    const acceso = await this.tokens.emitirAcceso({
      id: u.id,
      rol: u.rol,
      sesionId: renovacion.sesionId,
      empleadoId: empleado?.id ?? null,
      duenoId: null,
    });
    await registrarEventoSeguridad(this.bd, { ...evento, tipo: 'pin_ok', usuarioId: u.id });
    // Tanto al cambiar de operador como al desbloquear el mismo usuario se revoca la sesión previa
    // para evitar acumulación de sesiones activas en el mismo dispositivo.
    await this.tokens.revocarFamiliaDe(operador.sesionId, 'cambio_operador');
    if (cambio) {
      await registrarEventoSeguridad(this.bd, {
        ...evento,
        tipo: 'cambio_operador',
        usuarioId: u.id,
        detalle: { desde: operador.id },
      });
    }
    return {
      tokenAcceso: acceso.token,
      expiraEn: acceso.expiraEn,
      renovacion,
      usuario: { id: u.id, nombre: u.nombre_completo, rol: u.rol },
      cambio,
      ...(renovacion.dispositivoSecreto
        ? { dispositivoSecreto: renovacion.dispositivoSecreto }
        : {}),
    };
  }
}
