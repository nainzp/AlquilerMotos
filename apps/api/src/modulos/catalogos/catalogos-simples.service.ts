// T071 · Catálogos de medios de pago, tipos de gasto, tipos de novedad y motivos de cambio de moto (RF-056). No se borran: solo
// se inactivan, para que los movimientos y los reportes históricos los sigan mostrando.
import { Injectable } from '@nestjs/common';
import type { ConsultaCatalogoSimple } from '@malibu/contratos';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { noEncontrado } from '../../comun/listados.js';

export type TablaCatalogo = 'medio_pago' | 'tipo_gasto' | 'tipo_novedad' | 'motivo_cambio_moto';

const NOMBRES: Record<TablaCatalogo, string> = {
  medio_pago: 'El medio de pago',
  tipo_gasto: 'El tipo de gasto',
  tipo_novedad: 'El tipo de novedad',
  motivo_cambio_moto: 'El motivo',
};

@Injectable()
export class CatalogosSimplesService {
  constructor(private readonly unidad: UnidadDeTrabajo) {}

  async listar<T>(tabla: TablaCatalogo, c: ConsultaCatalogoSimple): Promise<T[]> {
    let q = this.unidad.bd.selectFrom(tabla).selectAll();
    if (c.estado !== 'todos') q = q.where('activo', '=', c.estado === 'activos');
    q =
      tabla === 'medio_pago' ? q.orderBy('orden' as never).orderBy('nombre') : q.orderBy('nombre');
    return (await q.execute()) as T[];
  }

  async obtener<T>(tabla: TablaCatalogo, id: number): Promise<T> {
    const fila = await this.unidad.bd
      .selectFrom(tabla)
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst();
    if (!fila) throw noEncontrado(NOMBRES[tabla]);
    return fila as T;
  }

  async crear<T>(tabla: TablaCatalogo, datos: Record<string, unknown>): Promise<T> {
    const { id } = await this.unidad.bd
      .insertInto(tabla)
      .values(datos as never)
      .returning('id')
      .executeTakeFirstOrThrow();
    return this.obtener<T>(tabla, id);
  }

  async actualizar<T>(
    tabla: TablaCatalogo,
    id: number,
    cambios: Record<string, unknown>,
  ): Promise<T> {
    await this.obtener(tabla, id);
    if (Object.keys(cambios).length > 0) {
      await this.unidad.bd
        .updateTable(tabla)
        .set(cambios as never)
        .where('id', '=', id)
        .execute();
    }
    return this.obtener<T>(tabla, id);
  }
}
