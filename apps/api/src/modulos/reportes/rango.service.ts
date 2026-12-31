// T160 · Reportes por rango de fechas (RF-050): solo liquidaciones definitivas vigentes, salvo que se pida
// incluir las jornadas sin cerrar, que se calculan con la misma consulta de O-11 y marcan el archivo como
// «PRELIMINAR». `documento` arma las hojas; `TrabajosReporte` decide si responde o lo deja en la cola.
import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type {
  LiquidacionJornada,
  ReporteRangoEntrada,
  TipoBeneficiario,
  TipoReporte,
} from '@malibu/contratos';
import { Decimal, aTexto } from '@malibu/dominio';
import { BD_REPORTES, type BaseDatos } from '../../bd/conexion.js';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { ErrorNegocio } from '../../comun/errores.js';
import { CONFIG, type Configuracion } from '../../config.js';
import { EmpresaService } from '../empresa/empresa.service.js';
import { GENERADOR_PDF, type GeneradorPdf } from '../../infra/pdf.js';
import type { MotoristaInstantanea } from '../liquidacion/definitiva.service.js';
import { LiquidacionService } from '../liquidacion/liquidacion.service.js';
import { monto } from '../liquidacion/lineas.js';
import { SISTEMA } from './sistema.js';
import {
  type Celda,
  type ColumnaHoja,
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
import type { ArchivoListo } from './resumen.service.js';

export const TITULO_REPORTE: Record<TipoReporte, string> = {
  'ventas-moto-dia': 'Ventas por moto y por día',
  'ventas-medio': 'Ventas por medio de pago',
  'pagos-beneficiario': 'Pagos por beneficiario',
  'fondo-mantenimiento': 'Fondo de mantenimiento',
  'gasolina-moto': 'Gasolina por moto',
  'diferencia-gasolina': 'Diferencia de gasolina acumulada',
  motoristas: 'Comisión y ahorro por motorista',
  novedades: 'Novedades',
  descuadres: 'Descuadres de caja',
};

interface JornadaRango {
  id: string;
  fecha: string;
  /** 0 = sin cerrar. */
  version: number;
}

/** Una moto en una jornada, de la definitiva guardada o de la preliminar calculada. */
interface MotoDia {
  fecha: string;
  version: number;
  moto: string;
  dueno: string;
  servicios: number;
  minutos: number;
  venta: string;
  empresa: string;
  neto: string;
  galones: string;
  gasolina: string;
  mantenimiento: string;
  ingresoDueno: string;
}

interface Contexto {
  e: ReporteRangoEntrada;
  cerradas: JornadaRango[];
  abiertas: JornadaRango[];
  /** Liquidación calculada de las jornadas sin cerrar, solo si se piden. */
  preliminares: LiquidacionJornada[];
}

const FECHA: ColumnaHoja = { titulo: 'Fecha', tipo: 'fecha', ancho: 12 };
const ESTADO: ColumnaHoja = { titulo: 'Liquidación', ancho: 14 };
const MAX_FILAS_PDF = 5_000;
const estado = (version: number) => (version > 0 ? `Definitiva v${version}` : 'Preliminar');

@Injectable()
export class RangoService {
  constructor(
    private readonly unidad: UnidadDeTrabajo,
    @Inject(BD_REPORTES) private readonly bdReportes: BaseDatos,
    private readonly liquidacion: LiquidacionService,
    @Inject(GENERADOR_PDF) private readonly generador: GeneradorPdf,
    @Inject(CONFIG) private readonly config: Configuracion,
    private readonly empresa: EmpresaService,
  ) {}

  private get bd(): BaseDatos {
    return this.unidad.enTransaccion() ? this.unidad.bd : this.bdReportes;
  }

  async generar(
    tipo: TipoReporte,
    e: ReporteRangoEntrada,
  ): Promise<ArchivoListo & { filas: number }> {
    const d = { ...(await this.documento(tipo, e)), marca: await this.empresa.marca(this.bd) };
    const filas = d.hojas.reduce((t, h) => t + h.filas.length, 0);
    if (e.formato === 'pdf' && filas > MAX_FILAS_PDF) {
      throw new ErrorNegocio(
        422,
        'PDF_DEMASIADO_GRANDE',
        `El reporte supera ${MAX_FILAS_PDF.toLocaleString('es-CO')} filas para PDF: descárguelo en Excel (.xlsx) o reduzca el rango`,
      );
    }
    const zona = this.config.TZ_NEGOCIO;
    const bytes =
      e.formato === 'xlsx'
        ? await libroXlsx(d, zona)
        : await this.generador.generar(htmlReporte(d, zona), { horizontal: true });
    return {
      bytes,
      formato: e.formato,
      nombre: nombreArchivo(tipo, `${e.desde}_${e.hasta}`, e.formato, {
        preliminar: d.preliminar,
      }),
      filas,
    };
  }

  async documento(tipo: TipoReporte, e: ReporteRangoEntrada): Promise<DocumentoReporte> {
    const c = await this.contexto(e);
    const hojas = await this.hojas(tipo, c);
    const n = c.cerradas.length;
    return {
      titulo: TITULO_REPORTE[tipo],
      subtitulo: `Del ${fechaCorta(e.desde)} al ${fechaCorta(e.hasta)} · ${n} ${
        n === 1 ? 'jornada cerrada' : 'jornadas cerradas'
      }${c.preliminares.length > 0 ? ` y ${c.preliminares.length} sin cerrar` : ''}`,
      preliminar: c.preliminares.length > 0,
      hojas,
    };
  }

  private async contexto(e: ReporteRangoEntrada): Promise<Contexto> {
    const filas = await this.bd
      .selectFrom('jornada')
      .select([
        'id',
        sql<string>`to_char(fecha, 'YYYY-MM-DD')`.as('fecha'),
        'estado',
        'version_liquidacion',
      ])
      .where(sql<boolean>`fecha BETWEEN ${e.desde}::date AND ${e.hasta}::date`)
      .orderBy('fecha')
      .execute();
    const cerradas = filas
      .filter((j) => j.estado === 'cerrada' && j.version_liquidacion > 0)
      .map((j) => ({ id: j.id, fecha: j.fecha, version: j.version_liquidacion }));
    const abiertas = e.incluir_preliminar
      ? filas
          .filter((j) => j.estado !== 'cerrada')
          .map((j) => ({ id: j.id, fecha: j.fecha, version: 0 }))
      : [];
    const preliminares: LiquidacionJornada[] = [];
    for (const j of abiertas)
      preliminares.push(await this.liquidacion.obtener(SISTEMA, 'todo', j.id));
    return { e, cerradas, abiertas, preliminares };
  }

  private hojas(tipo: TipoReporte, c: Contexto): Promise<Hoja[]> {
    switch (tipo) {
      case 'ventas-moto-dia':
        return this.ventasMoto(c);
      case 'ventas-medio':
        return this.ventasMedio(c);
      case 'pagos-beneficiario':
        return this.beneficiarios(c);
      case 'fondo-mantenimiento':
        return this.fondo(c);
      case 'gasolina-moto':
        return this.gasolina(c);
      case 'diferencia-gasolina':
        return this.diferencia(c);
      case 'motoristas':
        return this.motoristas(c);
      case 'novedades':
        return this.novedades(c);
      case 'descuadres':
        return this.descuadres(c);
    }
  }

  // Fuentes ----------------------------------------------------------------------------------------

  private async motosDia(c: Contexto): Promise<MotoDia[]> {
    let q = this.bd
      .selectFrom('liquidacion_moto as l')
      .innerJoin('jornada as j', 'j.id', 'l.jornada_id')
      .innerJoin('moto as m', 'm.id', 'l.moto_id')
      .innerJoin('dueno as d', 'd.id', 'm.dueno_id')
      .select([
        sql<string>`to_char(j.fecha, 'YYYY-MM-DD')`.as('fecha'),
        'l.version',
        sql<string>`m.nombre::text`.as('moto'),
        'd.nombre_completo as dueno',
        'l.servicios',
        'l.minutos_facturados as minutos',
        'l.valor_venta as venta',
        'l.ingreso_empresa as empresa',
        'l.neto',
        'l.galones',
        'l.gasolina',
        'l.mantenimiento',
        'l.ingreso_dueno as ingresoDueno',
      ])
      .where('l.vigente', '=', true)
      .where('j.estado', '=', 'cerrada')
      .where(sql<boolean>`j.fecha BETWEEN ${c.e.desde}::date AND ${c.e.hasta}::date`)
      .orderBy('j.fecha')
      .orderBy('m.nombre');
    if (c.e.moto_id) q = q.where('l.moto_id', '=', c.e.moto_id);
    const preliminares = c.preliminares.flatMap((l) =>
      l.por_moto
        .filter((m) => !c.e.moto_id || m.moto.id === c.e.moto_id)
        .map((m) => ({
          fecha: l.jornada.fecha,
          version: 0,
          moto: m.moto.nombre,
          dueno: m.dueno.nombre,
          servicios: m.servicios,
          minutos: m.minutos_facturados,
          venta: m.valor_venta,
          empresa: m.ingreso_empresa,
          neto: m.neto,
          galones: m.galones,
          gasolina: m.gasolina,
          mantenimiento: m.mantenimiento,
          ingresoDueno: m.ingreso_dueno,
        })),
    );
    return porFecha([...(await q.execute()), ...preliminares]);
  }

  /** Ids de las jornadas del reporte (cerradas y, si se piden, sin cerrar), con su versión. */
  private jornadas(c: Contexto): Map<string, JornadaRango> {
    return new Map([...c.cerradas, ...c.abiertas].map((j) => [j.id, j]));
  }

  // Reportes ---------------------------------------------------------------------------------------

  private async ventasMoto(c: Contexto): Promise<Hoja[]> {
    const filas = await this.motosDia(c);
    const cifras: ColumnaHoja[] = [
      { titulo: 'Servicios', tipo: 'numero', sumar: true },
      { titulo: 'Minutos', tipo: 'numero', sumar: true },
      { titulo: 'Venta', tipo: 'monto', sumar: true },
      { titulo: 'Empresa', tipo: 'monto', sumar: true },
      { titulo: 'Neto', tipo: 'monto', sumar: true },
      { titulo: 'Ingreso dueño', tipo: 'monto', sumar: true },
    ];
    const cifrasDe = (f: MotoDia) => [
      f.servicios,
      f.minutos,
      f.venta,
      f.empresa,
      f.neto,
      f.ingresoDueno,
    ];
    return [
      {
        nombre: 'Por día',
        columnas: [FECHA, { titulo: 'Moto', ancho: 20 }, ...cifras, ESTADO],
        filas: filas.map((f) => [f.fecha, f.moto, ...cifrasDe(f), estado(f.version)]),
      },
      {
        nombre: 'Por moto',
        columnas: [{ titulo: 'Moto', ancho: 20 }, { titulo: 'Dueño', ancho: 26 }, ...cifras],
        filas: agrupar(filas, (f) => [f.moto, f.dueno], cifrasDe),
      },
    ];
  }

  private async ventasMedio(c: Contexto): Promise<Hoja[]> {
    const jornadas = this.jornadas(c);
    const pagos = jornadas.size
      ? await this.bd
          .selectFrom('pago as p')
          .innerJoin('medio_pago as mp', 'mp.id', 'p.medio_pago_id')
          .select([
            'p.jornada_id',
            'mp.nombre as medio',
            // El cobro de alquiler y dron son dos filas del mismo pago; una devolución resta, pero no es un pago.
            sql<number>`(count(*) FILTER (WHERE p.pago_principal_id IS NULL AND p.valor > 0))::int`.as(
              'pagos',
            ),
            sql<string>`coalesce(sum(p.valor) FILTER (WHERE p.servicio_id IS NOT NULL), 0)::text`.as(
              'motos',
            ),
            sql<string>`coalesce(sum(p.valor) FILTER (WHERE p.registro_dron_id IS NOT NULL), 0)::text`.as(
              'dron',
            ),
            sql<string>`sum(p.recargo)::text`.as('recargo'),
            sql<string>`sum(p.valor + p.recargo)::text`.as('total'),
          ])
          .where('p.jornada_id', 'in', [...jornadas.keys()])
          .where('p.anulado', '=', false)
          .groupBy(['p.jornada_id', 'mp.nombre', 'mp.orden'])
          .orderBy('mp.orden')
          .execute()
      : [];
    const filas = porFecha(
      pagos.map((p) => ({
        ...p,
        fecha: jornadas.get(p.jornada_id)!.fecha,
        version: jornadas.get(p.jornada_id)!.version,
      })),
    );
    const cifras: ColumnaHoja[] = [
      { titulo: 'Pagos', tipo: 'numero', sumar: true },
      { titulo: 'Motos', tipo: 'monto', sumar: true },
      { titulo: 'Dron', tipo: 'monto', sumar: true },
      { titulo: 'Recargo', tipo: 'monto', sumar: true },
      { titulo: 'Total', tipo: 'monto', sumar: true },
    ];
    const cifrasDe = (f: (typeof filas)[number]) => [f.pagos, f.motos, f.dron, f.recargo, f.total];
    return [
      {
        nombre: 'Por día',
        columnas: [FECHA, { titulo: 'Medio de pago' }, ...cifras, ESTADO],
        filas: filas.map((f) => [f.fecha, f.medio, ...cifrasDe(f), estado(f.version)]),
      },
      {
        nombre: 'Por medio',
        columnas: [{ titulo: 'Medio de pago' }, ...cifras],
        filas: agrupar(filas, (f) => [f.medio], cifrasDe),
      },
    ];
  }

  private async beneficiarios(c: Contexto): Promise<Hoja[]> {
    const tipo = c.e.tipo_beneficiario;
    let q = this.bd
      .selectFrom('liquidacion_beneficiario as b')
      .innerJoin('jornada as j', 'j.id', 'b.jornada_id')
      .leftJoin('dueno as d', 'd.id', 'b.dueno_id')
      .leftJoin('empleado as e', 'e.id', 'b.empleado_id')
      .leftJoin('moto as m', 'm.id', 'b.moto_id')
      .select([
        sql<string>`to_char(j.fecha, 'YYYY-MM-DD')`.as('fecha'),
        'b.version',
        'b.tipo',
        sql<string | null>`coalesce(d.nombre_completo, e.nombre_completo, b.operador_nombre)`.as(
          'beneficiario',
        ),
        sql<string | null>`m.nombre::text`.as('moto'),
        'b.valor',
        'b.estado_transferencia as estado',
        'b.referencia',
        'b.transferido_en as transferido',
      ])
      .where('b.vigente', '=', true)
      .where('j.estado', '=', 'cerrada')
      .where(sql<boolean>`j.fecha BETWEEN ${c.e.desde}::date AND ${c.e.hasta}::date`)
      .orderBy('j.fecha')
      .orderBy('b.tipo');
    if (tipo) q = q.where('b.tipo', '=', tipo);
    if (c.e.empleado_id) q = q.where('b.empleado_id', '=', c.e.empleado_id);
    const guardadas = (await q.execute()).map((f) => ({
      ...f,
      beneficiario: f.beneficiario ?? f.moto ?? ETIQUETA_BENEFICIARIO[f.tipo],
    }));
    const preliminares = c.preliminares.flatMap((l) =>
      l.beneficiarios
        .filter(
          (b) =>
            (!tipo || b.tipo === tipo) &&
            (!c.e.empleado_id || b.beneficiario.id === c.e.empleado_id),
        )
        .map((b) => ({
          fecha: l.jornada.fecha,
          version: 0,
          tipo: b.tipo as TipoBeneficiario,
          beneficiario: b.moto?.nombre ?? b.beneficiario.nombre,
          moto: b.moto?.nombre ?? null,
          valor: b.valor,
          estado: b.estado_transferencia,
          referencia: null,
          transferido: null,
        })),
    );
    const filas = porFecha([...guardadas, ...preliminares]);
    const segun = (e: string) => (f: (typeof filas)[number]) => (f.estado === e ? f.valor : '0');
    return [
      {
        nombre: 'Detalle',
        columnas: [
          FECHA,
          { titulo: 'Tipo', ancho: 24 },
          { titulo: 'Beneficiario', ancho: 28 },
          { titulo: 'Valor', tipo: 'monto', sumar: true },
          { titulo: 'Estado' },
          { titulo: 'Referencia' },
          { titulo: 'Transferido', tipo: 'instante', ancho: 17 },
          ESTADO,
        ],
        filas: filas.map((f) => [
          f.fecha,
          ETIQUETA_BENEFICIARIO[f.tipo],
          f.beneficiario,
          f.valor,
          ETIQUETA_TRANSFERENCIA[f.estado],
          f.referencia,
          f.transferido,
          estado(f.version),
        ]),
      },
      {
        nombre: 'Por beneficiario',
        columnas: [
          { titulo: 'Tipo', ancho: 24 },
          { titulo: 'Beneficiario', ancho: 28 },
          { titulo: 'Total', tipo: 'monto', sumar: true },
          { titulo: 'Transferido', tipo: 'monto', sumar: true },
          { titulo: 'Pendiente', tipo: 'monto', sumar: true },
          { titulo: 'Retenido', tipo: 'monto', sumar: true },
        ],
        filas: agrupar(
          filas,
          (f) => [ETIQUETA_BENEFICIARIO[f.tipo], f.beneficiario],
          (f) => [f.valor, segun('transferido')(f), segun('pendiente')(f), segun('retenido')(f)],
        ),
        nota: 'La empresa, la diferencia de gasolina, los costos, el fondo y el ahorro retenido no se transfieren: solo suman en el total.',
      },
    ];
  }

  private async fondo(c: Contexto): Promise<Hoja[]> {
    const filas = await this.motosDia(c);
    const bd = this.bd;
    const [saldo, aportes] = await Promise.all([
      bd.selectFrom('v_fondo_mantenimiento').select('saldo_acumulado').executeTakeFirst(),
      bd
        .selectFrom('v_fondo_mantenimiento_aportes as a')
        .innerJoin('moto as m', 'm.id', 'a.moto_id')
        .select(['a.moto_id', sql<string>`m.nombre::text`.as('moto'), 'a.aportado'])
        .orderBy('m.nombre')
        .execute(),
    ]);
    const enRango = new Map<string, Decimal>();
    for (const f of filas)
      enRango.set(f.moto, (enRango.get(f.moto) ?? new Decimal(0)).plus(f.mantenimiento));
    const acumulado = new Map(
      aportes
        .filter((a) => !c.e.moto_id || a.moto_id === c.e.moto_id)
        .map((a) => [a.moto, monto(a.aportado)]),
    );
    const motos = [...new Set([...acumulado.keys(), ...enRango.keys()])].sort((a, b) =>
      a.localeCompare(b, 'es'),
    );
    return [
      {
        nombre: 'Por moto',
        columnas: [
          { titulo: 'Moto', ancho: 20 },
          { titulo: 'Aporte en el rango', tipo: 'monto', sumar: true },
          { titulo: 'Aporte acumulado', tipo: 'monto', sumar: true },
        ],
        filas: motos.map((m) => [
          m,
          aTexto(enRango.get(m) ?? new Decimal(0)),
          acumulado.get(m) ?? '0.00',
        ]),
        nota: 'El fondo es una bolsa común de la flota: el aporte de cada moto es un detalle informativo.',
      },
      {
        nombre: 'Aportes por día',
        columnas: [
          FECHA,
          { titulo: 'Moto', ancho: 20 },
          { titulo: 'Aporte', tipo: 'monto', sumar: true },
          ESTADO,
        ],
        filas: filas
          .filter((f) => !new Decimal(f.mantenimiento).isZero())
          .map((f) => [f.fecha, f.moto, f.mantenimiento, estado(f.version)]),
      },
      {
        nombre: 'Saldo',
        columnas: [
          { titulo: 'Concepto', ancho: 44 },
          { titulo: 'Valor', tipo: 'monto' },
        ],
        filas: [
          ['Saldo de la bolsa común (todas las motos, a hoy)', monto(saldo?.saldo_acumulado)],
        ],
        nota: 'Suma de los aportes en liquidaciones definitivas. Los usos del fondo aún no se registran en el sistema.',
      },
    ];
  }

  private async gasolina(c: Contexto): Promise<Hoja[]> {
    const filas = (await this.motosDia(c)).filter((f) => !new Decimal(f.galones).isZero());
    const cifras: ColumnaHoja[] = [
      { titulo: 'Galones', tipo: 'decimal', sumar: true },
      { titulo: 'Gasolina (precio fijo)', tipo: 'monto', sumar: true },
    ];
    const cifrasDe = (f: MotoDia) => [f.galones, f.gasolina];
    return [
      {
        nombre: 'Por día',
        columnas: [FECHA, { titulo: 'Moto', ancho: 20 }, ...cifras, ESTADO],
        filas: filas.map((f) => [f.fecha, f.moto, ...cifrasDe(f), estado(f.version)]),
      },
      {
        nombre: 'Por moto',
        columnas: [{ titulo: 'Moto', ancho: 20 }, { titulo: 'Dueño', ancho: 26 }, ...cifras],
        filas: agrupar(filas, (f) => [f.moto, f.dueno], cifrasDe),
      },
    ];
  }

  private async diferencia(c: Contexto): Promise<Hoja[]> {
    const bd = this.bd;
    const [anterior, guardadas] = await Promise.all([
      bd
        .selectFrom('liquidacion_beneficiario as b')
        .innerJoin('jornada as j', 'j.id', 'b.jornada_id')
        .select(sql<string>`coalesce(sum(b.valor), 0)::text`.as('total'))
        .where('b.vigente', '=', true)
        .where('b.tipo', '=', 'diferencia_gasolina')
        .where(sql<boolean>`j.fecha < ${c.e.desde}::date`)
        .executeTakeFirstOrThrow(),
      sql<{
        fecha: string;
        version: number;
        galones: string;
        fijo: string | null;
        real: string | null;
        diferencia: string;
      }>`
        SELECT to_char(j.fecha, 'YYYY-MM-DD') AS fecha, j.version_liquidacion AS version,
               coalesce((SELECT sum(l.galones) FROM alquiler.liquidacion_moto l
                          WHERE l.jornada_id = j.id AND l.vigente), 0)::text AS galones,
               j.parametros_snapshot->'parametros'->>'gasolina.precio_fijo_galon' AS fijo,
               j.precio_real_galon::text AS real,
               coalesce((SELECT sum(b.valor) FROM alquiler.liquidacion_beneficiario b
                          WHERE b.jornada_id = j.id AND b.vigente
                            AND b.tipo = 'diferencia_gasolina'), 0)::text AS diferencia
          FROM alquiler.jornada j
         WHERE j.estado = 'cerrada' AND j.version_liquidacion > 0
           AND j.fecha BETWEEN ${c.e.desde}::date AND ${c.e.hasta}::date
         ORDER BY j.fecha`.execute(bd),
    ]);
    const preliminares = c.preliminares.map((l) => ({
      fecha: l.jornada.fecha,
      version: 0,
      galones: aTexto(l.por_moto.reduce((t, m) => t.plus(m.galones), new Decimal(0))),
      fijo: l.fondos!.gasolina.precio_fijo,
      real: l.fondos!.gasolina.precio_real,
      diferencia: l.fondos!.gasolina.diferencia_dia,
    }));
    let acumulado = new Decimal(anterior.total);
    return [
      {
        nombre: 'Diferencia de gasolina',
        columnas: [
          FECHA,
          { titulo: 'Galones', tipo: 'decimal', sumar: true },
          { titulo: 'Precio fijo', tipo: 'monto' },
          { titulo: 'Precio real', tipo: 'monto' },
          { titulo: 'Diferencia del día', tipo: 'monto', sumar: true },
          { titulo: 'Acumulada', tipo: 'monto' },
          ESTADO,
        ],
        filas: porFecha([...guardadas.rows, ...preliminares]).map((f) => {
          acumulado = acumulado.plus(f.diferencia);
          return [
            f.fecha,
            f.galones,
            f.fijo,
            f.real,
            f.diferencia,
            aTexto(acumulado),
            estado(f.version),
          ];
        }),
        nota: `Acumulada antes del ${fechaCorta(c.e.desde)}: ${Math.round(Number(anterior.total)).toLocaleString('es-CO')} pesos. Diferencia = galones × (precio fijo − precio real del día).`,
      },
    ];
  }

  private async motoristas(c: Contexto): Promise<Hoja[]> {
    // Lee las instantáneas inmutables en un solo lote (elimina N+1 de hasta 366 días, PERF-03).
    const cerradasIds = c.cerradas.map((j) => j.id);
    const cerradasPorId = new Map(c.cerradas.map((j) => [j.id, j]));
    const instantaneas = cerradasIds.length
      ? await this.bd
          .selectFrom('liquidacion_version as lv')
          .innerJoin('jornada as j', (join) =>
            join
              .onRef('j.id', '=', 'lv.jornada_id')
              .onRef('j.version_liquidacion', '=', 'lv.version'),
          )
          .select(['lv.jornada_id', 'lv.version', 'lv.motoristas'])
          .where('lv.jornada_id', 'in', cerradasIds)
          .execute()
      : [];
    const instantaneaPorId = new Map(instantaneas.map((r) => [r.jornada_id, r]));

    type FilaMot = {
      motorista: { id: string; nombre: string };
      comision: string;
      mantenimiento: string;
      neto: string;
      ahorro: string;
      transferencia: string;
      fecha: string;
      version: number;
    };
    const crudas: FilaMot[] = [];
    for (const l of c.preliminares) {
      for (const m of l.motoristas) {
        if (c.e.empleado_id && m.motorista.id !== c.e.empleado_id) continue;
        crudas.push({
          motorista: m.motorista,
          comision: m.comision,
          mantenimiento: m.mantenimiento,
          neto: m.neto,
          ahorro: m.ahorro,
          transferencia: m.transferencia,
          fecha: l.jornada.fecha,
          version: l.version,
        });
      }
    }
    for (const j of c.cerradas) {
      const snap = instantaneaPorId.get(j.id);
      if (snap) {
        const lista = snap.motoristas as unknown as MotoristaInstantanea[];
        for (const m of lista) {
          if (c.e.empleado_id && m.motorista.id !== c.e.empleado_id) continue;
          crudas.push({
            motorista: m.motorista,
            comision: m.comision,
            mantenimiento: m.mantenimiento,
            neto: m.neto,
            ahorro: m.ahorro,
            transferencia: m.transferencia,
            fecha: cerradasPorId.get(j.id)!.fecha,
            version: snap.version,
          });
        }
      } else {
        // Respaldo para jornadas históricas sembradas antes de `liquidacion_version`.
        const l = await this.liquidacion.obtener(SISTEMA, 'todo', j.id);
        for (const m of l.motoristas) {
          if (c.e.empleado_id && m.motorista.id !== c.e.empleado_id) continue;
          crudas.push({
            motorista: m.motorista,
            comision: m.comision,
            mantenimiento: m.mantenimiento,
            neto: m.neto,
            ahorro: m.ahorro,
            transferencia: m.transferencia,
            fecha: l.jornada.fecha,
            version: l.version,
          });
        }
      }
    }
    const filas = porFecha(crudas);
    const empleadoIds = [...new Set(filas.map((f) => f.motorista.id))];
    const saldosFilas = empleadoIds.length
      ? await this.bd
          .selectFrom('v_ahorro_motorista')
          .select(['empleado_id', 'retenido_acumulado'])
          .where('empleado_id', 'in', empleadoIds)
          .execute()
      : [];
    const saldoPorId = new Map(
      saldosFilas.map((s) => [s.empleado_id!, monto(s.retenido_acumulado)]),
    );
    const saldo = new Map(
      filas.map((f) => [f.motorista.nombre, saldoPorId.get(f.motorista.id) ?? '0.00']),
    );
    const cifras: ColumnaHoja[] = [
      { titulo: 'Comisión', tipo: 'monto', sumar: true },
      { titulo: 'Mantenimiento', tipo: 'monto', sumar: true },
      { titulo: 'Pago neto', tipo: 'monto', sumar: true },
      { titulo: 'Ahorro retenido', tipo: 'monto', sumar: true },
      { titulo: 'Transferencia', tipo: 'monto', sumar: true },
    ];
    const cifrasDe = (f: (typeof filas)[number]) => [
      f.comision,
      f.mantenimiento,
      f.neto,
      f.ahorro,
      f.transferencia,
    ];
    return [
      {
        nombre: 'Por motorista',
        columnas: [
          { titulo: 'Motorista', ancho: 28 },
          ...cifras,
          { titulo: 'Saldo de ahorro (a hoy)', tipo: 'monto', sumar: true },
        ],
        filas: agrupar(filas, (f) => [f.motorista.nombre], cifrasDe).map((f) => [
          ...f,
          saldo.get(String(f[0])) ?? '0.00',
        ]),
        nota: 'El saldo de ahorro no descuenta las entregas hechas al motorista: se llevan por fuera del sistema.',
      },
      {
        nombre: 'Por día',
        columnas: [FECHA, { titulo: 'Motorista', ancho: 28 }, ...cifras, ESTADO],
        filas: filas.map((f) => [f.fecha, f.motorista.nombre, ...cifrasDe(f), estado(f.version)]),
      },
    ];
  }

  private async novedades(c: Contexto): Promise<Hoja[]> {
    const jornadas = this.jornadas(c);
    let q = this.bd
      .selectFrom('novedad as n')
      .innerJoin('jornada as j', 'j.id', 'n.jornada_id')
      .innerJoin('tipo_novedad as t', 't.id', 'n.tipo_novedad_id')
      .leftJoin('moto as m', 'm.id', 'n.moto_id')
      .leftJoin('usuario as u', 'u.id', 'n.reportado_por')
      .select([
        sql<string>`to_char(j.fecha, 'YYYY-MM-DD')`.as('fecha'),
        'n.reportado_en',
        't.nombre as tipo',
        sql<string | null>`m.nombre::text`.as('moto'),
        'n.descripcion',
        'n.estado',
        sql<string>`n.valor_ajuste::text`.as('ajuste'),
        'u.nombre_completo as reporto',
        'n.comentario_resolucion as resolucion',
      ])
      .where('n.jornada_id', 'in', idsDe(jornadas))
      .orderBy('j.fecha')
      .orderBy('n.reportado_en');
    if (c.e.moto_id) q = q.where('n.moto_id', '=', c.e.moto_id);
    const filas = await q.execute();
    return [
      {
        nombre: 'Novedades',
        columnas: [
          FECHA,
          { titulo: 'Reportada', tipo: 'instante', ancho: 17 },
          { titulo: 'Tipo' },
          { titulo: 'Moto', ancho: 20 },
          { titulo: 'Descripción', ancho: 40 },
          { titulo: 'Estado' },
          { titulo: 'Ajuste', tipo: 'monto', sumar: true },
          { titulo: 'Reportó', ancho: 24 },
          { titulo: 'Resolución', ancho: 30 },
        ],
        filas: filas.map((n) => [
          n.fecha,
          n.reportado_en,
          n.tipo,
          n.moto,
          n.descripcion,
          ETIQUETA_NOVEDAD[n.estado],
          n.ajuste,
          n.reporto,
          n.resolucion,
        ]),
      },
    ];
  }

  private async descuadres(c: Contexto): Promise<Hoja[]> {
    const filas = await this.bd
      .selectFrom('cierre_caja_medio as cm')
      .innerJoin('jornada as j', 'j.id', 'cm.jornada_id')
      .innerJoin('medio_pago as mp', 'mp.id', 'cm.medio_pago_id')
      .leftJoin('novedad as n', 'n.id', 'cm.novedad_id')
      .leftJoin('empleado as e', 'e.id', 'n.responsable_empleado')
      .select([
        sql<string>`to_char(j.fecha, 'YYYY-MM-DD')`.as('fecha'),
        'mp.nombre as medio',
        sql<string>`cm.valor_esperado::text`.as('esperado'),
        sql<string | null>`cm.valor_contado::text`.as('contado'),
        sql<string>`cm.diferencia::text`.as('diferencia'),
        'e.nombre_completo as responsable',
        'n.descripcion',
        'n.estado',
      ])
      .where('cm.jornada_id', 'in', idsDe(this.jornadas(c)))
      .where('cm.diferencia', '<>', '0')
      .orderBy('j.fecha')
      .orderBy('mp.orden')
      .execute();
    return [
      {
        nombre: 'Descuadres',
        columnas: [
          FECHA,
          { titulo: 'Medio de pago' },
          { titulo: 'Esperado', tipo: 'monto', sumar: true },
          { titulo: 'Contado', tipo: 'monto', sumar: true },
          { titulo: 'Diferencia', tipo: 'monto', sumar: true },
          { titulo: 'Responsable', ancho: 24 },
          { titulo: 'Explicación', ancho: 40 },
          { titulo: 'Novedad' },
        ],
        filas: filas.map((f) => [
          f.fecha,
          f.medio,
          f.esperado,
          f.contado,
          f.diferencia,
          f.responsable,
          f.descripcion,
          f.estado ? ETIQUETA_NOVEDAD[f.estado] : 'Dentro de la tolerancia',
        ]),
      },
    ];
  }
}

const NINGUNA = '00000000-0000-0000-0000-000000000000';
/** `IN ()` no es válido en SQL: sin jornadas se filtra por un id que no existe. */
const idsDe = (m: ReadonlyMap<string, unknown>) => (m.size ? [...m.keys()] : [NINGUNA]);

function porFecha<T extends { fecha: string }>(filas: T[]): T[] {
  return filas.sort((a, b) => a.fecha.localeCompare(b.fecha));
}

/** Suma las cifras por grupo, en orden alfabético de los rótulos. */
function agrupar<T>(
  filas: readonly T[],
  rotulos: (f: T) => string[],
  cifras: (f: T) => (string | number)[],
): Celda[][] {
  const grupos = new Map<string, { rotulos: string[]; sumas: Decimal[] }>();
  for (const f of filas) {
    const r = rotulos(f);
    const clave = r.join('\u0000');
    const valores = cifras(f);
    const g = grupos.get(clave) ?? { rotulos: r, sumas: valores.map(() => new Decimal(0)) };
    valores.forEach((v, i) => (g.sumas[i] = g.sumas[i]!.plus(v)));
    grupos.set(clave, g);
  }
  return [...grupos.entries()]
    .sort(([a], [b]) => a.localeCompare(b, 'es'))
    .map(([, g]) => [
      ...g.rotulos,
      ...g.sumas.map((s) => (s.isInteger() ? s.toFixed(0) : s.toFixed(2))),
    ]);
}
