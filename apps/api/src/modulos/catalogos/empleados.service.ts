// T070 · Personal (RF-004): documento único, vínculo con un usuario cuyo rol coincide con el cargo y
// sin inactivar a quien está asignado a una jornada abierta. La cuenta sale enmascarada salvo para ADM
// y SEC.
import { Injectable } from '@nestjs/common';
import type {
  ConsultaEmpleados,
  EmpleadoCambios,
  EmpleadoEntrada,
  EmpleadoRespuesta,
  Paginado,
} from '@malibu/contratos';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { enmascararCuenta } from '../../comun/enmascarar.js';
import { ErrorNegocio } from '../../comun/errores.js';
import { contiene, desplazamiento, noEncontrado } from '../../comun/listados.js';
import type { UsuarioSesion } from '../../comun/sesion.js';

type Filtros = Pick<ConsultaEmpleados, 'busqueda' | 'estado' | 'cargo'> & { id?: string };
type Cargo = EmpleadoRespuesta['cargo'];

const NOMBRE_ROL: Record<string, string> = {
  administrador: 'administrador',
  secretaria: 'secretaria',
  jefe_playa: 'jefe de playa',
  planillero: 'planillero(a)',
  motorista: 'motorista',
  vendedor: 'vendedor',
  dueno: 'dueño',
};

@Injectable()
export class EmpleadosService {
  constructor(private readonly unidad: UnidadDeTrabajo) {}

  private base(f: Filtros) {
    let q = this.unidad.bd
      .selectFrom('empleado as e')
      .leftJoin('usuario as u', 'u.id', 'e.usuario_id');
    if (f.id) q = q.where('e.id', '=', f.id);
    if (f.cargo) q = q.where('e.cargo', '=', f.cargo);
    if (f.estado !== 'todos') q = q.where('e.activo', '=', f.estado === 'activos');
    if (f.busqueda) {
      const patron = contiene(f.busqueda);
      q = q.where((eb) =>
        eb.or([
          eb('e.nombre_completo', 'ilike', patron),
          eb('e.numero_documento', 'ilike', patron),
        ]),
      );
    }
    return q;
  }

  private async filas(
    usuario: UsuarioSesion,
    f: Filtros,
    pagina?: { pagina: number; tamano: number },
  ): Promise<EmpleadoRespuesta[]> {
    let q = this.base(f)
      .select([
        'e.id',
        'e.nombre_completo',
        'e.tipo_documento',
        'e.numero_documento',
        'e.telefono',
        'e.cargo',
        'e.banco',
        'e.tipo_cuenta',
        'e.numero_cuenta',
        'e.usuario_id',
        'u.usuario',
        'e.activo',
      ])
      .orderBy('e.nombre_completo');
    if (pagina) q = q.limit(pagina.tamano).offset(desplazamiento(pagina.pagina, pagina.tamano));
    return (await q.execute()).map((e) => ({
      ...e,
      tipo_documento: e.tipo_documento as EmpleadoRespuesta['tipo_documento'],
      tipo_cuenta: e.tipo_cuenta as EmpleadoRespuesta['tipo_cuenta'],
      usuario: e.usuario === null ? null : String(e.usuario),
      numero_cuenta: enmascararCuenta(e.numero_cuenta, usuario.rol),
    }));
  }

  async listar(usuario: UsuarioSesion, c: ConsultaEmpleados): Promise<Paginado<EmpleadoRespuesta>> {
    const [datos, total] = await Promise.all([
      this.filas(usuario, c, c),
      this.base(c)
        .select((eb) => eb.fn.countAll<string>().as('n'))
        .executeTakeFirstOrThrow(),
    ]);
    return { datos, total: Number(total.n), pagina: c.pagina, tamano: c.tamano };
  }

  todos(usuario: UsuarioSesion, f: Filtros): Promise<EmpleadoRespuesta[]> {
    return this.filas(usuario, f);
  }

  async obtener(usuario: UsuarioSesion, id: string): Promise<EmpleadoRespuesta> {
    const [empleado] = await this.filas(usuario, { estado: 'todos', id });
    if (!empleado) throw noEncontrado('El empleado');
    return empleado;
  }

  /** El usuario vinculado existe, su rol coincide con el cargo y no está vinculado a un dueño. */
  private async exigirVinculo(usuarioId: string, cargo: Cargo): Promise<void> {
    const u = await this.unidad.bd
      .selectFrom('usuario as u')
      .leftJoin('dueno as d', 'd.usuario_id', 'u.id')
      .select(['u.rol', 'd.id as dueno_id'])
      .where('u.id', '=', usuarioId)
      .executeTakeFirst();
    if (!u) throw new ErrorNegocio(422, 'USUARIO_INEXISTENTE', 'El usuario indicado no existe');
    if (u.rol !== cargo) {
      throw new ErrorNegocio(
        422,
        'ROL_NO_COINCIDE',
        `El rol del usuario (${NOMBRE_ROL[u.rol]}) no coincide con el cargo (${NOMBRE_ROL[cargo]})`,
      );
    }
    if (u.dueno_id) {
      throw new ErrorNegocio(
        422,
        'USUARIO_YA_VINCULADO',
        'El usuario ya está vinculado a un dueño',
      );
    }
  }

  async crear(usuario: UsuarioSesion, e: EmpleadoEntrada): Promise<EmpleadoRespuesta> {
    if (e.usuario_id) await this.exigirVinculo(e.usuario_id, e.cargo);
    const { id } = await this.unidad.bd
      .insertInto('empleado')
      .values({ ...e, creado_por: usuario.id, actualizado_por: usuario.id })
      .returning('id')
      .executeTakeFirstOrThrow();
    return this.obtener(usuario, id);
  }

  async actualizar(
    usuario: UsuarioSesion,
    id: string,
    c: EmpleadoCambios,
  ): Promise<EmpleadoRespuesta> {
    const actual = await this.unidad.bd
      .selectFrom('empleado')
      .select(['cargo', 'usuario_id'])
      .where('id', '=', id)
      .executeTakeFirst();
    if (!actual) throw noEncontrado('El empleado');
    const cargo = c.cargo ?? actual.cargo;
    const usuarioId = c.usuario_id === undefined ? actual.usuario_id : c.usuario_id;
    if (usuarioId && (c.usuario_id !== undefined || c.cargo !== undefined)) {
      await this.exigirVinculo(usuarioId, cargo);
    }
    if (c.activo === false) await this.exigirFueraDeJornada(id);
    if (Object.keys(c).length > 0) {
      await this.unidad.bd
        .updateTable('empleado')
        .set({ ...c, actualizado_por: usuario.id })
        .where('id', '=', id)
        .execute();
    }
    return this.obtener(usuario, id);
  }

  inactivar(usuario: UsuarioSesion, id: string): Promise<EmpleadoRespuesta> {
    return this.actualizar(usuario, id, { activo: false });
  }

  /** RF-004: no se inactiva a quien está asignado a una jornada sin cerrar. */
  private async exigirFueraDeJornada(empleadoId: string): Promise<void> {
    const bd = this.unidad.bd;
    const [moto, planillera, motorista] = await Promise.all([
      bd
        .selectFrom('jornada_moto as jm')
        .innerJoin('jornada as j', 'j.id', 'jm.jornada_id')
        .select('j.fecha')
        .where('jm.motorista_id', '=', empleadoId)
        .where('j.estado', '<>', 'cerrada')
        .executeTakeFirst(),
      bd
        .selectFrom('jornada')
        .select('fecha')
        .where('planillero_id', '=', empleadoId)
        .where('estado', '<>', 'cerrada')
        .executeTakeFirst(),
      bd
        .selectFrom('jornada_motorista as jmo')
        .innerJoin('jornada as j', 'j.id', 'jmo.jornada_id')
        .select('j.fecha')
        .where('jmo.empleado_id', '=', empleadoId)
        .where('jmo.en_turno', '=', true)
        .where('j.estado', '<>', 'cerrada')
        .executeTakeFirst(),
    ]);
    if (moto || planillera || motorista) {
      throw new ErrorNegocio(
        422,
        'EMPLEADO_EN_JORNADA',
        'El empleado está asignado a una jornada abierta: retírelo de la jornada antes de inactivarlo',
      );
    }
  }
}
