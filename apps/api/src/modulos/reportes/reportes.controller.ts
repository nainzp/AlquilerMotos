// T140 · Descarga de los PDF del cierre (contracts/api-rest.md §9): M17 de la matriz 3.3. El PDF del
// cierre es de la oficina (ADM, SEC, JP); el del dueño, de la oficina o del propio dueño (L (p)).
import { Controller, Get, HttpCode, Param, Post, Query, Req, StreamableFile } from '@nestjs/common';
import {
  ArchivoPdf,
  ArchivoReporte,
  ConsultaReportePdf,
  EnlaceDueno,
  Uuid,
} from '@malibu/contratos';
import { SinUnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { Permiso } from '../../comun/permisos.js';
import type { PeticionConSesion } from '../../comun/permisos.guard.js';
import { Respuesta } from '../../comun/respuesta.decorator.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { ValidacionZod } from '../../comun/validacion.pipe.js';
import { EnlaceDuenoService } from './enlace-dueno.service.js';
import { type PdfListo, PdfCierreService } from './pdf-cierre.service.js';
import { enviarArchivo } from './rango.controller.js';
import { ResumenService } from './resumen.service.js';

const archivo = (pdf: PdfListo) =>
  new StreamableFile(pdf.bytes, {
    type: 'application/pdf',
    disposition: `attachment; filename="${pdf.nombre}"`,
    length: pdf.bytes.byteLength,
  });

@Controller('jornadas/:id/reportes')
export class ReportesController {
  constructor(
    private readonly pdf: PdfCierreService,
    private readonly resumen: ResumenService,
    private readonly enlaces: EnlaceDuenoService,
  ) {}

  @Get('cierre.pdf')
  @Permiso('M17', 'L')
  @Respuesta(ArchivoPdf)
  async cierre(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Query(new ValidacionZod(ConsultaReportePdf)) c: ConsultaReportePdf,
    @Req() req: PeticionConSesion,
  ) {
    return archivo(await this.pdf.descargarCierre(req.usuario as UsuarioSesion, id, c.version));
  }

  /** T159 · Resumen diario (RF-049). */
  @Get('resumen.pdf')
  @Permiso('M17', 'L')
  @Respuesta(ArchivoPdf)
  async resumenPdf(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Req() req: PeticionConSesion,
  ) {
    return enviarArchivo(await this.resumen.descargar(req.usuario as UsuarioSesion, id, 'pdf'));
  }

  @Get('resumen.xlsx')
  @Permiso('M17', 'L')
  @Respuesta(ArchivoReporte)
  async resumenXlsx(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Req() req: PeticionConSesion,
  ) {
    return enviarArchivo(await this.resumen.descargar(req.usuario as UsuarioSesion, id, 'xlsx'));
  }

  /** T161 · Enlace de 7 días para compartir el PDF del dueño (RF-048). */
  @Post('duenos/:dueno_id/enlace')
  @HttpCode(200)
  @Permiso('M17', 'E')
  @SinUnidadDeTrabajo()
  @Respuesta(EnlaceDueno)
  enlace(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Param('dueno_id', new ValidacionZod(Uuid)) duenoId: string,
    @Req() req: PeticionConSesion,
  ) {
    return this.enlaces.crear(req.usuario as UsuarioSesion, id, duenoId);
  }

  @Get('duenos/:dueno_id.pdf')
  @Permiso('M17', 'L')
  @Respuesta(ArchivoPdf)
  async dueno(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Param('dueno_id', new ValidacionZod(Uuid)) duenoId: string,
    @Query(new ValidacionZod(ConsultaReportePdf)) c: ConsultaReportePdf,
    @Req() req: PeticionConSesion,
  ) {
    return archivo(
      await this.pdf.descargarDueno(req.usuario as UsuarioSesion, id, duenoId, c.version),
    );
  }
}
