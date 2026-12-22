// Reportes: PDF del cierre y de cada dueño (T138 a T140), resumen diario, reportes por rango y enlace
// del dueño (T159 a T161).
import { Module } from '@nestjs/common';
import { PdfCierreTrabajo } from '../../trabajos/pdf-cierre.trabajo.js';
import { ReporteRangoTrabajo } from '../../trabajos/reporte-rango.trabajo.js';
import { CierreModule } from '../cierre/cierre.module.js';
import { EmpresaModule } from '../empresa/empresa.module.js';
import { NotificacionesModule } from '../notificaciones/notificaciones.module.js';
import { ServiciosModule } from '../servicios/servicios.module.js';
import { EnlaceDuenoService } from './enlace-dueno.service.js';
import { PdfCierreService } from './pdf-cierre.service.js';
import { RangoController } from './rango.controller.js';
import { RangoService } from './rango.service.js';
import { ReportesController } from './reportes.controller.js';
import { ResumenService } from './resumen.service.js';
import { TrabajosReporte } from './trabajos-reporte.service.js';

@Module({
  imports: [CierreModule, EmpresaModule, NotificacionesModule, ServiciosModule],
  controllers: [ReportesController, RangoController],
  providers: [
    PdfCierreService,
    PdfCierreTrabajo,
    ResumenService,
    RangoService,
    TrabajosReporte,
    ReporteRangoTrabajo,
    EnlaceDuenoService,
  ],
})
export class ReportesModule {}
