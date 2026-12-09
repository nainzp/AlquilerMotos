import { Module } from '@nestjs/common';
import { NotificacionesModule } from '../modulos/notificaciones/notificaciones.module.js';
import { AlertasPlanificador } from './alertas.planificador.js';

@Module({
  imports: [NotificacionesModule],
  providers: [AlertasPlanificador],
  exports: [AlertasPlanificador],
})
export class PlanificadorModule {}
