// T051 · Snapshot de parámetros vigente para una fecha local (RN-21, data-model.md §6): parámetros,
// planes activos, tramos de la planillera y porcentaje de la empresa de cada moto activa. Se congela
// en jornada.parametros_snapshot al abrir la jornada.
import { Injectable } from '@nestjs/common';
import { type Expression, type SqlBool, sql } from 'kysely';
import { SnapshotJornada } from '@malibu/contratos';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { ErrorNegocio } from '../../comun/errores.js';

/** Parámetros cuyo valor es un monto o porcentaje: se conservan como texto decimal exacto. */
export const DECIMALES: ReadonlySet<string> = new Set([
  'empresa.porcentaje',
  'motorista.porcentaje',
  'mantenimiento.porcentaje',
  'tarifa.valor_minuto',
  'gasolina.precio_fijo_galon',
  'dron.porcentaje_empresa',
  'planillera.valor_hora_adicional',
  'planillera.reparto_multiplo',
  'caja.tolerancia',
  'almuerzo.valor_motorista',
]);

/** Vigente en la fecha: [vigente_desde, vigente_hasta). */
function vigenteEn(fecha: string): Expression<SqlBool> {
  return sql<SqlBool>`vigente_desde <= ${fecha}::date AND (vigente_hasta IS NULL OR vigente_hasta > ${fecha}::date)`;
}

@Injectable()
export class SnapshotService {
  constructor(private readonly unidad: UnidadDeTrabajo) {}

  async vigente(fecha: string): Promise<SnapshotJornada> {
    const bd = this.unidad.bd;
    const [parametros, planes, tramos, motos] = await Promise.all([
      bd
        .selectFrom('parametro')
        .select(['clave', sql<string>`valor::text`.as('valor')])
        .where(vigenteEn(fecha))
        .execute(),
      bd
        .selectFrom('plan_tarifa')
        .select(['id', 'nombre', 'minutos', 'valor'])
        .where('activo', '=', true)
        .where(vigenteEn(fecha))
        .orderBy('minutos')
        .execute(),
      bd
        .selectFrom('tramo_pago_planillera')
        .select(['minutos_desde', 'minutos_hasta', 'valor'])
        .where(vigenteEn(fecha))
        .orderBy('minutos_desde')
        .execute(),
      bd
        .selectFrom('moto')
        .select(['id', 'porcentaje_empresa'])
        .where('activo', '=', true)
        .execute(),
    ]);

    const valores: Record<string, unknown> = {};
    for (const p of parametros) {
      valores[p.clave] = DECIMALES.has(p.clave) ? p.valor : JSON.parse(p.valor);
    }
    const global = valores['empresa.porcentaje'];
    const resultado = SnapshotJornada.safeParse({
      fecha,
      parametros: valores,
      planes: planes.map((p) => ({
        id: p.id,
        nombre: p.nombre,
        minutos: p.minutos,
        valor: p.valor,
      })),
      tramos_planillera: tramos.map((t) => ({
        desde: t.minutos_desde,
        hasta: t.minutos_hasta,
        valor: t.valor,
      })),
      porcentaje_empresa_por_moto: Object.fromEntries(
        motos.map((m) => [m.id, m.porcentaje_empresa ?? global]),
      ),
    });
    if (!resultado.success) {
      throw new ErrorNegocio(
        422,
        'CONFIGURACION_INCOMPLETA',
        `La configuración vigente el ${fecha} está incompleta o no es válida`,
        resultado.error.issues.map((i) => ({ campo: i.path.join('.'), mensaje: i.message })),
      );
    }
    return resultado.data;
  }
}
