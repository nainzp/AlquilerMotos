// T076 · Consulta de la auditoría (RF-060, M18: solo el administrador): bitácora de cambios de datos y
// eventos de seguridad, con filtros por rango, usuario, tabla, acción y registro, y `?formato=xlsx`.
import { Controller, Get, Inject, Query, Req, Res } from '@nestjs/common';
import type { StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import {
  ConsultaAuditoria,
  ConsultaEventosSeguridad,
  EventoSeguridad,
  Paginado,
  RegistroAuditoria,
} from '@malibu/contratos';
import { BD, type BaseDatos } from '../../bd/conexion.js';
import { desplazamiento, iso } from '../../comun/listados.js';
import { Permiso } from '../../comun/permisos.js';
import type { PeticionConSesion } from '../../comun/permisos.guard.js';
import { Respuesta } from '../../comun/respuesta.decorator.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { ValidacionZod } from '../../comun/validacion.pipe.js';
import {
  type ColumnaExcel,
  exportarListado,
  MAX_FILAS_EXPORTACION,
} from '../reportes/exportar-listado.js';

const yo = (req: PeticionConSesion) => req.usuario as UsuarioSesion;
const json = (v: unknown) => (v === null || v === undefined ? '' : JSON.stringify(v));
type Objeto = Record<string, unknown> | null;

const COLUMNAS_REGISTRO: ColumnaExcel<RegistroAuditoria>[] = [
  { titulo: 'Fecha y hora', valor: (r) => r.ocurrido_en, tipo: 'instante', ancho: 20 },
  { titulo: 'Usuario', valor: (r) => r.usuario, ancho: 18 },
  { titulo: 'Tabla', valor: (r) => r.tabla, ancho: 18 },
  { titulo: 'Acción', valor: (r) => r.accion },
  { titulo: 'Registro', valor: (r) => r.registro_id, ancho: 38 },
  { titulo: 'Motivo', valor: (r) => r.motivo, ancho: 30 },
  { titulo: 'Antes', valor: (r) => json(r.antes), ancho: 60 },
  { titulo: 'Después', valor: (r) => json(r.despues), ancho: 60 },
  { titulo: 'IP', valor: (r) => r.ip },
];

const COLUMNAS_EVENTOS: ColumnaExcel<EventoSeguridad>[] = [
  { titulo: 'Fecha y hora', valor: (r) => r.ocurrido_en, tipo: 'instante', ancho: 20 },
  { titulo: 'Tipo', valor: (r) => r.tipo, ancho: 18 },
  { titulo: 'Usuario', valor: (r) => r.usuario ?? r.usuario_intentado, ancho: 18 },
  { titulo: 'IP', valor: (r) => r.ip },
  { titulo: 'Detalle', valor: (r) => json(r.detalle), ancho: 60 },
];

@Controller('auditoria')
export class AuditoriaController {
  constructor(@Inject(BD) private readonly bd: BaseDatos) {}

  private registros(c: ConsultaAuditoria) {
    let q = this.bd
      .selectFrom('auditoria.registro as r')
      .leftJoin('usuario as u', 'u.id', 'r.usuario_id');
    if (c.desde) q = q.where('r.ocurrido_en', '>=', new Date(c.desde));
    if (c.hasta) q = q.where('r.ocurrido_en', '<', new Date(c.hasta));
    if (c.usuario_id) q = q.where('r.usuario_id', '=', c.usuario_id);
    if (c.tabla) q = q.where('r.tabla', '=', c.tabla);
    if (c.accion) q = q.where('r.accion', '=', c.accion);
    if (c.registro_id) q = q.where('r.registro_id', '=', c.registro_id);
    return q;
  }

  private async filasRegistro(c: ConsultaAuditoria, limite: number, desde: number) {
    const filas = await this.registros(c)
      .select([
        'r.id',
        'r.ocurrido_en',
        'r.usuario_id',
        'u.usuario',
        'r.dispositivo_id',
        'r.ip',
        'r.tabla',
        'r.registro_id',
        'r.accion',
        'r.motivo',
        'r.antes',
        'r.despues',
      ])
      .orderBy('r.ocurrido_en', 'desc')
      .orderBy('r.id', 'desc')
      .limit(limite)
      .offset(desde)
      .execute();
    return filas.map((r): RegistroAuditoria => ({
      ...r,
      id: String(r.id),
      ocurrido_en: iso(r.ocurrido_en)!,
      usuario: r.usuario === null ? null : String(r.usuario),
      accion: r.accion as RegistroAuditoria['accion'],
      antes: r.antes as Objeto,
      despues: r.despues as Objeto,
    }));
  }

  @Get()
  @Permiso('M18', 'L')
  @Respuesta(Paginado(RegistroAuditoria))
  async listar(
    @Query(new ValidacionZod(ConsultaAuditoria)) c: ConsultaAuditoria,
    @Req() req: PeticionConSesion,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Paginado<RegistroAuditoria> | StreamableFile> {
    if (c.formato === 'xlsx') {
      const { formato: _f, pagina: _p, tamano: _t, ...filtros } = c;
      return exportarListado({
        bd: this.bd,
        usuario: yo(req),
        modulo: 'M18',
        listado: 'auditoria',
        filtros,
        columnas: COLUMNAS_REGISTRO,
        filas: () => this.filasRegistro(c, MAX_FILAS_EXPORTACION, 0),
        res,
      });
    }
    const [datos, total] = await Promise.all([
      this.filasRegistro(c, c.tamano, desplazamiento(c.pagina, c.tamano)),
      this.registros(c)
        .select((eb) => eb.fn.countAll<string>().as('n'))
        .executeTakeFirstOrThrow(),
    ]);
    return { datos, total: Number(total.n), pagina: c.pagina, tamano: c.tamano };
  }

  private eventos(c: ConsultaEventosSeguridad) {
    let q = this.bd
      .selectFrom('auditoria.evento_seguridad as ev')
      .leftJoin('usuario as u', 'u.id', 'ev.usuario_id');
    if (c.desde) q = q.where('ev.ocurrido_en', '>=', new Date(c.desde));
    if (c.hasta) q = q.where('ev.ocurrido_en', '<', new Date(c.hasta));
    if (c.usuario_id) q = q.where('ev.usuario_id', '=', c.usuario_id);
    if (c.tipo) q = q.where('ev.tipo', '=', c.tipo);
    return q;
  }

  private async filasEventos(c: ConsultaEventosSeguridad, limite: number, desde: number) {
    const filas = await this.eventos(c)
      .select([
        'ev.id',
        'ev.ocurrido_en',
        'ev.tipo',
        'ev.usuario_id',
        'u.usuario',
        'ev.usuario_intentado',
        'ev.ip',
        'ev.user_agent',
        'ev.detalle',
      ])
      .orderBy('ev.ocurrido_en', 'desc')
      .orderBy('ev.id', 'desc')
      .limit(limite)
      .offset(desde)
      .execute();
    return filas.map((r): EventoSeguridad => ({
      ...r,
      id: String(r.id),
      ocurrido_en: iso(r.ocurrido_en)!,
      usuario: r.usuario === null ? null : String(r.usuario),
      detalle: r.detalle as Objeto,
    }));
  }

  @Get('eventos-seguridad')
  @Permiso('M18', 'L')
  @Respuesta(Paginado(EventoSeguridad))
  async listarEventos(
    @Query(new ValidacionZod(ConsultaEventosSeguridad)) c: ConsultaEventosSeguridad,
    @Req() req: PeticionConSesion,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Paginado<EventoSeguridad> | StreamableFile> {
    if (c.formato === 'xlsx') {
      const { formato: _f, pagina: _p, tamano: _t, ...filtros } = c;
      return exportarListado({
        bd: this.bd,
        usuario: yo(req),
        modulo: 'M18',
        listado: 'eventos-seguridad',
        filtros,
        columnas: COLUMNAS_EVENTOS,
        filas: () => this.filasEventos(c, MAX_FILAS_EXPORTACION, 0),
        res,
      });
    }
    const [datos, total] = await Promise.all([
      this.filasEventos(c, c.tamano, desplazamiento(c.pagina, c.tamano)),
      this.eventos(c)
        .select((eb) => eb.fn.countAll<string>().as('n'))
        .executeTakeFirstOrThrow(),
    ]);
    return { datos, total: Number(total.n), pagina: c.pagina, tamano: c.tamano };
  }
}
