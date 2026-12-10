// T140 · Descarga de los PDF del cierre (contracts/api-rest.md §9): M17 de la matriz 3.3. El PDF del
// cierre es de la oficina (ADM, SEC, JP); el del dueño, de la oficina o del propio dueño (L (p)).
import { Controller, Get, Param, Query, Req, StreamableFile } from '@nestjs/common';
import { ArchivoPdf, ConsultaReportePdf, Uuid } from '@malibu/contratos';
import { Permiso } from '../../comun/permisos.js';
import type { PeticionConSesion } from '../../comun/permisos.guard.js';
import { Respuesta } from '../../comun/respuesta.decorator.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { ValidacionZod } from '../../comun/validacion.pipe.js';
import { type PdfListo, PdfCierreService } from './pdf-cierre.service.js';

const archivo = (pdf: PdfListo) =>
  new StreamableFile(pdf.bytes, {
    type: 'application/pdf',
    disposition: `attachment; filename="${pdf.nombre}"`,
    length: pdf.bytes.byteLength,
  });

@Controller('jornadas/:id/reportes')
export class ReportesController {
  constructor(private readonly pdf: PdfCierreService) {}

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
