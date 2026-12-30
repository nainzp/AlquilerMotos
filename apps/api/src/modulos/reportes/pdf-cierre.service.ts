// T138, T140 · PDF del cierre y de cada dueño (RF-045): arma los datos de la versión definitiva vN,
// imprime las plantillas, guarda los archivos en el almacenamiento privado y los registra en `archivo`.
// Los entrega por la API con el alcance de cada rol; si un PDF aún no existe (la cola no ha corrido o
// falló), lo genera en el momento.
import { Inject, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { sql } from 'kysely';
import type { FirmaCierre } from '@malibu/contratos';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { ErrorAcceso, ErrorNegocio } from '../../comun/errores.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { CONFIG, type Configuracion } from '../../config.js';
import { EmpresaService } from '../empresa/empresa.service.js';
import { ALMACEN, type AlmacenObjetos } from '../../infra/almacen.js';
import { GENERADOR_PDF, type GeneradorPdf } from '../../infra/pdf.js';
import { CajaService } from '../caja/caja.service.js';
import { clavePdf } from '../cierre/pdf-claves.js';
import { ROL_ETAPA } from '../cierre/verificacion.service.js';
import { usoDeMotos } from '../jornadas/uso-motos.js';
import { LiquidacionService } from '../liquidacion/liquidacion.service.js';
import { plantillaCierre } from './plantillas/cierre.js';
import { plantillaDueno } from './plantillas/dueno.js';
import { SISTEMA } from './sistema.js';

export interface PdfListo {
  bytes: Uint8Array;
  nombre: string;
  fecha: string;
  version: number;
}

@Injectable()
export class PdfCierreService {
  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly liquidacion: LiquidacionService,
    private readonly caja: CajaService,
    @Inject(ALMACEN) private readonly almacen: AlmacenObjetos,
    @Inject(GENERADOR_PDF) private readonly generador: GeneradorPdf,
    @Inject(CONFIG) private readonly config: Configuracion,
    private readonly empresa: EmpresaService,
  ) {}

  /** Trabajo `pdf-cierre`: el PDF del cierre y los de los dueños de la versión (los que falten). */
  async generarTodos(jornadaId: string, version: number): Promise<void> {
    const datos = await this.datos(jornadaId, version);
    await this.cierre(datos);
    for (const d of datos.duenos) await this.dueno(datos, d.id);
  }

  /** `GET /jornadas/{id}/reportes/cierre.pdf` (ADM, SEC, JP). */
  async descargarCierre(
    usuario: UsuarioSesion,
    jornadaId: string,
    pedida?: number,
  ): Promise<PdfListo> {
    if (!['administrador', 'secretaria', 'jefe_playa'].includes(usuario.rol)) {
      throw new ErrorAcceso('FUERA_DE_ALCANCE', 'El PDF del cierre es de la oficina');
    }
    const { fecha, version } = await this.version(jornadaId, pedida);
    const clave = clavePdf.cierre(jornadaId, version);
    let bytes = await this.leer(clave);
    if (!bytes) bytes = await this.cierre(await this.datos(jornadaId, version));
    return { bytes, nombre: `cierre-${fecha}-v${version}.pdf`, fecha, version };
  }

  /** `GET /jornadas/{id}/reportes/duenos/{dueno_id}.pdf`: la oficina, o el dueño el suyo. */
  async descargarDueno(
    usuario: UsuarioSesion,
    jornadaId: string,
    duenoId: string,
    pedida?: number,
  ): Promise<PdfListo> {
    const oficina = ['administrador', 'secretaria', 'jefe_playa'].includes(usuario.rol);
    if (!oficina && !(usuario.rol === 'dueno' && usuario.duenoId === duenoId)) {
      throw new ErrorAcceso('FUERA_DE_ALCANCE', 'Solo puede descargar su propia liquidación');
    }
    const { fecha, version } = await this.version(jornadaId, pedida);
    const clave = clavePdf.dueno(jornadaId, version, duenoId);
    let bytes = await this.leer(clave);
    if (!bytes) {
      const datos = await this.datos(jornadaId, version);
      if (!datos.duenos.some((d) => d.id === duenoId)) {
        throw new ErrorNegocio(404, 'NO_ENCONTRADO', 'El dueño no tiene motos en esta jornada');
      }
      bytes = await this.dueno(datos, duenoId);
    }
    return {
      bytes,
      nombre: `liquidacion-${fecha}-v${version}-${duenoId.slice(0, 8)}.pdf`,
      fecha,
      version,
    };
  }

  private async version(jornadaId: string, pedida?: number) {
    const j = await this.unidad.bd
      .selectFrom('jornada')
      .select([sql<string>`to_char(fecha, 'YYYY-MM-DD')`.as('fecha'), 'version_liquidacion'])
      .where('id', '=', jornadaId)
      .executeTakeFirst();
    if (!j) throw new ErrorNegocio(404, 'NO_ENCONTRADO', 'La jornada no existe');
    if (j.version_liquidacion === 0) {
      throw new ErrorNegocio(409, 'SIN_CIERRE', 'La jornada no tiene un cierre aprobado');
    }
    const version = pedida ?? j.version_liquidacion;
    if (version > j.version_liquidacion) {
      throw new ErrorNegocio(
        404,
        'VERSION_INEXISTENTE',
        `La jornada no tiene la versión ${version}`,
      );
    }
    return { fecha: j.fecha, version };
  }

  private async leer(clave: string): Promise<Uint8Array | null> {
    const archivo = await this.unidad.bd
      .selectFrom('archivo')
      .select('id')
      .where('clave_objeto', '=', clave)
      .executeTakeFirst();
    return archivo ? this.almacen.leer(clave) : null;
  }

  /** Datos comunes a los PDF de una versión. */
  private async datos(jornadaId: string, version: number) {
    const bd = this.unidad.bd;
    const liquidacion = await this.liquidacion.obtener(SISTEMA, undefined, jornadaId, version);
    const [caja, servicios, novedades, dron, uso, firmas, jornadaRow] = await Promise.all([
      this.caja.obtener(jornadaId),
      bd
        .selectFrom('servicio as s')
        .innerJoin('moto as m', 'm.id', 's.moto_id')
        .innerJoin('plan_tarifa as pt', 'pt.id', 's.plan_tarifa_id')
        .leftJoin('empleado as e', 'e.id', 's.motorista_id')
        .leftJoin('registro_dron as rd', (j) =>
          j.onRef('rd.servicio_id', '=', 's.id').on('rd.anulado', '=', false),
        )
        .select([
          'm.id as moto_id',
          'pt.nombre as plan',
          'm.nombre as moto',
          'e.nombre_completo as motorista',
          's.salida_en',
          's.llegada_en',
          's.minutos_reales',
          'rd.valor_producido as dron',
          's.minutos_contratados',
          's.minutos_exceso',
          's.minutos_exonerados',
          's.exoneracion_motivo',
          sql<
            string | null
          >`(SELECT string_agg(ma.nombre::text || ' → ' || mn.nombre::text || ' (' || mc.nombre
                 || CASE WHEN cm.nota IS NULL THEN '' ELSE ': ' || cm.nota END || ')', '; ' ORDER BY cm.cambiado_en)
              FROM alquiler.servicio_cambio_moto cm
              JOIN alquiler.moto ma ON ma.id = cm.moto_anterior_id
              JOIN alquiler.moto mn ON mn.id = cm.moto_nueva_id
              JOIN alquiler.motivo_cambio_moto mc ON mc.id = cm.motivo_id
             WHERE cm.servicio_id = s.id)`.as('cambios'),
          sql<string>`s.valor_total::text`.as('valor'),
          's.estado',
        ])
        .where('s.jornada_id', '=', jornadaId)
        .where('s.estado', '<>', 'anulado')
        .orderBy('m.nombre')
        .orderBy('s.salida_en')
        .execute(),
      bd
        .selectFrom('novedad as n')
        .innerJoin('tipo_novedad as t', 't.id', 'n.tipo_novedad_id')
        .leftJoin('moto as m', 'm.id', 'n.moto_id')
        .select([
          't.nombre as tipo',
          'm.nombre as moto',
          'n.descripcion',
          'n.estado',
          sql<string>`n.valor_ajuste::text`.as('valor_ajuste'),
        ])
        .where('n.jornada_id', '=', jornadaId)
        .orderBy('n.reportado_en')
        .execute(),
      bd
        .selectFrom('registro_dron')
        .select([
          'operador_nombre',
          sql<string>`valor_producido::text`.as('valor'),
          sql<string>`valor_empresa::text`.as('empresa'),
          'recaudo_en_caja',
        ])
        .where('jornada_id', '=', jornadaId)
        .where('anulado', '=', false)
        .execute(),
      usoDeMotos(bd, jornadaId),
      this.firmasDeVersion(jornadaId, version),
      bd
        .selectFrom('jornada')
        .select([
          sql<string | null>`parametros_snapshot->'parametros'->>'mantenimiento.porcentaje'`.as(
            'pct_mantenimiento',
          ),
          sql<string | null>`parametros_snapshot->'parametros'->>'motorista.porcentaje'`.as(
            'pct_motorista',
          ),
        ])
        .where('id', '=', jornadaId)
        .executeTakeFirst(),
    ]);
    const aprobacion = firmas.find((f) => f.etapa === 'aprobacion');
    const duenos = [
      ...new Map(liquidacion.por_moto.map((m) => [m.dueno.id, m.dueno.nombre])).entries(),
    ].map(([id, nombre]) => ({ id, nombre }));
    return {
      jornadaId,
      version,
      fecha: liquidacion.jornada.fecha,
      liquidacion,
      caja,
      servicios: servicios.map((s) => ({
        moto_id: s.moto_id,
        plan: s.plan,
        moto: s.moto,
        motorista: s.motorista,
        salida_en: s.salida_en,
        llegada_en: s.llegada_en,
        minutos: s.minutos_contratados + s.minutos_exceso,
        minutos_reales: s.minutos_reales,
        notas: [
          ...(s.cambios ? [`Cambio de moto: ${s.cambios}`] : []),
          ...(s.minutos_exonerados > 0
            ? [`${s.minutos_exonerados} min de más sin cobrar: ${s.exoneracion_motivo ?? ''}`]
            : []),
        ],
        dron: s.dron,
        valor: s.valor,
        estado: s.estado,
      })),
      novedades,
      dron: dron.map((x) => ({
        operador: x.operador_nombre,
        valor: x.valor,
        empresa: x.empresa,
        en_caja: x.recaudo_en_caja,
      })),
      uso,
      firmas,
      hash: aprobacion?.hash_resumen ?? '',
      duenos,
      pctMantenimiento: jornadaRow?.pct_mantenimiento ?? '10',
      pctMotorista: jornadaRow?.pct_motorista ?? '20',
    };
  }

  /**
   * Firmas de la versión: por etapa, la última (una devolución o un cambio de datos las invalida y se
   * vuelven a firmar). Al reabrir, las de vN quedan sin vigencia pero siguen siendo las de su PDF.
   */
  private async firmasDeVersion(jornadaId: string, version: number): Promise<FirmaCierre[]> {
    const filas = await this.unidad.bd
      .selectFrom('firma_jornada as f')
      .innerJoin('usuario as u', 'u.id', 'f.usuario_id')
      .select([
        'f.etapa',
        'f.usuario_id',
        'u.nombre_completo',
        'u.rol',
        'f.firmado_en',
        'f.hash_resumen',
        'f.comentario',
      ])
      .where('f.jornada_id', '=', jornadaId)
      .where('f.version_liquidacion', '=', version)
      .orderBy('f.firmado_en', 'desc')
      .execute();
    const ultimasPorEtapa = new Map<string, (typeof filas)[number]>();
    for (const f of filas) if (!ultimasPorEtapa.has(f.etapa)) ultimasPorEtapa.set(f.etapa, f);
    const elegidas = [...ultimasPorEtapa.values()].reverse();
    return elegidas.map((f) => ({
      etapa: f.etapa,
      firmante: { id: f.usuario_id, nombre: f.nombre_completo },
      firmado_en: new Date(f.firmado_en).toISOString(),
      hash_resumen: f.hash_resumen,
      comentario: f.comentario,
      excepcion:
        f.rol !== ROL_ETAPA[f.etapa] ||
        elegidas.filter((x) => x.usuario_id === f.usuario_id).length > 1,
    }));
  }

  private async cierre(d: Awaited<ReturnType<PdfCierreService['datos']>>): Promise<Uint8Array> {
    const html = plantillaCierre({
      fecha: d.fecha,
      version: d.version,
      zona: this.config.TZ_NEGOCIO,
      liquidacion: d.liquidacion,
      caja: d.caja,
      servicios: d.servicios,
      novedades: d.novedades,
      dron: d.dron,
      uso: d.uso,
      firmas: d.firmas,
      hash: d.hash,
      generado_en: new Date(),
      pct_mantenimiento: d.pctMantenimiento,
      marca: await this.empresa.marca(),
    });
    const clave = clavePdf.cierre(d.jornadaId, d.version);
    return this.guardar(clave, 'pdf_cierre', `cierre-${d.fecha}-v${d.version}.pdf`, html, true);
  }

  private async dueno(
    d: Awaited<ReturnType<PdfCierreService['datos']>>,
    duenoId: string,
  ): Promise<Uint8Array> {
    const dueno = d.duenos.find((x) => x.id === duenoId)!;
    const html = plantillaDueno({
      fecha: d.fecha,
      version: d.version,
      zona: this.config.TZ_NEGOCIO,
      dueno,
      motos: d.liquidacion.por_moto.filter((m) => m.dueno.id === duenoId),
      servicios: d.servicios,
      lineas: d.liquidacion.beneficiarios.filter(
        (l) => l.tipo === 'dueno' && l.beneficiario.id === duenoId,
      ),
      fondo: d.liquidacion.fondos
        ? {
            por_moto: d.liquidacion.por_moto
              .filter((m) => m.dueno.id === duenoId)
              .map((m) => ({ moto: m.moto.nombre, aporte_dia: m.mantenimiento })),
            saldo: d.liquidacion.fondos.mantenimiento.saldo,
          }
        : null,
      firmas: d.firmas,
      hash: d.hash,
      generado_en: new Date(),
      pct_motorista: d.pctMotorista,
      marca: await this.empresa.marca(),
    });
    const clave = clavePdf.dueno(d.jornadaId, d.version, duenoId);
    return this.guardar(
      clave,
      'pdf_dueno',
      `liquidacion-${d.fecha}-v${d.version}.pdf`,
      html,
      false,
    );
  }

  /** Imprime, guarda y registra el PDF; si ya existe (otro proceso lo generó), lo devuelve. */
  private async guardar(
    clave: string,
    tipo: 'pdf_cierre' | 'pdf_dueno',
    nombre: string,
    html: string,
    horizontal: boolean,
  ): Promise<Uint8Array> {
    const existente = await this.leer(clave);
    if (existente) return existente;
    const bytes = await this.generador.generar(html, { horizontal });
    await this.almacen.guardar(clave, 'application/pdf', bytes);
    await this.unidad.bd
      .insertInto('archivo')
      .values({
        tipo,
        clave_objeto: clave,
        nombre_original: nombre,
        mime: 'application/pdf',
        tamano_bytes: bytes.byteLength,
        sha256: createHash('sha256').update(bytes).digest('hex'),
        subido_por: null,
      })
      .onConflict((oc) => oc.column('clave_objeto').doNothing())
      .execute();
    return bytes;
  }
}
