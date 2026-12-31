// T046 · Ingreso, renovación, salida y cambio de contraseña (RF-057, RF-058). Mensajes genéricos que
// no revelan si el usuario existe; bloqueo de 15 min tras 5 fallos en 15 min.
import { Inject, Injectable } from '@nestjs/common';
import { type SqlBool, sql } from 'kysely';
import type { Rol } from '@malibu/contratos';
import { BD, type BaseDatos } from '../../bd/conexion.js';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { ErrorNegocio } from '../../comun/errores.js';
import { registrarEventoSeguridad } from '../../comun/permisos.guard.js';
import { permisosDeRol } from '../../comun/permisos.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { ContrasenasService } from './contrasenas.service.js';
import { TokensService } from './tokens.service.js';

export const MAX_FALLOS = 5;
export const VENTANA_MS = 15 * 60 * 1000;
export const BLOQUEO_MS = 15 * 60 * 1000;

const CREDENCIALES_INVALIDAS = () =>
  new ErrorNegocio(401, 'CREDENCIALES_INVALIDAS', 'Usuario o contraseña incorrectos');
const CUENTA_BLOQUEADA = () =>
  new ErrorNegocio(401, 'CUENTA_BLOQUEADA', 'Cuenta bloqueada temporalmente');

export interface Origen {
  ip?: string | null;
  userAgent?: string | null;
  dispositivoId?: string | null;
  dispositivoSecreto?: string | null;
}

export interface ResultadoIngreso {
  tokenAcceso: string;
  expiraEn: Date;
  renovacion: { token: string; expiraEn: Date };
  usuario: { id: string; nombre: string; rol: Rol; debe_cambiar_clave: boolean };
  dispositivoSecreto?: string;
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(BD) private readonly bd: BaseDatos,
    private readonly contrasenas: ContrasenasService,
    private readonly tokens: TokensService,
    private readonly unidad: UnidadDeTrabajo,
  ) {}

  /**
   * Fallos recientes por nombre de usuario, exista o no (para no revelar cuáles existen). Un
   * desbloqueo del administrador (RF-057) deja sin efecto los fallos anteriores.
   */
  private async fallosRecientes(usuario: string): Promise<number> {
    const nombre = usuario.toLowerCase();
    const fila = await this.bd
      .selectFrom('auditoria.evento_seguridad')
      .select((eb) => eb.fn.countAll<string>().as('n'))
      .where('tipo', '=', 'login_fallido')
      // Los intentos rechazados por un bloqueo vigente no lo prolongan.
      .where(sql<string>`coalesce(detalle->>'motivo', '')`, '<>', 'bloqueado')
      .where(sql<string>`lower(usuario_intentado)`, '=', nombre)
      .where('ocurrido_en', '>', new Date(Date.now() - VENTANA_MS))
      .where(
        sql<SqlBool>`ocurrido_en > coalesce((SELECT max(d.ocurrido_en) FROM auditoria.evento_seguridad d
          WHERE d.tipo = 'desbloqueo' AND lower(d.usuario_intentado) = ${nombre}), '-infinity')`,
      )
      .executeTakeFirstOrThrow();
    return Number.parseInt(fila.n, 10);
  }

  private async vinculos(
    usuarioId: string,
  ): Promise<{ empleadoId: string | null; duenoId: string | null }> {
    const [empleado, dueno] = await Promise.all([
      this.bd
        .selectFrom('empleado')
        .select('id')
        .where('usuario_id', '=', usuarioId)
        .executeTakeFirst(),
      this.bd
        .selectFrom('dueno')
        .select('id')
        .where('usuario_id', '=', usuarioId)
        .executeTakeFirst(),
    ]);
    return { empleadoId: empleado?.id ?? null, duenoId: dueno?.id ?? null };
  }

  async ingresar(nombreUsuario: string, clave: string, origen: Origen): Promise<ResultadoIngreso> {
    const evento = { usuarioIntentado: nombreUsuario, ip: origen.ip, userAgent: origen.userAgent };
    if ((await this.fallosRecientes(nombreUsuario)) >= MAX_FALLOS) {
      await registrarEventoSeguridad(this.bd, {
        ...evento,
        tipo: 'login_fallido',
        detalle: { motivo: 'bloqueado' },
      });
      throw CUENTA_BLOQUEADA();
    }

    const usuario = await this.bd
      .selectFrom('usuario')
      .select([
        'id',
        'nombre_completo',
        'rol',
        'password_hash',
        'activo',
        'bloqueado_hasta',
        'intentos_fallidos',
        'debe_cambiar_clave',
      ])
      .where('usuario', '=', nombreUsuario)
      .executeTakeFirst();

    if (usuario?.bloqueado_hasta && usuario.bloqueado_hasta.getTime() > Date.now()) {
      await registrarEventoSeguridad(this.bd, {
        ...evento,
        tipo: 'login_fallido',
        usuarioId: usuario.id,
        detalle: { motivo: 'bloqueado' },
      });
      throw CUENTA_BLOQUEADA();
    }

    const valida = await this.contrasenas.verificar(usuario?.password_hash, clave);
    if (!usuario || !valida || !usuario.activo) {
      await registrarEventoSeguridad(this.bd, {
        ...evento,
        tipo: 'login_fallido',
        usuarioId: usuario?.id ?? null,
      });
      if (usuario) {
        // Conteo basado en la ventana de 15 min: evita falsos bloqueos por intentos antiguos y lost updates.
        const fallosVentana = await this.fallosRecientes(nombreUsuario);
        const bloquear = fallosVentana >= MAX_FALLOS;
        await this.bd
          .updateTable('usuario')
          .set({
            intentos_fallidos: bloquear ? 0 : fallosVentana,
            bloqueado_hasta: bloquear ? new Date(Date.now() + BLOQUEO_MS) : usuario.bloqueado_hasta,
          })
          .where('id', '=', usuario.id)
          .execute();
        if (bloquear) {
          await registrarEventoSeguridad(this.bd, {
            ...evento,
            tipo: 'bloqueo',
            usuarioId: usuario.id,
          });
        }
      }
      throw CREDENCIALES_INVALIDAS();
    }

    await this.bd
      .updateTable('usuario')
      .set({ intentos_fallidos: 0, bloqueado_hasta: null, ultimo_acceso: new Date() })
      .where('id', '=', usuario.id)
      .execute();
    const renovacion = await this.tokens.crearSesion({
      usuarioId: usuario.id,
      rol: usuario.rol,
      dispositivoId: origen.dispositivoId,
      dispositivoSecreto: origen.dispositivoSecreto,
      ip: origen.ip,
      userAgent: origen.userAgent,
    });
    const acceso = await this.tokens.emitirAcceso({
      id: usuario.id,
      rol: usuario.rol,
      sesionId: renovacion.sesionId,
      ...(await this.vinculos(usuario.id)),
    });
    await registrarEventoSeguridad(this.bd, { ...evento, tipo: 'login_ok', usuarioId: usuario.id });
    return {
      tokenAcceso: acceso.token,
      expiraEn: acceso.expiraEn,
      renovacion: { token: renovacion.token, expiraEn: renovacion.expiraEn },
      usuario: {
        id: usuario.id,
        nombre: usuario.nombre_completo,
        rol: usuario.rol,
        debe_cambiar_clave: usuario.debe_cambiar_clave,
      },
      ...(renovacion.dispositivoSecreto
        ? { dispositivoSecreto: renovacion.dispositivoSecreto }
        : {}),
    };
  }

  async renovar(
    token: string,
    origen: Origen,
  ): Promise<{
    tokenAcceso: string;
    expiraEn: Date;
    renovacion: { token: string; expiraEn: Date };
  }> {
    const renovacion = await this.tokens.renovar(token, origen.ip);
    const usuario = await this.bd
      .selectFrom('usuario')
      .select(['id', 'rol', 'activo'])
      .where('id', '=', renovacion.usuarioId)
      .executeTakeFirstOrThrow();
    if (!usuario.activo) {
      await this.tokens.revocarFamiliaDe(renovacion.sesionId);
      throw new ErrorNegocio(401, 'NO_AUTENTICADO', 'La sesión no es válida o venció');
    }
    const acceso = await this.tokens.emitirAcceso({
      id: usuario.id,
      rol: usuario.rol,
      sesionId: renovacion.sesionId,
      ...(await this.vinculos(usuario.id)),
    });
    return {
      tokenAcceso: acceso.token,
      expiraEn: acceso.expiraEn,
      renovacion: { token: renovacion.token, expiraEn: renovacion.expiraEn },
    };
  }

  /** RF-014 y RN-18: autorización de un administrador. Devuelve su id. */
  async autorizarAdministrador(
    datos: { usuario: string; contrasena: string },
    origen: Origen & { solicitadoPor: string },
  ): Promise<string> {
    const admin = await this.autorizarUsuario(
      datos,
      origen,
      ['administrador'],
      'La autorización del administrador no es válida',
    );
    return admin.id;
  }

  /**
   * Usuario y contraseña de una persona activa y no bloqueada, con uno de los roles, digitados en el equipo de
   * quien pide la autorización. Un fallo cuenta para el bloqueo de ese usuario y queda registrado aunque la
   * operación se revierta.
   */
  async autorizarUsuario(
    datos: { usuario: string; contrasena: string },
    origen: Origen & { solicitadoPor: string },
    roles: readonly Rol[],
    mensaje: string,
  ): Promise<{ id: string; rol: Rol }> {
    const evento = {
      usuarioIntentado: datos.usuario,
      ip: origen.ip,
      userAgent: origen.userAgent,
    };
    const invalida = () => new ErrorNegocio(403, 'AUTORIZACION_INVALIDA', mensaje);
    if ((await this.fallosRecientes(datos.usuario)) >= MAX_FALLOS) {
      await registrarEventoSeguridad(this.bd, {
        ...evento,
        tipo: 'login_fallido',
        detalle: { motivo: 'bloqueado', autorizacion_para: origen.solicitadoPor },
      });
      throw invalida();
    }
    const quien = await this.bd
      .selectFrom('usuario')
      .select(['id', 'rol', 'activo', 'password_hash', 'bloqueado_hasta'])
      .where('usuario', '=', datos.usuario)
      .executeTakeFirst();
    const valida = await this.contrasenas.verificar(quien?.password_hash, datos.contrasena);
    const bloqueado = !!quien?.bloqueado_hasta && quien.bloqueado_hasta.getTime() > Date.now();
    if (!quien || !valida || !quien.activo || bloqueado || !roles.includes(quien.rol)) {
      await registrarEventoSeguridad(this.bd, {
        ...evento,
        tipo: 'login_fallido',
        usuarioId: quien?.id ?? null,
        detalle: { motivo: 'autorizacion', autorizacion_para: origen.solicitadoPor },
      });
      throw invalida();
    }
    await registrarEventoSeguridad(this.bd, {
      ...evento,
      tipo: 'autorizacion',
      usuarioId: quien.id,
      detalle: { autorizacion_para: origen.solicitadoPor },
    });
    return { id: quien.id, rol: quien.rol };
  }

  async salir(usuario: UsuarioSesion): Promise<void> {
    // Al salir, el celular deja de recibir los avisos push de ese usuario (T169).
    await this.bd
      .updateTable('suscripcion_push')
      .set({ activa: false })
      .where('usuario_id', '=', usuario.id)
      .where('activa', '=', true)
      .where('dispositivo_id', '=', (eb) =>
        eb.selectFrom('sesion').select('dispositivo_id').where('id', '=', usuario.sesionId),
      )
      .execute();
    await this.tokens.revocarFamiliaDe(usuario.sesionId, 'salir');
  }

  async cambiarClave(
    usuario: UsuarioSesion,
    actual: string,
    nueva: string,
    origen: Pick<Origen, 'ip' | 'userAgent'> = {},
  ): Promise<void> {
    const fila = await this.bd
      .selectFrom('usuario')
      .select(['usuario', 'password_hash'])
      .where('id', '=', usuario.id)
      .executeTakeFirstOrThrow();
    if (!(await this.contrasenas.verificar(fila.password_hash, actual))) {
      await registrarEventoSeguridad(this.bd, {
        tipo: 'login_fallido',
        usuarioId: usuario.id,
        usuarioIntentado: String(fila.usuario),
        ip: origen.ip ?? null,
        userAgent: origen.userAgent ?? null,
        detalle: { motivo: 'cambiar_clave' },
      });
      throw new ErrorNegocio(
        422,
        'CONTRASENA_ACTUAL_INCORRECTA',
        'La contraseña actual no es correcta',
      );
    }
    this.contrasenas.validarNueva(nueva);
    if (nueva === actual) {
      throw new ErrorNegocio(
        422,
        'CONTRASENA_DEBIL',
        'La contraseña nueva debe ser distinta de la actual',
      );
    }
    // Dentro de la transacción de la petición, para que la auditoría registre al usuario.
    await this.unidad.bd
      .updateTable('usuario')
      .set({
        password_hash: await this.contrasenas.hash(nueva),
        debe_cambiar_clave: false,
        actualizado_por: usuario.id,
      })
      .where('id', '=', usuario.id)
      .execute();
    // OWASP ASVS: revocar las demás sesiones activas al cambiar la contraseña.
    await this.tokens.revocarOtras(usuario.id, usuario.sesionId, 'seguridad', this.unidad.bd);
    await registrarEventoSeguridad(this.unidad.bd, {
      tipo: 'cambio_clave',
      usuarioId: usuario.id,
      usuarioIntentado: String(fila.usuario),
      ip: origen.ip ?? null,
      userAgent: origen.userAgent ?? null,
    });
  }

  async yo(usuario: UsuarioSesion) {
    const fila = await this.bd
      .selectFrom('usuario')
      .select(['id', 'usuario', 'nombre_completo', 'rol', 'debe_cambiar_clave'])
      .where('id', '=', usuario.id)
      .executeTakeFirstOrThrow();
    return {
      id: fila.id,
      usuario: fila.usuario,
      nombre: fila.nombre_completo,
      rol: fila.rol,
      debe_cambiar_clave: fila.debe_cambiar_clave,
      empleado_id: usuario.empleadoId,
      dueno_id: usuario.duenoId,
      permisos: permisosDeRol(fila.rol),
    };
  }
}
