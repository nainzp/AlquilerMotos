import { Module } from '@nestjs/common';
import { MetricasController } from './metricas.controller.js';
import { MetricasService } from './metricas.service.js';
import { SaludController } from './salud.controller.js';

@Module({
  controllers: [SaludController, MetricasController],
  providers: [MetricasService],
  exports: [MetricasService],
})
export class SaludModule {}
