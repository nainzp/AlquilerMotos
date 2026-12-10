// Reportes del cierre: PDF del cierre y de cada dueño (T138 a T140).
import { Module } from '@nestjs/common';
import { PdfCierreTrabajo } from '../../trabajos/pdf-cierre.trabajo.js';
import { CierreModule } from '../cierre/cierre.module.js';
import { PdfCierreService } from './pdf-cierre.service.js';
import { ReportesController } from './reportes.controller.js';

@Module({
  imports: [CierreModule],
  controllers: [ReportesController],
  providers: [PdfCierreService, PdfCierreTrabajo],
})
export class ReportesModule {}
