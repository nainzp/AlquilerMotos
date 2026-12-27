// T163 · Consulta del dueño (RF-051, D-01 y D-02): el mes de sus motos y la liquidación de un día. Todo
// sale filtrado por su `dueno_id`; pedir algo ajeno responde 403 y queda registrado.
import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { DiaDueno, LiquidacionDueno, ResumenDueno } from '@malibu/contratos';
import { Decimal, aTexto } from '@malibu/dominio';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { SIN_VINCULO } from '../../comun/alcance.js';
import { ErrorAcceso, ErrorNegocio } from '../../comun/errores.js';
import { fechaLocal } from '../../comun/fecha.js';
import { iso } from '../../comun/listados.js';
import { exigirAlcanceDe } from '../../comun/registros.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { CONFIG, type Configuracion } from '../../config.js';
import { jornadaPorId } from '../jornadas/jornada-actual.js';
import { LiquidacionService } from '../liquidacion/liquidacion.service.js';
import { monto } from '../liquidacion/lineas.js';

const AJENA = () => new ErrorAcceso('FUERA_DE_ALCANCE', 'Solo puede consultar sus propias motos');

@Injectable()
export class DuenoService {
  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly liquidacion: LiquidacionService,
    @Inject(CONFIG) private readonly config: Configuracion,
  ) {}

  private motos(duenoId: string) {
    return this.unidad.bd
      .selectFrom('moto')
      .select(['id', sql<string>`nombre::text`.as('nombre')])
      .where('dueno_id', '=', duenoId)
      .orderBy('nombre')
      .execute();
  }

  async resumen(
    usuario: UsuarioSesion,
    c: { mes?: string; moto_id?: string },
  ): Promise<ResumenDueno> {
    exigirAlcanceDe(usuario, ['dueno'], 'Esta consulta es solo del dueño de las motos');
    const duenoId = usuario.duenoId ?? SIN_VINCULO;
    const motos = await this.motos(duenoId);
    if (c.moto_id && !motos.some((m) => m.id === c.moto_id)) throw AJENA();
    const mes = c.mes ?? fechaLocal(this.config.TZ_NEGOCIO).slice(0, 7);
    const desde = `${mes}-01`;
    const enMes = sql<boolean>`j.fecha >= ${desde}::date AND j.fecha < (${desde}::date + interval '1 month')`;

    let q = this.unidad.bd
      .selectFrom('liquidacion_moto as l')
      .innerJoin('jornada as j', 'j.id', 'l.jornada_id')
      .innerJoin('moto as m', 'm.id', 'l.moto_id')
      // La transferencia del día es una sola por dueño: cada moto muestra el estado de esa línea.
      .leftJoin('liquidacion_beneficiario as b', (x) =>
        x
          .onRef('b.jornada_id', '=', 'l.jornada_id')
          .onRef('b.version', '=', 'l.version')
          .onRef('b.dueno_id', '=', 'm.dueno_id')
          .on('b.tipo', '=', 'dueno'),
      )
      .select([
        'l.jornada_id',
        sql<string>`to_char(j.fecha, 'YYYY-MM-DD')`.as('fecha'),
        'l.moto_id',
        sql<string>`m.nombre::text`.as('moto'),
        'l.servicios',
        'l.valor_venta',
        'l.ingreso_dueno',
        'b.estado_transferencia',
      ])
      .where('m.dueno_id', '=', duenoId)
      .where('l.vigente', '=', true)
      .where('j.estado', '=', 'cerrada')
      .where(enMes);
    if (c.moto_id) q = q.where('l.moto_id', '=', c.moto_id);
    const dias: DiaDueno[] = (await q.execute()).map((f) => ({
      jornada_id: f.jornada_id,
      fecha: f.fecha,
      tipo: 'definitiva',
      moto: { id: f.moto_id, nombre: f.moto },
      servicios: f.servicios,
      venta: monto(f.valor_venta),
      ingreso_dueno: monto(f.ingreso_dueno),
      transferencia: f.estado_transferencia,
    }));
    dias.push(...(await this.preliminares(usuario, duenoId, enMes, c.moto_id)));
    dias.sort(
      (a, b) => b.fecha.localeCompare(a.fecha) || a.moto.nombre.localeCompare(b.moto.nombre, 'es'),
    );

    // Los indicadores del mes suman solo definitivas: lo preliminar aún puede cambiar.
    const cerrados = dias.filter((d) => d.tipo === 'definitiva');
    const suma = (lista: DiaDueno[], campo: 'venta' | 'ingreso_dueno') =>
      aTexto(lista.reduce((t, d) => t.plus(d[campo]), new Decimal(0)));
    const transferidos = cerrados.filter((d) => d.transferencia === 'transferido');
    return {
      mes,
      motos,
      kpis: {
        ventas: suma(cerrados, 'venta'),
        ingreso_dueno: suma(cerrados, 'ingreso_dueno'),
        transferido: suma(transferidos, 'ingreso_dueno'),
        pendiente: suma(
          cerrados.filter((d) => d.transferencia === 'pendiente'),
          'ingreso_dueno',
        ),
      },
      dias,
    };
  }

  /** Jornadas del mes sin cerrar, solo si `dueno.ve_preliminar` (RF-051). */
  private async preliminares(
    usuario: UsuarioSesion,
    duenoId: string,
    enMes: ReturnType<typeof sql<boolean>>,
    motoId?: string,
  ): Promise<DiaDueno[]> {
    const abiertas = await this.unidad.bd
      .selectFrom('jornada as j')
      .select('j.id')
      .where('j.estado', '<>', 'cerrada')
      .where(enMes)
      .where(sql<boolean>`(j.parametros_snapshot->'parametros'->>'dueno.ve_preliminar')::boolean`)
      .where((eb) =>
        eb.exists(
          eb
            .selectFrom('jornada_moto as jm')
            .innerJoin('moto as m', 'm.id', 'jm.moto_id')
            .select('jm.id')
            .whereRef('jm.jornada_id', '=', 'j.id')
            .where('m.dueno_id', '=', duenoId),
        ),
      )
      .execute();
    const dias: DiaDueno[] = [];
    for (const j of abiertas) {
      const l = await this.liquidacion.obtener(usuario, 'propio', j.id);
      for (const m of l.por_moto) {
        if (motoId && m.moto.id !== motoId) continue;
        dias.push({
          jornada_id: j.id,
          fecha: l.jornada.fecha,
          tipo: 'preliminar',
          moto: m.moto,
          servicios: m.servicios,
          venta: m.valor_venta,
          ingreso_dueno: m.ingreso_dueno,
          transferencia: null,
        });
      }
    }
    return dias;
  }

  async liquidacionDia(
    usuario: UsuarioSesion,
    jornadaId: string,
    motoId?: string,
  ): Promise<LiquidacionDueno> {
    exigirAlcanceDe(usuario, ['dueno'], 'Esta consulta es solo del dueño de las motos');
    const bd = this.unidad.bd;
    const duenoId = usuario.duenoId ?? SIN_VINCULO;
    await jornadaPorId(bd, jornadaId);
    const enJornada = await bd
      .selectFrom('jornada_moto as jm')
      .innerJoin('moto as m', 'm.id', 'jm.moto_id')
      .select('m.id')
      .where('jm.jornada_id', '=', jornadaId)
      .where('m.dueno_id', '=', duenoId)
      .execute();
    if (motoId ? !enJornada.some((m) => m.id === motoId) : enJornada.length === 0) throw AJENA();

    const l = await this.liquidacion.obtener(usuario, 'propio', jornadaId);
    const definitiva = l.tipo === 'definitiva';
    const por_moto = l.por_moto
      .filter((m) => !motoId || m.moto.id === motoId)
      .map(({ por_motorista: _, ...m }) => m);
    if (por_moto.length === 0 && !definitiva) {
      throw new ErrorNegocio(404, 'NO_ENCONTRADO', 'Sus motos no tienen movimiento en la jornada');
    }
    const [servicios, fondo] = await Promise.all([
      bd
        .selectFrom('servicio as s')
        .innerJoin('moto as m', 'm.id', 's.moto_id')
        .innerJoin('plan_tarifa as pt', 'pt.id', 's.plan_tarifa_id')
        .select([
          's.id',
          'm.id as moto_id',
          sql<string>`m.nombre::text`.as('moto'),
          'pt.nombre as plan',
          sql<number>`s.minutos_contratados + s.minutos_exceso`.as('minutos'),
          's.salida_en',
          's.llegada_en',
          's.valor_total',
        ])
        .where('s.jornada_id', '=', jornadaId)
        .where('m.dueno_id', '=', duenoId)
        .where('s.estado', '<>', 'anulado')
        .$if(!!motoId, (q) => q.where('s.moto_id', '=', motoId!))
        .orderBy('m.nombre')
        .orderBy('s.creado_en')
        .execute(),
      definitiva
        ? bd.selectFrom('v_fondo_mantenimiento').select('saldo_acumulado').executeTakeFirst()
        : null,
    ]);
    const linea = definitiva ? l.beneficiarios[0] : undefined;
    return {
      jornada: l.jornada,
      tipo: l.tipo,
      version: l.version,
      por_moto,
      servicios: servicios.map((s) => ({
        id: s.id,
        moto: { id: s.moto_id, nombre: s.moto },
        plan: s.plan,
        minutos: s.minutos,
        salida_en: iso(s.salida_en),
        llegada_en: iso(s.llegada_en),
        valor_total: monto(s.valor_total),
      })),
      total: aTexto(por_moto.reduce((t, m) => t.plus(m.ingreso_dueno), new Decimal(0))),
      transferencia: linea
        ? {
            estado: linea.estado_transferencia,
            valor: linea.valor,
            referencia: linea.referencia,
            transferido_en: linea.transferido_en,
            motivo_retencion: linea.motivo_retencion,
          }
        : null,
      saldo_fondo: definitiva ? monto(fondo?.saldo_acumulado) : null,
      pdf: definitiva ? `/jornadas/${jornadaId}/reportes/duenos/${duenoId}.pdf` : null,
    };
  }
}
