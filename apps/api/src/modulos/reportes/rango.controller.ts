// T160 · Reportes por rango (contracts/api-rest.md §9, RF-050): los piden la secretaria y el administrador.
// La generación puede tardar, así que maneja sus propias transacciones.
import { Body, Controller, Get, HttpCode, Param, Post, Req, Res } from '@nestjs/common';
import { StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import {
  HistorialExportaciones,
  ReporteRangoEntrada,
  ReporteRangoRespuesta,
  TipoReporte,
  TrabajoReporte,
  Uuid,
} from '@malibu/contratos';
import { SinUnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { Permiso } from '../../comun/permisos.js';
import type { PeticionConSesion } from '../../comun/permisos.guard.js';
import { Respuesta } from '../../comun/respuesta.decorator.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { ValidacionZod } from '../../comun/validacion.pipe.js';
import { MIME } from './hojas.js';
import type { ArchivoListo } from './resumen.service.js';
import { TrabajosReporte } from './trabajos-reporte.service.js';

export const enviarArchivo = (a: ArchivoListo) =>
  new StreamableFile(a.bytes, {
    type: MIME[a.formato],
    disposition: `attachment; filename="${a.nombre}"`,
    length: a.bytes.byteLength,
  });

@Controller('reportes')
export class RangoController {
  constructor(private readonly trabajos: TrabajosReporte) {}

  @Get('exportaciones')
  @Permiso('M17', 'L')
  @Respuesta(HistorialExportaciones)
  exportaciones(@Req() req: PeticionConSesion) {
    return this.trabajos.historial(req.usuario as UsuarioSesion);
  }

  @Get('trabajos/:id')
  @Permiso('M17', 'E')
  @Respuesta(TrabajoReporte)
  trabajo(@Param('id', new ValidacionZod(Uuid)) id: string, @Req() req: PeticionConSesion) {
    return this.trabajos.consultar(req.usuario as UsuarioSesion, id);
  }

  @Post(':tipo')
  @HttpCode(200)
  @Permiso('M17', 'E')
  @SinUnidadDeTrabajo()
  @Respuesta(ReporteRangoRespuesta)
  async generar(
    @Param('tipo', new ValidacionZod(TipoReporte)) tipo: TipoReporte,
    @Body(new ValidacionZod(ReporteRangoEntrada)) e: ReporteRangoEntrada,
    @Req() req: PeticionConSesion,
    @Res({ passthrough: true }) res: Response,
  ) {
    const r = await this.trabajos.solicitar(req.usuario as UsuarioSesion, tipo, e);
    if ('archivo' in r) return enviarArchivo(r.archivo);
    res.status(202);
    return r.trabajo;
  }
}
