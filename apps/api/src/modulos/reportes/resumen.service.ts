// T159 · Resumen diario (RF-049): la jornada en Excel y PDF con una hoja por sección. Las cifras salen de
// `LiquidacionService.obtener`, la misma consulta de O-11 y de los PDF del cierre (CP-14). Mientras la
// jornada no esté cerrada, el archivo y cada hoja llevan la marca «PRELIMINAR».
import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { FormatoReporte, LiquidacionJornada, LiquidacionMoto } from '@malibu/contratos';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { registrarEventoSeguridad } from '../../comun/permisos.guard.js';
import { VEN_TODO, exigirAlcanceDe } from '../../comun/registros.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { CONFIG, type Configuracion } from '../../config.js';
import { EmpresaService } from '../empresa/empresa.service.js';
import { GENERADOR_PDF, type GeneradorPdf } from '../../infra/pdf.js';
import { CajaService } from '../caja/caja.service.js';
import { usoDeMotos } from '../jornadas/uso-motos.js';
import { LiquidacionService } from '../liquidacion/liquidacion.service.js';
import { ServiciosLectura } from '../servicios/lectura.service.js';
import {
  type DocumentoReporte,
  ETIQUETA_BENEFICIARIO,
  ETIQUETA_NOVEDAD,
  ETIQUETA_TRANSFERENCIA,
  type Hoja,
  fechaCorta,
  htmlReporte,
  libroXlsx,
  nombreArchivo,
} from './hojas.js';
import { type VentaPorMedio, hojasPlanilla } from './planilla.js';

export interface ArchivoListo {
  bytes: Uint8Array;
  nombre: string;
  formato: FormatoReporte;
}

const ESTADO_SERVICIO: Record<string, string> = {
  vendido: 'Vendido',
  pagado: 'Pagado',
  en_agua: 'En el agua',
  finalizado: 'Finalizado',
  liquidado: 'Liquidado',
};

/** Columnas de la planilla por moto (SRS 7.4, O-11). */
const COLUMNAS_MOTO: [keyof LiquidacionMoto, string, 'monto' | 'numero' | 'decimal'][] = [
  ['servicios', 'Servicios', 'numero'],
  ['minutos_facturados', 'Minutos', 'numero'],
  ['valor_venta', 'Venta', 'monto'],
  ['ingreso_empresa', 'Empresa', 'monto'],
  ['neto', 'Neto', 'monto'],
  ['galones', 'Galones', 'decimal'],
  ['gasolina', 'Gasolina', 'monto'],
  ['otros_playa', 'Otros gastos', 'monto'],
  ['planillera', 'Planillera', 'monto'],
  ['almuerzo', 'Almuerzo', 'monto'],
  ['base_calculo', 'Base', 'monto'],
  ['motorista', 'Motorista', 'monto'],
  ['mantenimiento', 'Mantenimiento', 'monto'],
  ['motorista_neto', 'Motorista neto', 'monto'],
  ['ingreso_dueno', 'Ingreso dueño', 'monto'],
];

@Injectable()
export class ResumenService {
  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly liquidacion: LiquidacionService,
    private readonly caja: CajaService,
    private readonly servicios: ServiciosLectura,
    @Inject(GENERADOR_PDF) private readonly generador: GeneradorPdf,
    @Inject(CONFIG) private readonly config: Configuracion,
    private readonly empresa: EmpresaService,
  ) {}

  async descargar(
    usuario: UsuarioSesion,
    jornadaId: string,
    formato: FormatoReporte,
  ): Promise<ArchivoListo> {
    exigirAlcanceDe(usuario, VEN_TODO, 'El resumen diario es de la oficina');
    const l = await this.liquidacion.obtener(usuario, 'todo', jornadaId);
    const d = { ...(await this.documento(l)), marca: await this.empresa.marca() };
    const zona = this.config.TZ_NEGOCIO;
    const bytes =
      formato === 'xlsx'
        ? await libroXlsx(d, zona)
        : await this.generador.generar(htmlReporte(d, zona), { horizontal: true });
    const fecha = l.jornada.fecha;
    await registrarEventoSeguridad(this.unidad.bd, {
      tipo: 'exportacion',
      usuarioId: usuario.id,
      detalle: {
        listado: 'resumen-diario',
        formato,
        filtros: { desde: fecha, hasta: fecha, jornada_id: jornadaId, version: l.version },
        filas: d.hojas.reduce((t, h) => t + h.filas.length, 0),
      },
    });
    return {
      bytes,
      formato,
      nombre: nombreArchivo('resumen', fecha, formato, {
        version: l.version,
        preliminar: d.preliminar,
      }),
    };
  }

  private async documento(l: LiquidacionJornada): Promise<DocumentoReporte> {
    const preliminar = l.tipo === 'preliminar';
    const uso = await usoDeMotos(this.unidad.bd, l.jornada.id);
    return {
      titulo: 'Resumen diario',
      subtitulo: `Jornada del ${fechaCorta(l.jornada.fecha)} · ${
        preliminar ? 'liquidación preliminar' : `liquidación definitiva v${l.version}`
      }`,
      preliminar,
      hojas: [
        ...hojasPlanilla(l, uso, await this.ventaPorMedio(l.jornada.id)),
        this.hojaMotos(l),
        await this.hojaServicios(l.jornada.id),
        this.hojaUso(uso),
        await this.hojaPagos(l.jornada.id),
        await this.hojaGastos(l.jornada.id),
        await this.hojaNovedades(l.jornada.id),
        await this.hojaDron(l.jornada.id),
        this.hojaBeneficiarios(l),
        this.hojaResumen(l),
      ],
    };
  }

  /** Pagos de los alquileres por medio, aparte de los del dron y sin el recargo del datáfono. */
  private async ventaPorMedio(jornadaId: string): Promise<VentaPorMedio[]> {
    const filas = await this.unidad.bd
      .selectFrom('medio_pago as m')
      .leftJoin('pago as p', (j) =>
        j
          .onRef('p.medio_pago_id', '=', 'm.id')
          .on('p.jornada_id', '=', jornadaId)
          .on('p.anulado', '=', false),
      )
      .select([
        'm.nombre',
        'm.es_efectivo',
        sql<string>`coalesce(sum(p.valor) FILTER (WHERE p.concepto <> 'dron'), 0)::text`.as(
          'motos',
        ),
        sql<string>`coalesce(sum(p.valor) FILTER (WHERE p.concepto = 'dron'), 0)::text`.as('dron'),
      ])
      .groupBy(['m.id', 'm.nombre', 'm.es_efectivo', 'm.activo', 'm.orden'])
      .having((eb) => eb.or([eb('m.activo', '=', true), eb(eb.fn.count('p.id'), '>', 0)]))
      .orderBy('m.orden')
      .orderBy('m.id')
      .execute();
    return filas.map((f) => ({
      nombre: f.nombre,
      esEfectivo: f.es_efectivo,
      motos: f.motos,
      dron: f.dron,
    }));
  }

  private hojaMotos(l: LiquidacionJornada): Hoja {
    const r = l.resumen_final!;
    const indice = (c: keyof LiquidacionMoto) =>
      COLUMNAS_MOTO.findIndex(([clave]) => clave === c) + 2;
    const nota = l.advertencias.map((a) => a.mensaje).join(' · ');
    return {
      nombre: 'Liquidación por moto',
      columnas: [
        { titulo: 'Moto', ancho: 20 },
        { titulo: 'Dueño', ancho: 26 },
        ...COLUMNAS_MOTO.map(([, titulo, tipo]) => ({ titulo, tipo, sumar: true })),
      ],
      filas: l.por_moto.map((m) => [
        m.moto.nombre,
        m.dueno.nombre,
        ...COLUMNAS_MOTO.map(([c]) => m[c] as string | number),
      ]),
      control: {
        [indice('valor_venta')]: r.total_vendido,
        [indice('ingreso_empresa')]: r.ingreso_empresa_motos,
        [indice('motorista')]: r.comision_motoristas,
        [indice('mantenimiento')]: r.fondo_mantenimiento,
        [indice('motorista_neto')]: r.pago_neto_motoristas,
        [indice('ingreso_dueno')]: r.ingreso_duenos,
      },
      ...(nota ? { nota } : {}),
    };
  }

  private async hojaServicios(jornadaId: string): Promise<Hoja> {
    const todos = await this.servicios.deJornada(jornadaId);
    const vigentes = todos.filter((s) => s.estado !== 'anulado').reverse();
    const anulados = todos.length - vigentes.length;
    return {
      nombre: 'Servicios',
      columnas: [
        { titulo: 'Moto', ancho: 20 },
        { titulo: 'Motorista', ancho: 24 },
        { titulo: 'Plan' },
        { titulo: 'Salida', tipo: 'instante', ancho: 17 },
        { titulo: 'Llegada', tipo: 'instante', ancho: 17 },
        { titulo: 'En el agua (min)', tipo: 'numero', sumar: true },
        { titulo: 'Contratados', tipo: 'numero', sumar: true },
        { titulo: 'Exceso', tipo: 'numero', sumar: true },
        { titulo: 'Exceso sin cobrar', tipo: 'numero', sumar: true },
        { titulo: 'Por qué no se cobró', ancho: 36 },
        { titulo: 'Cambio de moto', ancho: 36 },
        { titulo: 'Valor plan', tipo: 'monto', sumar: true },
        { titulo: 'Adicional', tipo: 'monto', sumar: true },
        { titulo: 'Valor exceso', tipo: 'monto', sumar: true },
        { titulo: 'Ajuste', tipo: 'monto', sumar: true },
        { titulo: 'Total', tipo: 'monto', sumar: true },
        { titulo: 'Dron', tipo: 'monto', sumar: true },
        { titulo: 'Pagado', tipo: 'monto', sumar: true },
        { titulo: 'Estado' },
      ],
      filas: vigentes.map((s) => [
        s.moto?.nombre ?? 'En fila',
        s.motorista?.nombre ?? '',
        s.plan.nombre,
        s.salida_en,
        s.llegada_en,
        s.minutos_reales,
        s.minutos_contratados,
        s.minutos_exceso,
        s.minutos_exonerados,
        s.exoneracion_motivo ?? '',
        s.cambios_moto
          .map((c) => `${c.anterior.nombre} → ${c.nueva.nombre} (${c.motivo})`)
          .join('; '),
        s.valor_plan,
        s.valor_adicional,
        s.valor_exceso,
        s.valor_ajuste,
        s.valor_total,
        s.dron?.valor ?? null,
        s.pagado,
        ESTADO_SERVICIO[s.estado] ?? s.estado,
      ]),
      ...(anulados > 0
        ? {
            nota:
              anulados === 1
                ? 'No incluye 1 servicio anulado.'
                : `No incluye ${anulados} servicios anulados.`,
          }
        : {}),
    };
  }

  /** Tiempo de uso y horómetro de cada moto. */
  private hojaUso(uso: Awaited<ReturnType<typeof usoDeMotos>>): Hoja {
    return {
      nombre: 'Uso por moto',
      columnas: [
        { titulo: 'Moto', ancho: 20 },
        { titulo: 'Servicios', tipo: 'numero', sumar: true },
        { titulo: 'En el agua (min)', tipo: 'numero', sumar: true },
        { titulo: 'Cobrados (min)', tipo: 'numero', sumar: true },
        { titulo: 'Horómetro inicial', tipo: 'decimal' },
        { titulo: 'Horómetro final', tipo: 'decimal' },
        { titulo: 'Horómetro (min)', tipo: 'numero', sumar: true },
      ],
      filas: uso.map((m) => [
        m.moto.nombre,
        m.servicios,
        m.minutos_uso,
        m.minutos_cobrados,
        m.horometro_inicial,
        m.horometro_final,
        m.minutos_horometro,
      ]),
    };
  }

  private async hojaPagos(jornadaId: string): Promise<Hoja> {
    const caja = await this.caja.obtener(jornadaId);
    return {
      nombre: 'Pagos por medio',
      columnas: [
        { titulo: 'Medio de pago' },
        { titulo: 'Ingresos', tipo: 'monto', sumar: true },
        { titulo: 'Recargo incluido', tipo: 'monto', sumar: true },
        { titulo: 'Egresos', tipo: 'monto', sumar: true },
        { titulo: 'Esperado', tipo: 'monto', sumar: true },
        { titulo: 'Contado', tipo: 'monto', sumar: true },
        { titulo: 'Diferencia', tipo: 'monto', sumar: true },
      ],
      filas: caja.medios.map((m) => [
        m.medio_pago.nombre,
        m.ingresos,
        m.recargos,
        m.egresos,
        m.esperado,
        m.contado,
        m.diferencia,
      ]),
    };
  }

  private async hojaGastos(jornadaId: string): Promise<Hoja> {
    const bd = this.unidad.bd;
    const [tanqueos, gastos, compras] = await Promise.all([
      bd
        .selectFrom('tanqueo as t')
        .innerJoin('moto as m', 'm.id', 't.moto_id')
        .select([
          't.registrado_en',
          sql<string>`m.nombre::text`.as('moto'),
          sql<string>`t.galones::text`.as('galones'),
          sql<string>`t.valor::numeric(14,2)::text`.as('valor'),
          sql<boolean>`t.aprobado_por IS NOT NULL`.as('aprobado'),
        ])
        .where('t.jornada_id', '=', jornadaId)
        .where('t.anulado', '=', false)
        .orderBy('t.registrado_en')
        .execute(),
      bd
        .selectFrom('gasto as g')
        .innerJoin('tipo_gasto as t', 't.id', 'g.tipo_gasto_id')
        .leftJoin('moto as m', 'm.id', 'g.moto_id')
        .leftJoin('medio_pago as mp', 'mp.id', 'g.medio_pago_id')
        .select([
          'g.registrado_en',
          sql<string | null>`m.nombre::text`.as('moto'),
          't.nombre as tipo',
          'g.descripcion',
          sql<string>`g.valor::text`.as('valor'),
          'mp.nombre as medio',
        ])
        .where('g.jornada_id', '=', jornadaId)
        .where('g.anulado', '=', false)
        .orderBy('g.registrado_en')
        .execute(),
      bd
        .selectFrom('compra_gasolina as c')
        .leftJoin('medio_pago as mp', 'mp.id', 'c.medio_pago_id')
        .select([
          'c.registrado_en',
          'c.proveedor',
          sql<string>`c.galones::text`.as('galones'),
          sql<string>`c.valor::text`.as('valor'),
          'mp.nombre as medio',
        ])
        .where('c.jornada_id', '=', jornadaId)
        .where('c.anulado', '=', false)
        .orderBy('c.registrado_en')
        .execute(),
    ]);
    return {
      nombre: 'Gastos y tanqueos',
      columnas: [
        { titulo: 'Clase' },
        { titulo: 'Registrado', tipo: 'instante', ancho: 17 },
        { titulo: 'Moto', ancho: 20 },
        { titulo: 'Detalle', ancho: 34 },
        { titulo: 'Galones', tipo: 'decimal' },
        { titulo: 'Gasolina a la moto', tipo: 'monto', sumar: true },
        { titulo: 'Gasto', tipo: 'monto', sumar: true },
        { titulo: 'Compra de gasolina', tipo: 'monto', sumar: true },
        { titulo: 'Medio de pago' },
      ],
      filas: [
        ...tanqueos.map((t) => [
          'Tanqueo',
          t.registrado_en,
          t.moto,
          t.aprobado ? 'Aprobado' : 'Por aprobar: no entra en la liquidación',
          t.galones,
          t.aprobado ? t.valor : null,
          null,
          null,
          null,
        ]),
        ...gastos.map((g) => [
          'Gasto',
          g.registrado_en,
          g.moto,
          g.descripcion ? `${g.tipo}: ${g.descripcion}` : g.tipo,
          null,
          null,
          g.valor,
          null,
          g.medio,
        ]),
        ...compras.map((c) => [
          'Compra de gasolina',
          c.registrado_en,
          null,
          c.proveedor,
          c.galones,
          null,
          null,
          c.valor,
          c.medio,
        ]),
      ],
    };
  }

  private async hojaNovedades(jornadaId: string): Promise<Hoja> {
    const filas = await this.unidad.bd
      .selectFrom('novedad as n')
      .innerJoin('tipo_novedad as t', 't.id', 'n.tipo_novedad_id')
      .leftJoin('moto as m', 'm.id', 'n.moto_id')
      .leftJoin('usuario as u', 'u.id', 'n.reportado_por')
      .select([
        'n.reportado_en',
        't.nombre as tipo',
        sql<string | null>`m.nombre::text`.as('moto'),
        'n.descripcion',
        'n.estado',
        sql<string>`n.valor_ajuste::text`.as('ajuste'),
        'u.nombre_completo as reporto',
        'n.comentario_resolucion',
      ])
      .where('n.jornada_id', '=', jornadaId)
      .orderBy('n.reportado_en')
      .execute();
    return {
      nombre: 'Novedades',
      columnas: [
        { titulo: 'Tipo' },
        { titulo: 'Reportada', tipo: 'instante', ancho: 17 },
        { titulo: 'Moto', ancho: 20 },
        { titulo: 'Descripción', ancho: 40 },
        { titulo: 'Estado' },
        { titulo: 'Ajuste', tipo: 'monto', sumar: true },
        { titulo: 'Reportó', ancho: 24 },
        { titulo: 'Resolución', ancho: 30 },
      ],
      filas: filas.map((n) => [
        n.tipo,
        n.reportado_en,
        n.moto,
        n.descripcion,
        ETIQUETA_NOVEDAD[n.estado],
        n.ajuste,
        n.reporto,
        n.comentario_resolucion,
      ]),
    };
  }

  private async hojaDron(jornadaId: string): Promise<Hoja> {
    const filas = await this.unidad.bd
      .selectFrom('registro_dron')
      .select([
        'creado_en',
        'operador_nombre',
        'descripcion',
        sql<string>`valor_producido::text`.as('producido'),
        sql<string>`valor_empresa::text`.as('empresa'),
        sql<string>`valor_operador::text`.as('operador'),
        'recaudo_en_caja',
      ])
      .where('jornada_id', '=', jornadaId)
      .where('anulado', '=', false)
      .orderBy('creado_en')
      .execute();
    return {
      nombre: 'Dron',
      columnas: [
        { titulo: 'Operador', ancho: 24 },
        { titulo: 'Registrado', tipo: 'instante', ancho: 17 },
        { titulo: 'Descripción', ancho: 30 },
        { titulo: 'Producido', tipo: 'monto', sumar: true },
        { titulo: 'Empresa', tipo: 'monto', sumar: true },
        { titulo: 'Parte del operador', tipo: 'monto', sumar: true },
        { titulo: 'Recaudo' },
      ],
      filas: filas.map((x) => [
        x.operador_nombre,
        x.creado_en,
        x.descripcion,
        x.producido,
        x.empresa,
        x.operador,
        x.recaudo_en_caja ? 'En caja' : 'Lo cobró el operador',
      ]),
    };
  }

  private hojaBeneficiarios(l: LiquidacionJornada): Hoja {
    return {
      nombre: 'Beneficiarios',
      columnas: [
        { titulo: 'Tipo', ancho: 24 },
        { titulo: 'Beneficiario', ancho: 28 },
        { titulo: 'Moto', ancho: 20 },
        { titulo: 'Valor', tipo: 'monto', sumar: true },
        { titulo: 'Delta', tipo: 'monto', sumar: true },
        { titulo: 'Cuenta', ancho: 28 },
        { titulo: 'Estado' },
        { titulo: 'Referencia' },
        { titulo: 'Transferido', tipo: 'instante', ancho: 17 },
      ],
      filas: l.beneficiarios.map((b) => [
        ETIQUETA_BENEFICIARIO[b.tipo],
        b.beneficiario.nombre,
        b.moto?.nombre ?? null,
        b.valor,
        b.delta_version_anterior,
        b.cuenta?.numero_cuenta ? `${b.cuenta.banco ?? ''} ${b.cuenta.numero_cuenta}`.trim() : null,
        ETIQUETA_TRANSFERENCIA[b.estado_transferencia],
        b.referencia,
        b.transferido_en,
      ]),
    };
  }

  private hojaResumen(l: LiquidacionJornada): Hoja {
    const r = l.resumen_final!;
    const filas: [string, string | null][] = [
      ['Total vendido (motos)', r.total_vendido],
      ['Producido del dron', r.producido_dron],
      ['Ingreso dueños', r.ingreso_duenos],
      ['Ingreso empresa (motos)', r.ingreso_empresa_motos],
      ['Ingreso empresa (dron)', r.ingreso_empresa_dron],
      ['Diferencia de gasolina', r.diferencia_gasolina],
      ['Comisión de motoristas', r.comision_motoristas],
      ['Fondo de mantenimiento', r.fondo_mantenimiento],
      ['Pago neto de motoristas', r.pago_neto_motoristas],
      ['Ahorro de empleados', r.ahorro_empleados],
      ['Transferencia a motoristas', r.transferencia_motoristas],
      ['Pago de la planillera', r.pago_planillera],
      ['Costos de operación', r.costos_operacion],
      ['Novedades con ajuste', r.novedades_con_ajuste],
      ['Recargo por medio de pago (datáfono)', r.recargo_medios ?? '0.00'],
      ['Descuadre de caja', r.descuadre_caja],
      ['Total recaudado', r.total_recaudado],
    ];
    return {
      nombre: 'Resumen final',
      columnas: [
        { titulo: 'Concepto', ancho: 32 },
        { titulo: 'Valor', tipo: 'monto' },
      ],
      filas,
      ...(r.total_recaudado === null
        ? { nota: 'El descuadre y el total recaudado aparecen con el arqueo completo.' }
        : {}),
    };
  }
}
