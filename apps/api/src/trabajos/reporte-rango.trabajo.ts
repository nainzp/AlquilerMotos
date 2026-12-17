// T160 · Trabajo `reporte-rango`: genera en segundo plano los reportes que tardan más de 30 s (RNF-04).
import { Injectable, type OnModuleInit } from '@nestjs/common';
import {
  TRABAJO_REPORTE_RANGO,
  TrabajosReporte,
} from '../modulos/reportes/trabajos-reporte.service.js';
import { TrabajosService } from './trabajos.service.js';

@Injectable()
export class ReporteRangoTrabajo implements OnModuleInit {
  constructor(
    private readonly trabajos: TrabajosService,
    private readonly reportes: TrabajosReporte,
  ) {}

  onModuleInit(): void {
    this.trabajos.registrar<{ trabajo_id: string }>(TRABAJO_REPORTE_RANGO, (d) =>
      this.reportes.procesar(d.trabajo_id),
    );
  }
}
