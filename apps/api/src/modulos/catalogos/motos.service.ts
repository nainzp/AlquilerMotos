// T069 · Flota (RF-002, RF-003, RF-005): nombre canónico único, dueño activo, inactivación (no con la
// moto en el agua) y consulta; el dueño solo ve sus motos.
import { Injectable } from '@nestjs/common';
import type {
  ConsultaMotos,
  MotoCambios,
  MotoEntrada,
  MotoRespuesta,
  Paginado,
} from '@malibu/contratos';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { exigirAlcance, SIN_VINCULO } from '../../comun/alcance.js';
import { ErrorNegocio } from '../../comun/errores.js';
import { contiene, desplazamiento, noEncontrado } from '../../comun/listados.js';
import type { Alcance } from '../../comun/permisos.js';
import type { UsuarioSesion } from '../../comun/sesion.js';

type Filtros = Pick<ConsultaMotos, 'busqueda' | 'estado' | 'dueno_id'> & { id?: string };

@Injectable()
export class MotosService {
  constructor(private readonly unidad: UnidadDeTrabajo) {}

  private base(usuario: UsuarioSesion, alcance: Alcance | undefined, f: Filtros) {
    let q = this.unidad.bd.selectFrom('moto as m').innerJoin('dueno as d', 'd.id', 'm.dueno_id');
    if (alcance === 'propio') q = q.where('m.dueno_id', '=', usuario.duenoId ?? SIN_VINCULO);
    if (f.id) q = q.where('m.id', '=', f.id);
    if (f.dueno_id) q = q.where('m.dueno_id', '=', f.dueno_id);
    if (f.estado !== 'todos') q = q.where('m.activo', '=', f.estado === 'activos');
    if (f.busqueda) {
      const patron = contiene(f.busqueda);
      q = q.where((eb) =>
        eb.or([
          eb('m.nombre', 'ilike', patron),
          eb('m.codigo', 'ilike', patron),
          eb('m.matricula', 'ilike', patron),
          eb('d.nombre_completo', 'ilike', patron),
        ]),
      );
    }
    return q;
  }

  private filas(
    usuario: UsuarioSesion,
    alcance: Alcance | undefined,
    f: Filtros,
    pagina?: { pagina: number; tamano: number },
  ) {
    let q = this.base(usuario, alcance, f)
      .select((eb) => [
        'm.id',
        'm.nombre',
        'm.codigo',
        'm.dueno_id',
        'd.nombre_completo as dueno',
        'm.matricula',
        'm.marca',
        'm.modelo',
        'm.anio',
        'm.capacidad_tanque_gal',
        'm.horometro',
        'm.porcentaje_empresa',
        'm.notas',
        'm.activo',
        // Estado en la jornada en curso (la más reciente sin cerrar), si la moto está en ella.
        eb
          .selectFrom('jornada_moto as jm')
          .innerJoin('jornada as j', 'j.id', 'jm.jornada_id')
          .select('jm.estado')
          .whereRef('jm.moto_id', '=', 'm.id')
          .where('j.estado', '<>', 'cerrada')
          .orderBy('j.fecha', 'desc')
          .limit(1)
          .as('estado_jornada'),
      ])
      .orderBy('m.nombre');
    if (pagina) q = q.limit(pagina.tamano).offset(desplazamiento(pagina.pagina, pagina.tamano));
    return q.execute();
  }

  private static armar(f: Awaited<ReturnType<MotosService['filas']>>[number]): MotoRespuesta {
    return { ...f, nombre: String(f.nombre), estado_jornada: f.estado_jornada ?? null };
  }

  async listar(
    usuario: UsuarioSesion,
    alcance: Alcance | undefined,
    c: ConsultaMotos,
  ): Promise<Paginado<MotoRespuesta>> {
    const [filas, total] = await Promise.all([
      this.filas(usuario, alcance, c, c),
      this.base(usuario, alcance, c)
        .select((eb) => eb.fn.countAll<string>().as('n'))
        .executeTakeFirstOrThrow(),
    ]);
    return {
      datos: filas.map(MotosService.armar),
      total: Number(total.n),
      pagina: c.pagina,
      tamano: c.tamano,
    };
  }

  async todas(usuario: UsuarioSesion, alcance: Alcance | undefined, f: Filtros) {
    return (await this.filas(usuario, alcance, f)).map(MotosService.armar);
  }

  async obtener(
    usuario: UsuarioSesion,
    alcance: Alcance | undefined,
    id: string,
  ): Promise<MotoRespuesta> {
    const [moto] = await this.filas(usuario, undefined, { estado: 'todos', id });
    if (!moto) throw noEncontrado('La moto');
    exigirAlcance(usuario, alcance, { duenoId: moto.dueno_id });
    return MotosService.armar(moto);
  }

  private async exigirDuenoActivo(duenoId: string): Promise<void> {
    const dueno = await this.unidad.bd
      .selectFrom('dueno')
      .select('activo')
      .where('id', '=', duenoId)
      .executeTakeFirst();
    if (!dueno) throw new ErrorNegocio(422, 'DUENO_INEXISTENTE', 'El dueño indicado no existe');
    if (!dueno.activo) {
      throw new ErrorNegocio(422, 'DUENO_INACTIVO', 'La moto debe pertenecer a un dueño activo');
    }
  }

  async crear(usuario: UsuarioSesion, e: MotoEntrada): Promise<MotoRespuesta> {
    await this.exigirDuenoActivo(e.dueno_id);
    const { id } = await this.unidad.bd
      .insertInto('moto')
      .values({ ...e, creado_por: usuario.id, actualizado_por: usuario.id })
      .returning('id')
      .executeTakeFirstOrThrow();
    return this.obtener(usuario, 'todo', id);
  }

  async actualizar(usuario: UsuarioSesion, id: string, c: MotoCambios): Promise<MotoRespuesta> {
    await this.obtener(usuario, 'todo', id);
    if (c.dueno_id) await this.exigirDuenoActivo(c.dueno_id);
    if (c.activo === false) await this.exigirFueraDelAgua(id);
    if (Object.keys(c).length > 0) {
      await this.unidad.bd
        .updateTable('moto')
        .set({ ...c, actualizado_por: usuario.id })
        .where('id', '=', id)
        .execute();
    }
    return this.obtener(usuario, 'todo', id);
  }

  inactivar(usuario: UsuarioSesion, id: string): Promise<MotoRespuesta> {
    return this.actualizar(usuario, id, { activo: false });
  }

  /** RF-003: una moto en el agua (o tanqueando) no sale de la operación hasta registrar la llegada. */
  private async exigirFueraDelAgua(motoId: string): Promise<void> {
    const enUso = await this.unidad.bd
      .selectFrom('jornada_moto as jm')
      .innerJoin('jornada as j', 'j.id', 'jm.jornada_id')
      .select('jm.id')
      .where('jm.moto_id', '=', motoId)
      .where('j.estado', '<>', 'cerrada')
      .where('jm.estado', 'in', ['en_agua', 'tanqueando'])
      .executeTakeFirst();
    const servicio = await this.unidad.bd
      .selectFrom('servicio')
      .select('id')
      .where('moto_id', '=', motoId)
      .where('estado', '=', 'en_agua')
      .executeTakeFirst();
    if (enUso || servicio) {
      throw new ErrorNegocio(
        422,
        'MOTO_EN_AGUA',
        'La moto está en el agua: registre la llegada antes de sacarla de la operación',
      );
    }
  }
}
