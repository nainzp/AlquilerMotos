// T138 · Trabajo `pdf-cierre`: después de aprobar el cierre genera el PDF del cierre y el de cada
// dueño de la versión vN (RF-045). Con la cola desactivada corre en línea.
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { TRABAJO_PDF_CIERRE } from '../modulos/cierre/aprobacion.service.js';
import { PdfCierreService } from '../modulos/reportes/pdf-cierre.service.js';
import { TrabajosService } from './trabajos.service.js';

@Injectable()
export class PdfCierreTrabajo implements OnModuleInit {
  constructor(
    private readonly trabajos: TrabajosService,
    private readonly pdf: PdfCierreService,
  ) {}

  onModuleInit(): void {
    this.trabajos.registrar<{ jornada_id: string; version: number }>(TRABAJO_PDF_CIERRE, (d) =>
      this.pdf.generarTodos(d.jornada_id, d.version),
    );
  }
}
