// T074 · Usuarios (RF-057, RF-061): alta con contraseña temporal de un solo uso, vínculo con su
// empleado o dueño, al menos un administrador activo, cambio de rol registrado, restablecimiento que
// revoca todas las sesiones y desbloqueo tras los intentos fallidos.
import { randomInt } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type {
  ConsultaUsuarios,
  Paginado,
  Rol,
  UsuarioCambios,
  UsuarioCreado,
  UsuarioEntrada,
  UsuarioRespuesta,
} from '@malibu/contratos';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { ErrorNegocio } from '../../comun/errores.js';
import { contiene, desplazamiento, iso, noEncontrado } from '../../comun/listados.js';
import { registrarEventoSeguridad } from '../../comun/permisos.guard.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { ContrasenasService } from '../auth/contrasenas.service.js';
import { ROLES_PLAYA } from '../auth/pin.service.js';
import { TokensService } from '../auth/tokens.service.js';

type Filtros = Pick<ConsultaUsuarios, 'busqueda' | 'rol' | 'estado'> & { id?: string };
interface Vinculo {
  empleado_id?: string | null;
  dueno_id?: string | null;
}

/** Contraseña temporal legible: 14 caracteres sin ambigüedades (0/O, 1/l/I). */
export function contrasenaTemporal(): string {
  const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  return Array.from({ length: 14 }, () => alfabeto[randomInt(alfabeto.length)]).join('');
}

@Injectable()
export class UsuariosService {
  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly contrasenas: ContrasenasService,
    private readonly tokens: TokensService,
  ) {}

  private base(f: Filtros) {
    let q = this.unidad.bd
      .selectFrom('usuario as u')
      .leftJoin('empleado as e', 'e.usuario_id', 'u.id')
      .leftJoin('dueno as d', 'd.usuario_id', 'u.id');
    if (f.id) q = q.where('u.id', '=', f.id);
    if (f.rol) q = q.where('u.rol', '=', f.rol);
    if (f.estado !== 'todos') q = q.where('u.activo', '=', f.estado === 'activos');
    if (f.busqueda) {
      const patron = contiene(f.busqueda);
      q = q.where((eb) =>
        eb.or([eb('u.usuario', 'ilike', patron), eb('u.nombre_completo', 'ilike', patron)]),
      );
    }
    return q;
  }

  private async filas(
    f: Filtros,
    pagina?: { pagina: number; tamano: number },
  ): Promise<UsuarioRespuesta[]> {
    let q = this.base(f)
      .select([
        'u.id',
        'u.usuario',
        'u.nombre_completo',
        'u.rol',
        'u.email',
        'u.telefono',
        'u.ultimo_acceso',
        'u.debe_cambiar_clave',
        'u.pin_hash',
        'u.activo',
        'u.bloqueado_hasta',
        'e.id as empleado_id',
        'e.nombre_completo as empleado',
        'd.id as dueno_id',
        'd.nombre_completo as dueno',
      ])
      .orderBy('u.usuario');
    if (pagina) q = q.limit(pagina.tamano).offset(desplazamiento(pagina.pagina, pagina.tamano));
    const ahora = Date.now();
    return (await q.execute()).map((u) => ({
      id: u.id,
      usuario: String(u.usuario),
      nombre_completo: u.nombre_completo,
      rol: u.rol,
      email: u.email === null ? null : String(u.email),
      telefono: u.telefono,
      vinculo: u.empleado_id
        ? { tipo: 'empleado' as const, id: u.empleado_id, nombre: u.empleado! }
        : u.dueno_id
          ? { tipo: 'dueno' as const, id: u.dueno_id, nombre: u.dueno! }
          : null,
      ultimo_acceso: iso(u.ultimo_acceso),
      debe_cambiar_clave: u.debe_cambiar_clave,
      tiene_pin: u.pin_hash !== null,
      activo: u.activo,
      estado: !u.activo
        ? 'inactivo'
        : u.bloqueado_hasta && u.bloqueado_hasta.getTime() > ahora
          ? 'bloqueado'
          : 'activo',
    }));
  }

  async listar(c: ConsultaUsuarios): Promise<Paginado<UsuarioRespuesta>> {
    const [datos, total] = await Promise.all([
      this.filas(c, c),
      this.base(c)
        .select((eb) => eb.fn.countAll<string>().as('n'))
        .executeTakeFirstOrThrow(),
    ]);
    return { datos, total: Number(total.n), pagina: c.pagina, tamano: c.tamano };
  }

  async obtener(id: string): Promise<UsuarioRespuesta> {
    const [u] = await this.filas({ estado: 'todos', id });
    if (!u) throw noEncontrado('El usuario');
    return u;
  }

  /**
   * Valida el vínculo para el rol: el dueño exige su ficha de dueño; un rol de playa admite la ficha
   * de un empleado con el mismo cargo; los roles de oficina no llevan vínculo.
   */
  private async validarVinculo(rol: Rol, v: Vinculo, usuarioId: string | null): Promise<void> {
    const bd = this.unidad.bd;
    if (rol === 'dueno' && !v.dueno_id) {
      throw new ErrorNegocio(
        422,
        'VINCULO_REQUERIDO',
        'El rol dueño exige vincular su ficha de dueño',
        [{ campo: 'dueno_id', mensaje: 'Seleccione el dueño' }],
      );
    }
    if (v.dueno_id && rol !== 'dueno') {
      throw new ErrorNegocio(422, 'VINCULO_INVALIDO', 'Solo el rol dueño se vincula a un dueño');
    }
    if (v.empleado_id && !ROLES_PLAYA.includes(rol)) {
      throw new ErrorNegocio(
        422,
        'VINCULO_INVALIDO',
        'Solo los roles de playa se vinculan a un empleado',
      );
    }
    if (v.dueno_id) {
      const d = await bd
        .selectFrom('dueno')
        .select(['usuario_id', 'activo'])
        .where('id', '=', v.dueno_id)
        .executeTakeFirst();
      if (!d) throw new ErrorNegocio(422, 'DUENO_INEXISTENTE', 'El dueño indicado no existe');
      if (d.usuario_id && d.usuario_id !== usuarioId) {
        throw new ErrorNegocio(
          422,
          'USUARIO_YA_VINCULADO',
          'El dueño ya tiene un usuario de consulta',
        );
      }
    }
    if (v.empleado_id) {
      const e = await bd
        .selectFrom('empleado')
        .select(['usuario_id', 'cargo'])
        .where('id', '=', v.empleado_id)
        .executeTakeFirst();
      if (!e) throw new ErrorNegocio(422, 'EMPLEADO_INEXISTENTE', 'El empleado indicado no existe');
      if (e.cargo !== rol) {
        throw new ErrorNegocio(
          422,
          'ROL_NO_COINCIDE',
          'El cargo del empleado no coincide con el rol',
        );
      }
      if (e.usuario_id && e.usuario_id !== usuarioId) {
        throw new ErrorNegocio(422, 'USUARIO_YA_VINCULADO', 'El empleado ya tiene un usuario');
      }
    }
  }

  /** Deja el vínculo del usuario en las fichas de empleado y dueño. */
  private async vincular(usuarioId: string, v: Vinculo, actor: string): Promise<void> {
    const bd = this.unidad.bd;
    await bd
      .updateTable('empleado')
      .set({ usuario_id: null, actualizado_por: actor })
      .where('usuario_id', '=', usuarioId)
      .where('id', '<>', v.empleado_id ?? '00000000-0000-0000-0000-000000000000')
      .execute();
    await bd
      .updateTable('dueno')
      .set({ usuario_id: null, actualizado_por: actor })
      .where('usuario_id', '=', usuarioId)
      .where('id', '<>', v.dueno_id ?? '00000000-0000-0000-0000-000000000000')
      .execute();
    if (v.empleado_id) {
      await bd
        .updateTable('empleado')
        .set({ usuario_id: usuarioId, actualizado_por: actor })
        .where('id', '=', v.empleado_id)
        .execute();
    }
    if (v.dueno_id) {
      await bd
        .updateTable('dueno')
        .set({ usuario_id: usuarioId, actualizado_por: actor })
        .where('id', '=', v.dueno_id)
        .execute();
    }
  }

  async crear(actor: UsuarioSesion, e: UsuarioEntrada): Promise<UsuarioCreado> {
    const { empleado_id, dueno_id, ...campos } = e;
    await this.validarVinculo(e.rol, { empleado_id, dueno_id }, null);
    const temporal = contrasenaTemporal();
    const { id } = await this.unidad.bd
      .insertInto('usuario')
      .values({
        ...campos,
        password_hash: await this.contrasenas.hash(temporal),
        debe_cambiar_clave: true,
        creado_por: actor.id,
        actualizado_por: actor.id,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await this.vincular(id, { empleado_id, dueno_id }, actor.id);
    return { usuario: await this.obtener(id), contrasena_temporal: temporal };
  }

  /** Al menos un administrador activo (RF-057): no se inactiva ni cambia de rol el último. */
  private async exigirOtroAdministrador(id: string): Promise<void> {
    const otro = await this.unidad.bd
      .selectFrom('usuario')
      .select('id')
      .where('rol', '=', 'administrador')
      .where('activo', '=', true)
      .where('id', '<>', id)
      .executeTakeFirst();
    if (!otro) {
      throw new ErrorNegocio(
        422,
        'ULTIMO_ADMINISTRADOR',
        'Debe quedar al menos un administrador activo',
      );
    }
  }

  async actualizar(actor: UsuarioSesion, id: string, c: UsuarioCambios): Promise<UsuarioRespuesta> {
    const actual = await this.obtener(id);
    const { empleado_id, dueno_id, ...campos } = c;
    const rol = c.rol ?? actual.rol;
    const pierdeAdmin =
      actual.rol === 'administrador' &&
      actual.activo &&
      (c.activo === false || rol !== 'administrador');
    if (pierdeAdmin) await this.exigirOtroAdministrador(id);

    const cambiaVinculo =
      empleado_id !== undefined || dueno_id !== undefined || c.rol !== undefined;
    const vinculo: Vinculo = {
      empleado_id:
        empleado_id !== undefined
          ? empleado_id
          : actual.vinculo?.tipo === 'empleado'
            ? actual.vinculo.id
            : null,
      dueno_id:
        dueno_id !== undefined
          ? dueno_id
          : actual.vinculo?.tipo === 'dueno'
            ? actual.vinculo.id
            : null,
    };
    if (cambiaVinculo) await this.validarVinculo(rol, vinculo, id);

    if (Object.keys(campos).length > 0) {
      await this.unidad.bd
        .updateTable('usuario')
        .set({ ...campos, actualizado_por: actor.id })
        .where('id', '=', id)
        .execute();
    }
    if (cambiaVinculo) await this.vincular(id, vinculo, actor.id);

    if (c.rol !== undefined && c.rol !== actual.rol) {
      await registrarEventoSeguridad(this.unidad.bd, {
        tipo: 'cambio_rol',
        usuarioId: id,
        detalle: { antes: actual.rol, despues: c.rol, por: actor.id },
      });
    }
    // Cambio de rol, de vínculo (dueno_id/empleado_id) o inactivación cierran todas sus sesiones.
    if ((c.rol !== undefined && c.rol !== actual.rol) || c.activo === false || cambiaVinculo) {
      await this.tokens.revocarTodas(id, 'usuario_actualizado', this.unidad.bd);
    }
    if (c.activo === false) {
      await this.unidad.bd
        .updateTable('suscripcion_push')
        .set({ activa: false })
        .where('usuario_id', '=', id)
        .where('activa', '=', true)
        .execute();
    }
    return this.obtener(id);
  }

  async restablecerClave(
    actor: UsuarioSesion,
    id: string,
  ): Promise<{ contrasena_temporal: string }> {
    await this.obtener(id);
    const temporal = contrasenaTemporal();
    await this.unidad.bd
      .updateTable('usuario')
      .set({
        password_hash: await this.contrasenas.hash(temporal),
        pin_hash: null,
        debe_cambiar_clave: true,
        intentos_fallidos: 0,
        bloqueado_hasta: null,
        actualizado_por: actor.id,
      })
      .where('id', '=', id)
      .execute();
    await this.tokens.revocarTodas(id, 'seguridad', this.unidad.bd);
    await registrarEventoSeguridad(this.unidad.bd, {
      tipo: 'restablecer_clave',
      usuarioId: id,
      detalle: { por: actor.id },
    });
    return { contrasena_temporal: temporal };
  }

  async cerrarSesiones(actor: UsuarioSesion, id: string): Promise<void> {
    await this.obtener(id);
    await this.tokens.revocarTodas(id, 'seguridad', this.unidad.bd);
    await registrarEventoSeguridad(this.unidad.bd, {
      tipo: 'cierre_sesiones',
      usuarioId: id,
      detalle: { por: actor.id },
    });
  }

  async desbloquear(actor: UsuarioSesion, id: string): Promise<void> {
    const u = await this.obtener(id);
    await this.unidad.bd
      .updateTable('usuario')
      .set({ intentos_fallidos: 0, bloqueado_hasta: null, actualizado_por: actor.id })
      .where('id', '=', id)
      .execute();
    // El evento con el nombre de usuario anula los fallos anteriores en la ventana de bloqueo.
    await registrarEventoSeguridad(this.unidad.bd, {
      tipo: 'desbloqueo',
      usuarioId: id,
      usuarioIntentado: u.usuario,
      detalle: { por: actor.id },
    });
  }
}
