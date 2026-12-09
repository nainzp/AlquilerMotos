// T068 · Dueños (RF-001, RF-005): alta, edición, inactivación (no con motos activas) y consulta. El
// número de cuenta sale enmascarado salvo para ADM y SEC; el dueño solo se ve a sí mismo.
import { Injectable } from '@nestjs/common';
import type {
  ConsultaCatalogo,
  DuenoCambios,
  DuenoEntrada,
  DuenoRespuesta,
  Paginado,
} from '@malibu/contratos';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { exigirAlcance, SIN_VINCULO } from '../../comun/alcance.js';
import { enmascararCuenta } from '../../comun/enmascarar.js';
import { ErrorNegocio } from '../../comun/errores.js';
import { contiene, desplazamiento, noEncontrado } from '../../comun/listados.js';
import type { Alcance } from '../../comun/permisos.js';
import type { UsuarioSesion } from '../../comun/sesion.js';

type Filtros = Pick<ConsultaCatalogo, 'busqueda' | 'estado'>;

@Injectable()
export class DuenosService {
  constructor(private readonly unidad: UnidadDeTrabajo) {}

  private base(usuario: UsuarioSesion, alcance: Alcance | undefined, f: Filtros) {
    let q = this.unidad.bd
      .selectFrom('dueno as d')
      .leftJoin('usuario as u', 'u.id', 'd.usuario_id');
    if (alcance === 'propio') q = q.where('d.id', '=', usuario.duenoId ?? SIN_VINCULO);
    if (f.estado !== 'todos') q = q.where('d.activo', '=', f.estado === 'activos');
    if (f.busqueda) {
      const patron = contiene(f.busqueda);
      q = q.where((eb) =>
        eb.or([
          eb('d.nombre_completo', 'ilike', patron),
          eb('d.numero_documento', 'ilike', patron),
        ]),
      );
    }
    return q;
  }

  private columnas() {
    return [
      'd.id',
      'd.nombre_completo',
      'd.tipo_documento',
      'd.numero_documento',
      'd.telefono',
      'd.email',
      'd.banco',
      'd.tipo_cuenta',
      'd.numero_cuenta',
      'd.usuario_id',
      'u.usuario',
      'd.activo',
    ] as const;
  }

  /** Arma la respuesta con sus motos y la cuenta enmascarada según el rol. */
  private async armar(
    usuario: UsuarioSesion,
    filas: Awaited<ReturnType<DuenosService['consultarFilas']>>,
  ): Promise<DuenoRespuesta[]> {
    const ids = filas.map((f) => f.id);
    const motos = ids.length
      ? await this.unidad.bd
          .selectFrom('moto')
          .select(['id', 'nombre', 'activo', 'dueno_id'])
          .where('dueno_id', 'in', ids)
          .orderBy('nombre')
          .execute()
      : [];
    return filas.map((f) => ({
      id: f.id,
      nombre_completo: f.nombre_completo,
      tipo_documento: f.tipo_documento as DuenoRespuesta['tipo_documento'],
      numero_documento: f.numero_documento,
      telefono: f.telefono,
      email: f.email,
      banco: f.banco,
      tipo_cuenta: f.tipo_cuenta as DuenoRespuesta['tipo_cuenta'],
      numero_cuenta: enmascararCuenta(f.numero_cuenta, usuario.rol),
      usuario_id: f.usuario_id,
      usuario: f.usuario,
      motos: motos
        .filter((m) => m.dueno_id === f.id)
        .map((m) => ({ id: m.id, nombre: m.nombre, activo: m.activo })),
      activo: f.activo,
    }));
  }

  private consultarFilas(
    usuario: UsuarioSesion,
    alcance: Alcance | undefined,
    f: Filtros,
    pagina?: { pagina: number; tamano: number },
  ) {
    let q = this.base(usuario, alcance, f).select(this.columnas()).orderBy('d.nombre_completo');
    if (pagina) q = q.limit(pagina.tamano).offset(desplazamiento(pagina.pagina, pagina.tamano));
    return q.execute();
  }

  async listar(
    usuario: UsuarioSesion,
    alcance: Alcance | undefined,
    c: ConsultaCatalogo,
  ): Promise<Paginado<DuenoRespuesta>> {
    const [filas, total] = await Promise.all([
      this.consultarFilas(usuario, alcance, c, c),
      this.base(usuario, alcance, c)
        .select((eb) => eb.fn.countAll<string>().as('n'))
        .executeTakeFirstOrThrow(),
    ]);
    return {
      datos: await this.armar(usuario, filas),
      total: Number(total.n),
      pagina: c.pagina,
      tamano: c.tamano,
    };
  }

  /** Todas las filas que cumplen los filtros (exportación). */
  async todos(usuario: UsuarioSesion, alcance: Alcance | undefined, f: Filtros) {
    return this.armar(usuario, await this.consultarFilas(usuario, alcance, f));
  }

  async obtener(
    usuario: UsuarioSesion,
    alcance: Alcance | undefined,
    id: string,
  ): Promise<DuenoRespuesta> {
    const fila = await this.base(usuario, undefined, { estado: 'todos' })
      .select(this.columnas())
      .where('d.id', '=', id)
      .executeTakeFirst();
    if (!fila) throw noEncontrado('El dueño');
    exigirAlcance(usuario, alcance, { duenoId: fila.id });
    return (await this.armar(usuario, [fila]))[0]!;
  }

  async crear(usuario: UsuarioSesion, e: DuenoEntrada): Promise<DuenoRespuesta> {
    const { id } = await this.unidad.bd
      .insertInto('dueno')
      .values({ ...e, creado_por: usuario.id, actualizado_por: usuario.id })
      .returning('id')
      .executeTakeFirstOrThrow();
    return this.obtener(usuario, 'todo', id);
  }

  async actualizar(usuario: UsuarioSesion, id: string, c: DuenoCambios): Promise<DuenoRespuesta> {
    const { activo, ...campos } = c;
    await this.obtener(usuario, 'todo', id);
    if (activo === false) await this.exigirSinMotosActivas(id);
    const cambios = { ...campos, ...(activo === undefined ? {} : { activo }) };
    if (Object.keys(cambios).length > 0) {
      await this.unidad.bd
        .updateTable('dueno')
        .set({ ...cambios, actualizado_por: usuario.id })
        .where('id', '=', id)
        .execute();
    }
    return this.obtener(usuario, 'todo', id);
  }

  inactivar(usuario: UsuarioSesion, id: string): Promise<DuenoRespuesta> {
    return this.actualizar(usuario, id, { activo: false });
  }

  /** RF-001: no se inactiva un dueño con motos activas; se listan las que hay que reasignar. */
  private async exigirSinMotosActivas(duenoId: string): Promise<void> {
    const motos = await this.unidad.bd
      .selectFrom('moto')
      .select('nombre')
      .where('dueno_id', '=', duenoId)
      .where('activo', '=', true)
      .orderBy('nombre')
      .execute();
    if (motos.length > 0) {
      throw new ErrorNegocio(
        422,
        'DUENO_CON_MOTOS_ACTIVAS',
        `Reasigne o inactive primero sus motos activas: ${motos.map((m) => m.nombre).join(', ')}`,
        motos.map((m) => ({ campo: 'moto', mensaje: m.nombre })),
      );
    }
  }
}
