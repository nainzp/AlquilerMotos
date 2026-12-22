// T160 · Solicitud de los reportes por rango (RF-050, RNF-04): responde el archivo si sale en 30 segundos;
// si no, lo deja en la cola `reporte-rango`, guarda el resultado en el almacenamiento privado y avisa por
// la campana. El estado de cada trabajo queda en `trabajo_reporte` y solo lo ve quien lo pidió.
import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'kysely';
import {
  type ExportacionPropia,
  type HistorialExportaciones,
  ReporteRangoEntrada,
  TipoReporte,
  type TrabajoReporte,
} from '@malibu/contratos';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { ErrorAcceso } from '../../comun/errores.js';
import { iso, noEncontrado } from '../../comun/listados.js';
import { registrarEventoSeguridad } from '../../comun/permisos.guard.js';
import { VEN_TODO, exigirAlcanceDe } from '../../comun/registros.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { ALMACEN, type AlmacenObjetos } from '../../infra/almacen.js';
import { TrabajosService } from '../../trabajos/trabajos.service.js';
import { NotificacionesService } from '../notificaciones/notificaciones.service.js';
import { MIME } from './hojas.js';
import { RangoService, TITULO_REPORTE } from './rango.service.js';
import type { ArchivoListo } from './resumen.service.js';

export const TRABAJO_REPORTE_RANGO = 'reporte-rango';
const LIMITE_MS = 30_000;
const ENLACE_SEGUNDOS = 15 * 60;
const HISTORIAL = 20;

const COLUMNAS = [
  'id',
  'usuario_id',
  'tipo',
  'estado',
  'creado_en',
  'terminado_en',
  'nombre',
  'clave_objeto',
  'error',
] as const;

export type ResultadoReporte = { archivo: ArchivoListo } | { trabajo: TrabajoReporte };

@Injectable()
export class TrabajosReporte {
  private readonly log = new Logger(TrabajosReporte.name);
  /** Tiempo para responder el archivo en la misma petición. */
  limiteMs = LIMITE_MS;

  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly rango: RangoService,
    private readonly trabajos: TrabajosService,
    private readonly notificaciones: NotificacionesService,
    @Inject(ALMACEN) private readonly almacen: AlmacenObjetos,
  ) {}

  async solicitar(
    usuario: UsuarioSesion,
    tipo: TipoReporte,
    e: ReporteRangoEntrada,
  ): Promise<ResultadoReporte> {
    exigirAlcanceDe(
      usuario,
      ['administrador', 'secretaria'],
      'Los reportes por rango son de la oficina',
    );
    const dias =
      (Date.parse(`${e.hasta}T00:00:00Z`) - Date.parse(`${e.desde}T00:00:00Z`)) / 86_400_000 + 1;
    // Con cola activa y rangos largos (>31 días), encola directamente sin lanzar doble ejecución (PERF-03).
    if (!this.trabajos.activa || dias <= 31) {
      const generacion = this.rango.generar(tipo, e);
      let reloj: NodeJS.Timeout | undefined;
      const limite = new Promise<null>((ok) => {
        reloj = setTimeout(() => ok(null), this.limiteMs);
      });
      const listo = await Promise.race([generacion, limite]).finally(() => clearTimeout(reloj));
      if (listo) {
        await this.registrar(usuario.id, tipo, e, listo.filas);
        return { archivo: listo };
      }
      generacion.catch(() => undefined);
    }
    const { id } = await this.unidad.bd
      .insertInto('trabajo_reporte')
      .values({ usuario_id: usuario.id, tipo, solicitud: JSON.stringify(e) })
      .returning('id')
      .executeTakeFirstOrThrow();
    void this.trabajos
      .encolar(TRABAJO_REPORTE_RANGO, { trabajo_id: id })
      .catch(async (error: unknown) => {
        this.log.error({ err: error, id }, 'No se pudo encolar');
        await this.fallar(id);
      })
      .catch((error: unknown) => this.log.error({ err: error, id }));
    return { trabajo: await this.consultar(usuario, id) };
  }

  /** Manejador de la cola: genera el reporte, lo guarda y avisa a quien lo pidió. */
  async procesar(id: string): Promise<void> {
    const bd = this.unidad.bd;
    const t = await bd
      .updateTable('trabajo_reporte')
      .set({ estado: 'en_proceso' })
      .where('id', '=', id)
      .where('estado', 'in', ['en_cola', 'en_proceso'])
      .returning(['usuario_id', 'tipo', 'solicitud'])
      .executeTakeFirst();
    if (!t) return;
    const tipo = TipoReporte.parse(t.tipo);
    const e = ReporteRangoEntrada.parse(t.solicitud);
    try {
      const r = await this.rango.generar(tipo, e);
      const clave = `reportes/${t.usuario_id}/${id}.${r.formato}`;
      await this.almacen.guardar(clave, MIME[r.formato], r.bytes);
      await this.unidad.ejecutar({ usuarioId: t.usuario_id }, async () => {
        await this.unidad.bd
          .updateTable('trabajo_reporte')
          .set({
            estado: 'listo',
            clave_objeto: clave,
            nombre: r.nombre,
            terminado_en: new Date(),
          })
          .where('id', '=', id)
          .execute();
        await this.registrar(t.usuario_id, tipo, e, r.filas);
        await this.avisar(t.usuario_id, id, `Reporte listo: ${TITULO_REPORTE[tipo]}`, r.nombre);
      });
    } catch (error) {
      this.log.error({ err: error, id }, 'No se pudo generar el reporte');
      await this.unidad.ejecutar({ usuarioId: t.usuario_id }, async () => {
        await this.fallar(id);
        await this.avisar(
          t.usuario_id,
          id,
          `No se pudo generar: ${TITULO_REPORTE[tipo]}`,
          'Intente con un rango más corto.',
        );
      });
    }
  }

  private async fallar(id: string): Promise<void> {
    await this.unidad.bd
      .updateTable('trabajo_reporte')
      .set({
        estado: 'fallido',
        error: 'No se pudo generar el reporte. Intente con un rango más corto.',
        terminado_en: new Date(),
      })
      .where('id', '=', id)
      .execute();
  }

  async consultar(usuario: UsuarioSesion, id: string): Promise<TrabajoReporte> {
    const t = await this.unidad.bd
      .selectFrom('trabajo_reporte')
      .select(COLUMNAS)
      .where('id', '=', id)
      .executeTakeFirst();
    if (!t) throw noEncontrado('El reporte');
    if (t.usuario_id !== usuario.id) {
      throw new ErrorAcceso('FUERA_DE_ALCANCE', 'El reporte lo pidió otra persona');
    }
    return this.armar(t);
  }

  async historial(usuario: UsuarioSesion): Promise<HistorialExportaciones> {
    exigirAlcanceDe(usuario, VEN_TODO, 'El historial de reportes es de la oficina');
    const bd = this.unidad.bd;
    const [eventos, trabajos] = await Promise.all([
      bd
        .selectFrom('auditoria.evento_seguridad')
        .select(['id', 'ocurrido_en', 'detalle'])
        .where('usuario_id', '=', usuario.id)
        .where('tipo', '=', 'exportacion')
        .orderBy('id', 'desc')
        .limit(HISTORIAL)
        .execute(),
      bd
        .selectFrom('trabajo_reporte')
        .select(COLUMNAS)
        .where('usuario_id', '=', usuario.id)
        .where(sql<boolean>`creado_en > now() - interval '7 days'`)
        .orderBy('creado_en', 'desc')
        .limit(HISTORIAL)
        .execute(),
    ]);
    return {
      exportaciones: eventos.map((ev) => exportacion(ev)),
      trabajos: await Promise.all(trabajos.map((t) => this.armar(t))),
    };
  }

  private async armar(t: {
    id: string;
    tipo: string;
    estado: string;
    creado_en: Date;
    terminado_en: Date | null;
    nombre: string | null;
    clave_objeto: string | null;
    error: string | null;
  }): Promise<TrabajoReporte> {
    return {
      id: t.id,
      tipo: t.tipo as TipoReporte,
      estado: t.estado as TrabajoReporte['estado'],
      creado_en: iso(t.creado_en)!,
      terminado_en: iso(t.terminado_en),
      nombre: t.nombre,
      url: t.clave_objeto
        ? await this.almacen.firmarLectura(t.clave_objeto, ENLACE_SEGUNDOS)
        : null,
      error: t.error,
    };
  }

  private registrar(usuarioId: string, tipo: TipoReporte, e: ReporteRangoEntrada, filas: number) {
    const { formato, ...filtros } = e;
    return registrarEventoSeguridad(this.unidad.bd, {
      tipo: 'exportacion',
      usuarioId,
      detalle: { listado: tipo, formato, filtros, filas },
    });
  }

  private avisar(usuarioId: string, id: string, titulo: string, cuerpo: string) {
    return this.notificaciones.crear({
      usuario_id: usuarioId,
      tipo: 'reporte',
      titulo,
      cuerpo,
      enlace: '/admin/reportes',
      datos: { trabajo_id: id },
    });
  }
}

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

function exportacion(ev: { id: string; ocurrido_en: Date; detalle: unknown }): ExportacionPropia {
  const d = (ev.detalle ?? {}) as {
    listado?: string;
    formato?: string;
    filas?: number;
    filtros?: { desde?: unknown; hasta?: unknown };
  };
  const fecha = (v: unknown) => (typeof v === 'string' && FECHA.test(v) ? v : null);
  return {
    id: String(ev.id),
    en: iso(ev.ocurrido_en)!,
    reporte: d.listado ?? 'listado',
    formato: d.formato === 'pdf' ? 'pdf' : 'xlsx',
    desde: fecha(d.filtros?.desde),
    hasta: fecha(d.filtros?.hasta),
    filas: typeof d.filas === 'number' ? d.filas : null,
  };
}
