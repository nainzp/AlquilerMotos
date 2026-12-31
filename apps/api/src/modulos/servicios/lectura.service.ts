// Lectura de servicios compartida por la venta, el tiempo, los cobros, la jornada y el detalle (O-05):
// valores guardados, lo pagado (pagos no anulados), el saldo y si tiene novedades.
import { Injectable } from '@nestjs/common';
import { type ExpressionBuilder, type SelectQueryBuilder, sql } from 'kysely';
import type {
  CambioMoto,
  ConsultaServicios,
  KpisServicios,
  ListadoServicios,
  MotoJornada,
  PagoRespuesta,
  ServicioDetalle,
  ServicioRespuesta,
} from '@malibu/contratos';
import { Decimal } from '@malibu/dominio';
import type { z } from 'zod';
import type { DB } from '../../bd/tipos.js';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { filtroPropio } from '../../comun/alcance.js';
import { ErrorNegocio } from '../../comun/errores.js';
import { desplazamiento, iso, noEncontrado } from '../../comun/listados.js';
import type { Alcance } from '../../comun/permisos.js';
import type { UsuarioSesion } from '../../comun/sesion.js';

type Tablas = DB & {
  s: DB['servicio'];
  m: DB['moto'];
  pt: DB['plan_tarifa'];
  em: DB['empleado'];
  ev: DB['empleado'];
  en: DB['empleado'];
  rd: DB['registro_dron'];
};

type Alias = 's' | 'm' | 'pt' | 'em' | 'ev' | 'en' | 'rd';

const texto = (v: string | null | undefined) => (v === null || v === undefined ? '0.00' : v);

/** Columnas del resumen de un servicio, con lo pagado y el saldo calculados en la base. */
function columnas(eb: ExpressionBuilder<Tablas, Alias>) {
  return [
    eb.ref('s.id').as('id'),
    eb.ref('s.jornada_id').as('jornada_id'),
    eb.ref('s.version').as('version'),
    eb.ref('s.estado').as('estado'),
    eb.ref('s.moto_id').as('moto_id'),
    sql<string | null>`m.nombre::text`.as('moto_nombre'),
    sql<string | null>`m.dueno_id`.as('dueno_id'),
    eb.ref('pt.id').as('plan_id'),
    eb.ref('pt.nombre').as('plan_nombre'),
    eb.ref('pt.minutos').as('plan_minutos'),
    eb.ref('s.minutos_adicionales').as('minutos_adicionales'),
    eb.ref('s.minutos_contratados').as('minutos_contratados'),
    eb.ref('s.valor_plan').as('valor_plan'),
    eb.ref('s.valor_minuto').as('valor_minuto'),
    eb.ref('s.valor_adicional').as('valor_adicional'),
    eb.ref('s.valor_exceso').as('valor_exceso'),
    eb.ref('s.valor_ajuste').as('valor_ajuste'),
    eb.ref('s.valor_total').as('valor_total'),
    sql<string>`(SELECT coalesce(sum(pg.valor), 0)::numeric(14,2)::text FROM alquiler.pago pg
                 WHERE pg.servicio_id = s.id AND NOT pg.anulado)`.as('pagado'),
    sql<string | null>`rd.id`.as('dron_id'),
    sql<string>`coalesce(rd.valor_producido, 0)::numeric(14,2)::text`.as('dron_valor'),
    sql<string>`(SELECT coalesce(sum(pg.valor), 0)::numeric(14,2)::text FROM alquiler.pago pg
                 WHERE pg.registro_dron_id = rd.id AND NOT pg.anulado)`.as('dron_pagado'),
    eb.ref('s.es_reserva').as('es_reserva'),
    eb.ref('s.con_menor').as('con_menor'),
    eb.ref('s.motorista_menor_id').as('motorista_menor_id'),
    sql<string | null>`en.nombre_completo`.as('motorista_menor_nombre'),
    eb.ref('s.motorista_id').as('motorista_id'),
    eb.ref('em.nombre_completo').as('motorista_nombre'),
    eb.ref('s.vendedor_id').as('vendedor_id'),
    eb.ref('ev.nombre_completo').as('vendedor_nombre'),
    eb.ref('s.cliente_nombre').as('cliente_nombre'),
    eb.ref('s.cliente_telefono').as('cliente_telefono'),
    eb.ref('s.personas').as('personas'),
    eb.ref('s.salida_en').as('salida_en'),
    eb.ref('s.llegada_en').as('llegada_en'),
    eb.ref('s.salida_origen').as('salida_origen'),
    eb.ref('s.llegada_origen').as('llegada_origen'),
    eb.ref('s.minutos_reales').as('minutos_reales'),
    eb.ref('s.minutos_exceso').as('minutos_exceso'),
    eb.ref('s.exceso_exonerado').as('exceso_exonerado'),
    eb.ref('s.minutos_exonerados').as('minutos_exonerados'),
    eb.ref('s.exoneracion_motivo').as('exoneracion_motivo'),
    eb.ref('s.exonerado_en').as('exonerado_en'),
    sql<CambioMoto[]>`(SELECT coalesce(jsonb_agg(jsonb_build_object(
          'id', cm.id,
          'anterior', jsonb_build_object('id', ma.id, 'nombre', ma.nombre::text),
          'nueva', jsonb_build_object('id', mn.id, 'nombre', mn.nombre::text),
          'motivo', mc.nombre,
          'nota', cm.nota,
          'en', cm.cambiado_en) ORDER BY cm.cambiado_en, cm.registrado_en), '[]'::jsonb)
        FROM alquiler.servicio_cambio_moto cm
        JOIN alquiler.moto ma ON ma.id = cm.moto_anterior_id
        JOIN alquiler.moto mn ON mn.id = cm.moto_nueva_id
        JOIN alquiler.motivo_cambio_moto mc ON mc.id = cm.motivo_id
       WHERE cm.servicio_id = s.id)`.as('cambios_moto'),
    sql<boolean>`EXISTS (SELECT 1 FROM alquiler.novedad n WHERE n.servicio_id = s.id)`.as(
      'con_novedad',
    ),
    sql<
      number | null
    >`(SELECT c.numero::int FROM alquiler.contrato c WHERE c.servicio_id = s.id)`.as(
      'contrato_numero',
    ),
    eb.ref('s.anulado_motivo').as('anulado_motivo'),
    eb.ref('s.anulado_en').as('anulado_en'),
    eb.ref('s.creado_en').as('creado_en'),
    eb.ref('s.creado_por').as('creado_por'),
  ] as const;
}

export type FilaServicio = Awaited<ReturnType<ServiciosLectura['filas']>>[number];

/** Saldo = valor total − pagado, con dos decimales exactos (los dos vienen como NUMERIC(14,2)). */
export function restar(a: string, b: string): string {
  const centavos = (v: string) => {
    const [e = '0', d = ''] = v.replace('-', '').split('.');
    const c = BigInt(e) * 100n + BigInt((d + '00').slice(0, 2));
    return v.startsWith('-') ? -c : c;
  };
  const r = centavos(a) - centavos(b);
  const abs = r < 0n ? -r : r;
  return `${r < 0n ? '-' : ''}${abs / 100n}.${String(abs % 100n).padStart(2, '0')}`;
}

export const sumar = (a: string, b: string) => restar(a, restar('0.00', b));

/** Lo que falta (o sobra, en negativo) solo del alquiler de la moto, sin el dron. */
export const saldoAlquiler = (f: FilaServicio) => restar(texto(f.valor_total), f.pagado);
/** Lo que falta por cobrar del dron contratado con el alquiler. */
export const saldoDron = (f: FilaServicio) => restar(f.dron_valor, f.dron_pagado);

export function armarServicio(f: FilaServicio): ServicioRespuesta {
  const total = texto(f.valor_total);
  // Un servicio anulado no suma: lo pagado no anulado ya es 0 por la cascada.
  return {
    id: f.id,
    jornada_id: f.jornada_id,
    version: f.version,
    estado: f.estado,
    moto: f.moto_id ? { id: f.moto_id, nombre: f.moto_nombre ?? '' } : null,
    plan: { id: f.plan_id, nombre: f.plan_nombre, minutos: f.plan_minutos },
    minutos_adicionales: f.minutos_adicionales,
    minutos_contratados: f.minutos_contratados,
    valor_plan: f.valor_plan,
    valor_minuto: f.valor_minuto,
    valor_adicional: f.valor_adicional,
    valor_exceso: f.valor_exceso,
    valor_ajuste: f.valor_ajuste,
    valor_total: total,
    pagado: sumar(f.pagado, f.dron_pagado),
    saldo: f.estado === 'anulado' ? '0.00' : sumar(saldoAlquiler(f), saldoDron(f)),
    dron: f.dron_id ? { registro_id: f.dron_id, valor: f.dron_valor, pagado: f.dron_pagado } : null,
    es_reserva: f.es_reserva,
    con_menor: f.con_menor,
    motorista_menor: f.motorista_menor_id
      ? { id: f.motorista_menor_id, nombre: f.motorista_menor_nombre ?? '' }
      : null,
    motorista: f.motorista_id ? { id: f.motorista_id, nombre: f.motorista_nombre } : null,
    vendedor: f.vendedor_id ? { id: f.vendedor_id, nombre: f.vendedor_nombre ?? '' } : null,
    cliente_nombre: f.cliente_nombre,
    cliente_telefono: f.cliente_telefono,
    personas: f.personas,
    salida_en: iso(f.salida_en),
    llegada_en: iso(f.llegada_en),
    salida_origen: f.salida_origen,
    llegada_origen: f.llegada_origen,
    minutos_reales: f.minutos_reales,
    minutos_exceso: f.minutos_exceso,
    exceso_exonerado: f.exceso_exonerado,
    minutos_exonerados: f.minutos_exonerados,
    exoneracion_motivo: f.exoneracion_motivo,
    cambios_moto: f.cambios_moto.map((c) => ({ ...c, en: iso(new Date(c.en))! })),
    con_novedad: f.con_novedad,
    anulado_motivo: f.anulado_motivo,
    contrato_numero: f.contrato_numero,
    creado_en: iso(f.creado_en)!,
  };
}

export interface FiltrosServicios {
  jornadaId?: string;
  desde?: string;
  hasta?: string;
  motoId?: string;
  estado?: ServicioRespuesta['estado'];
  motoristaId?: string;
  vendedorId?: string;
  medioPagoId?: number;
  conNovedad?: boolean;
  conSaldo?: boolean;
  ids?: string[];
}

@Injectable()
export class ServiciosLectura {
  constructor(private readonly unidad: UnidadDeTrabajo) {}

  private consulta(): SelectQueryBuilder<Tablas, Alias, object> {
    return (
      this.unidad.bd
        .selectFrom('servicio as s')
        .leftJoin('moto as m', 'm.id', 's.moto_id')
        .innerJoin('plan_tarifa as pt', 'pt.id', 's.plan_tarifa_id')
        .leftJoin('empleado as em', 'em.id', 's.motorista_id')
        .leftJoin('empleado as ev', 'ev.id', 's.vendedor_id')
        .leftJoin('empleado as en', 'en.id', 's.motorista_menor_id')
        // A lo sumo uno vigente por servicio (ux_dron_servicio).
        .leftJoin('registro_dron as rd', (j) =>
          j.onRef('rd.servicio_id', '=', 's.id').on('rd.anulado', '=', false),
        ) as never
    );
  }

  private filtrada(
    usuario: UsuarioSesion | null,
    alcance: Alcance | undefined,
    f: FiltrosServicios,
  ) {
    let q = this.consulta();
    if (f.ids)
      q = q.where('s.id', 'in', f.ids.length ? f.ids : ['00000000-0000-0000-0000-000000000000']);
    if (f.jornadaId) q = q.where('s.jornada_id', '=', f.jornadaId);
    if (f.desde || f.hasta) {
      q = q.where((eb) =>
        eb.exists(
          eb
            .selectFrom('jornada as j')
            .select('j.id')
            .whereRef('j.id', '=', 's.jornada_id')
            .$if(!!f.desde, (w) => w.where(sql<boolean>`j.fecha >= ${f.desde}::date`))
            .$if(!!f.hasta, (w) => w.where(sql<boolean>`j.fecha <= ${f.hasta}::date`)),
        ),
      );
    }
    if (f.motoId) q = q.where('s.moto_id', '=', f.motoId);
    if (f.estado) q = q.where('s.estado', '=', f.estado);
    if (f.motoristaId) q = q.where('s.motorista_id', '=', f.motoristaId);
    if (f.vendedorId) q = q.where('s.vendedor_id', '=', f.vendedorId);
    if (f.medioPagoId) {
      q = q.where(
        sql<boolean>`EXISTS (SELECT 1 FROM alquiler.pago pg WHERE pg.servicio_id = s.id
                     AND NOT pg.anulado AND pg.medio_pago_id = ${f.medioPagoId})`,
      );
    }
    if (f.conNovedad !== undefined) {
      const existe = sql<boolean>`EXISTS (SELECT 1 FROM alquiler.novedad n WHERE n.servicio_id = s.id)`;
      q = q.where(f.conNovedad ? existe : sql<boolean>`NOT ${existe}`);
    }
    if (f.conSaldo !== undefined) {
      const saldo = sql<boolean>`s.estado <> 'anulado' AND (s.valor_total <> (SELECT coalesce(sum(pg.valor), 0)
                    FROM alquiler.pago pg WHERE pg.servicio_id = s.id AND NOT pg.anulado)
                    OR coalesce(rd.valor_producido, 0) <> (SELECT coalesce(sum(pg.valor), 0)
                    FROM alquiler.pago pg WHERE pg.registro_dron_id = rd.id AND NOT pg.anulado))`;
      q = q.where(f.conSaldo ? saldo : sql<boolean>`NOT (${saldo})`);
    }
    // Alcance «(p)»: el motorista, sus servicios y los que nadie atiende en su día; el vendedor, los que vendió o creó; el dueño, sus motos.
    const propio = usuario ? filtroPropio(usuario, alcance) : null;
    if (propio?.columna === 'dueno_id') q = q.where('m.dueno_id', '=', propio.valor);
    else if (propio?.columna === 'empleado_id') {
      const id = propio.valor;
      q = q.where((eb) =>
        eb.or([
          eb('s.motorista_id', '=', id),
          eb('s.vendedor_id', '=', id),
          eb('s.creado_por', '=', usuario!.id),
          ...(usuario!.rol === 'motorista'
            ? [
                sql<boolean>`(s.motorista_id IS NULL AND EXISTS (
                  SELECT 1 FROM alquiler.jornada_motorista jt
                   WHERE jt.jornada_id = s.jornada_id AND jt.empleado_id = ${id}::uuid AND jt.en_turno))`,
              ]
            : []),
        ]),
      );
    } else if (propio) q = q.where('s.creado_por', '=', propio.valor);
    return q;
  }

  filas(
    usuario: UsuarioSesion | null,
    alcance: Alcance | undefined,
    f: FiltrosServicios,
    pagina?: { pagina: number; tamano: number },
  ) {
    let q = this.filtrada(usuario, alcance, f)
      .select((eb) => columnas(eb))
      .orderBy('s.creado_en', 'desc')
      .orderBy('s.id');
    if (pagina) q = q.limit(pagina.tamano).offset(desplazamiento(pagina.pagina, pagina.tamano));
    return q.execute();
  }

  async listar(
    usuario: UsuarioSesion,
    alcance: Alcance | undefined,
    c: ConsultaServicios,
  ): Promise<ListadoServicios> {
    const f = ServiciosLectura.filtros(c);
    const [filas, resumen] = await Promise.all([
      this.filas(usuario, alcance, f, c),
      this.resumen(usuario, alcance, f),
    ]);
    return {
      datos: filas.map(armarServicio),
      total: resumen.servicios,
      pagina: c.pagina,
      tamano: c.tamano,
      kpis: resumen,
    };
  }

  /**
   * Total e indicadores de todo el filtro, calculados en la base (RNF-07): traer las filas para contarlas
   * llevaba a memoria toda la historia cuando no se filtraba por jornada o fecha. Los anulados
   * cuentan en el total, pero no en los valores ni en «en el agua».
   */
  async resumen(
    usuario: UsuarioSesion | null,
    alcance: Alcance | undefined,
    f: FiltrosServicios,
  ): Promise<z.infer<typeof KpisServicios>> {
    const r = await this.filtrada(usuario, alcance, f)
      .select([
        sql<number>`count(*)::int`.as('servicios'),
        sql<number>`(count(*) FILTER (WHERE s.estado = 'en_agua'))::int`.as('en_agua'),
        sql<string>`coalesce(sum(s.valor_total) FILTER (WHERE s.estado <> 'anulado'), 0)::numeric(14,2)::text`.as(
          'valor_total',
        ),
        sql<string>`coalesce(sum(rd.valor_producido) FILTER (WHERE s.estado <> 'anulado'), 0)::numeric(14,2)::text`.as(
          'dron',
        ),
        sql<string>`coalesce(sum((SELECT coalesce(sum(pg.valor), 0) FROM alquiler.pago pg
                     WHERE (pg.servicio_id = s.id OR pg.registro_dron_id = rd.id) AND NOT pg.anulado))
                     FILTER (WHERE s.estado <> 'anulado'), 0)::numeric(14,2)::text`.as('pagado'),
      ])
      .executeTakeFirstOrThrow();
    return {
      servicios: r.servicios,
      en_agua: r.en_agua,
      valor_total: r.valor_total,
      dron: r.dron,
      pagado: r.pagado,
      saldo: restar(sumar(r.valor_total, r.dron), r.pagado),
    };
  }

  static filtros(c: ConsultaServicios): FiltrosServicios {
    return {
      jornadaId: c.jornada_id,
      desde: c.desde,
      hasta: c.hasta,
      motoId: c.moto_id,
      estado: c.estado,
      motoristaId: c.motorista_id,
      vendedorId: c.vendedor_id,
      medioPagoId: c.medio_pago_id,
      conNovedad: c.con_novedad,
      conSaldo: c.con_saldo,
    };
  }

  /** Un servicio sin filtro de alcance (las escrituras revisan el alcance aparte). */
  async fila(id: string): Promise<FilaServicio> {
    const [f] = await this.filas(null, undefined, { ids: [id] });
    if (!f) throw noEncontrado('El servicio');
    return f;
  }

  saldoDe(f: FilaServicio): string {
    return armarServicio(f).saldo;
  }

  async obtener(id: string): Promise<ServicioRespuesta> {
    return armarServicio(await this.fila(id));
  }

  async deJornada(
    jornadaId: string,
    usuario: UsuarioSesion | null = null,
    alcance?: Alcance,
  ): Promise<ServicioRespuesta[]> {
    return (await this.filas(usuario, alcance, { jornadaId })).map(armarServicio);
  }

  private consultaPagos() {
    return this.unidad.bd
      .selectFrom('pago as p')
      .innerJoin('medio_pago as mp', 'mp.id', 'p.medio_pago_id')
      .leftJoin('usuario as u', 'u.id', 'p.registrado_por')
      .select([
        'p.id',
        'p.servicio_id',
        'p.registro_dron_id',
        'p.concepto',
        'mp.id as medio_id',
        'mp.nombre as medio_nombre',
        'p.valor',
        'p.recargo_pct',
        'p.recargo',
        'p.referencia',
        'p.comprobante_id',
        'p.nota',
        'p.anulado',
        'p.anulado_en',
        'p.anulado_motivo',
        'p.registrado_en',
        'u.nombre_completo as registrado_por',
      ]);
  }

  /** Pagos del alquiler y los del dron que se contrató con él, en orden de registro. */
  private filasPagos(servicioId: string) {
    return this.consultaPagos()
      .where((eb) =>
        eb.or([
          eb('p.servicio_id', '=', servicioId),
          eb(
            'p.registro_dron_id',
            'in',
            eb
              .selectFrom('registro_dron as r')
              .select('r.id')
              .where('r.servicio_id', '=', servicioId),
          ),
        ]),
      )
      .orderBy('p.registrado_en')
      .orderBy(sql`(p.pago_principal_id IS NOT NULL)`)
      .execute();
  }

  async pagos(servicioId: string): Promise<PagoRespuesta[]> {
    return (await this.filasPagos(servicioId)).map((p) => armarPago(p));
  }

  /** Pagos de varios registros del dron (T110), en orden de registro. */
  async pagosDeDron(registroIds: readonly string[]): Promise<PagoRespuesta[]> {
    if (registroIds.length === 0) return [];
    const filas = await this.consultaPagos()
      .where('p.registro_dron_id', 'in', registroIds)
      .orderBy('p.registrado_en')
      .execute();
    return filas.map((p) => armarPago(p));
  }

  async pago(id: string): Promise<PagoRespuesta> {
    const p = await this.consultaPagos().where('p.id', '=', id).executeTakeFirst();
    if (!p) throw noEncontrado('El pago');
    return armarPago(p);
  }

  async detalle(f: FilaServicio): Promise<ServicioDetalle> {
    const servicio = armarServicio(f);
    const bd = this.unidad.bd;
    const [pagosFilas, novedades, auditoria] = await Promise.all([
      this.filasPagos(f.id),
      bd
        .selectFrom('novedad as n')
        .innerJoin('tipo_novedad as t', 't.id', 'n.tipo_novedad_id')
        .select(['n.id', 't.nombre as tipo', 'n.estado', 'n.descripcion', 'n.valor_ajuste'])
        .where('n.servicio_id', '=', f.id)
        .orderBy('n.reportado_en')
        .execute(),
      bd
        .selectFrom('auditoria.registro as r')
        .leftJoin('usuario as u', 'u.id', 'r.usuario_id')
        .select([
          'r.accion',
          'r.ocurrido_en',
          'u.nombre_completo',
          'r.motivo',
          sql<
            string[]
          >`coalesce((SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(coalesce(r.despues, '{}'::jsonb)) k
            WHERE r.antes IS NULL OR r.antes->k IS DISTINCT FROM r.despues->k), '{}')`.as('campos'),
        ])
        .where('r.tabla', '=', 'servicio')
        .where('r.registro_id', '=', f.id)
        .orderBy('r.ocurrido_en')
        .execute(),
    ]);
    const pagos = pagosFilas.map((p) => armarPago(p));
    const hitos: ServicioDetalle['linea_tiempo'] = [
      {
        tipo: 'venta',
        en: servicio.creado_en,
        detalle: `${f.plan_nombre} · ${f.minutos_contratados} min`,
      },
    ];
    for (const p of pagosFilas) {
      const devuelto = p.valor.startsWith('-');
      hitos.push({
        tipo: devuelto ? 'devolucion' : 'pago',
        en: iso(p.registrado_en)!,
        detalle: `${p.medio_nombre} ${p.valor.replace('-', '')}${p.concepto === 'dron' ? ' · dron' : ''}${p.nota ? ` · ${p.nota}` : ''}`,
      });
      if (p.anulado_en)
        hitos.push({
          tipo: 'pago_anulado',
          en: iso(p.anulado_en)!,
          detalle: `${p.medio_nombre} ${p.valor}`,
        });
    }
    if (servicio.salida_en) hitos.push({ tipo: 'salida', en: servicio.salida_en, detalle: null });
    for (const c of servicio.cambios_moto) {
      hitos.push({
        tipo: 'cambio_moto',
        en: c.en,
        detalle: `${c.anterior.nombre} → ${c.nueva.nombre} · ${c.motivo}${c.nota ? `: ${c.nota}` : ''}`,
      });
    }
    if (servicio.llegada_en)
      hitos.push({ tipo: 'llegada', en: servicio.llegada_en, detalle: `${f.minutos_reales} min` });
    if (f.anulado_en)
      hitos.push({ tipo: 'anulacion', en: iso(f.anulado_en)!, detalle: f.anulado_motivo });
    hitos.sort((a, b) => Date.parse(a.en) - Date.parse(b.en));
    const ignorar = new Set(['actualizado_en', 'actualizado_por', 'version']);
    return {
      ...servicio,
      linea_tiempo: hitos,
      pagos,
      novedades: novedades.map((n) => ({ ...n, estado: n.estado as string })),
      auditoria: auditoria.map((r) => ({
        accion: r.accion as 'I' | 'U' | 'D',
        en: iso(r.ocurrido_en)!,
        usuario: r.nombre_completo,
        motivo: r.motivo,
        campos: r.accion === 'I' ? [] : r.campos.filter((c) => !ignorar.has(c)),
      })),
    };
  }
}

export function armarPago(p: {
  id: string;
  servicio_id: string | null;
  registro_dron_id: string | null;
  concepto: PagoRespuesta['concepto'];
  medio_id: number;
  medio_nombre: string;
  valor: string;
  recargo_pct: string;
  recargo: string;
  referencia: string | null;
  comprobante_id: string | null;
  nota: string | null;
  anulado: boolean;
  anulado_motivo: string | null;
  registrado_en: Date;
  registrado_por: string | null;
}): PagoRespuesta {
  return {
    id: p.id,
    servicio_id: p.servicio_id,
    registro_dron_id: p.registro_dron_id,
    concepto: p.concepto,
    medio_pago: { id: p.medio_id, nombre: p.medio_nombre },
    valor: p.valor,
    recargo_pct: p.recargo_pct,
    recargo: p.recargo,
    referencia: p.referencia,
    comprobante_id: p.comprobante_id,
    nota: p.nota,
    anulado: p.anulado,
    anulado_motivo: p.anulado_motivo,
    registrado_en: iso(p.registrado_en)!,
    registrado_por: p.registrado_por,
  };
}

export const RANGO_PANTALLA = 31;
export const RANGO_EXPORTACION = 366;

/**
 * RF-015: el rango de fechas es de máximo 31 días en pantalla y 366 al exportar. La exportación pide la
 * jornada o el rango: sin ninguno de los dos llevaría a un Excel toda la historia (RNF-07).
 */
export function exigirRango(c: ConsultaServicios): void {
  if (!c.desde && !c.hasta) {
    if (c.formato === 'xlsx' && !c.jornada_id) {
      throw new ErrorNegocio(
        422,
        'RANGO_REQUERIDO',
        `Indique la jornada o el rango de fechas (máximo ${RANGO_EXPORTACION} días)`,
      );
    }
    return;
  }
  const desde = Date.parse(`${c.desde ?? c.hasta}T00:00:00Z`);
  const hasta = Date.parse(`${c.hasta ?? c.desde}T00:00:00Z`);
  const dias = (hasta - desde) / 86_400_000 + 1;
  const maximo = c.formato === 'xlsx' ? RANGO_EXPORTACION : RANGO_PANTALLA;
  if (dias < 1 || dias > maximo) {
    throw new ErrorNegocio(422, 'RANGO_EXCEDIDO', `El rango de fechas es de máximo ${maximo} días`);
  }
}

/** Motoristas del día, por nombre (RF-006). */
export function motoristasDeJornada(bd: UnidadDeTrabajo['bd'], jornadaId: string) {
  return bd
    .selectFrom('jornada_motorista as jm')
    .innerJoin('empleado as e', 'e.id', 'jm.empleado_id')
    .select(['e.id', 'e.nombre_completo as nombre'])
    .where('jm.jornada_id', '=', jornadaId)
    .where('jm.en_turno', '=', true)
    .orderBy('e.nombre_completo')
    .orderBy('e.id')
    .execute();
}

/** Minutos entre dos lecturas del horómetro, que marca horas con decimales. */
export function minutosHorometro(inicial: string | null, final: string | null): number | null {
  if (inicial === null || final === null) return null;
  return new Decimal(final).minus(inicial).times(60).toDecimalPlaces(0).toNumber();
}

export function armarHorometro(f: {
  horometro_inicial: string | null;
  horometro_inicial_foto_id: string | null;
  horometro_final: string | null;
  horometro_final_foto_id: string | null;
}): MotoJornada['horometro'] {
  if (f.horometro_inicial === null) return null;
  return {
    inicial: f.horometro_inicial,
    inicial_foto_id: f.horometro_inicial_foto_id,
    final: f.horometro_final,
    final_foto_id: f.horometro_final_foto_id,
    minutos: minutosHorometro(f.horometro_inicial, f.horometro_final),
  };
}

/** Motos de una jornada, el servicio que las ocupa y quién lo atiende (tarjetas de M-02). */
export async function motosDeJornada(
  bd: UnidadDeTrabajo['bd'],
  jornadaId: string,
  motoId?: string,
): Promise<MotoJornada[]> {
  let q = bd
    .selectFrom('jornada_moto as jm')
    .innerJoin('moto as m', 'm.id', 'jm.moto_id')
    .leftJoinLateral(
      (eb) =>
        eb
          .selectFrom('servicio as s')
          .select(['s.id', 's.motorista_id'])
          .whereRef('s.jornada_id', '=', 'jm.jornada_id')
          .whereRef('s.moto_id', '=', 'jm.moto_id')
          .where('s.estado', 'in', ['en_agua', 'vendido', 'pagado'])
          .orderBy(sql`(s.estado = 'en_agua')`, 'desc')
          .orderBy('s.creado_en')
          .limit(1)
          .as('sa'),
      (join) => join.onTrue(),
    )
    .leftJoin('empleado as e', 'e.id', 'sa.motorista_id')
    .select([
      'jm.moto_id',
      sql<string>`m.nombre::text`.as('nombre'),
      'm.codigo',
      'jm.estado',
      'jm.gasolina_inicial_pct',
      'sa.motorista_id',
      'e.nombre_completo as motorista_nombre',
      'jm.observacion',
      'sa.id as servicio_actual_id',
      'jm.horometro_inicial',
      'jm.horometro_inicial_foto_id',
      'jm.horometro_final',
      'jm.horometro_final_foto_id',
    ])
    .where('jm.jornada_id', '=', jornadaId)
    .orderBy('m.nombre');
  if (motoId) q = q.where('jm.moto_id', '=', motoId);
  return (await q.execute()).map((f) => ({
    moto_id: f.moto_id,
    nombre: f.nombre,
    codigo: f.codigo,
    estado: f.estado,
    gasolina_inicial_pct: f.gasolina_inicial_pct,
    motorista: f.motorista_id ? { id: f.motorista_id, nombre: f.motorista_nombre ?? '' } : null,
    observacion: f.observacion,
    servicio_actual_id: f.servicio_actual_id,
    horometro: armarHorometro(f),
  }));
}
