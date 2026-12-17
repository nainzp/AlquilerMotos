import { Module } from '@nestjs/common';
import { NotificacionesController } from './notificaciones.controller.js';
import { NotificacionesService } from './notificaciones.service.js';
import { PushService } from './push.service.js';

@Module({
  controllers: [NotificacionesController],
  providers: [NotificacionesService, PushService],
  exports: [NotificacionesService, PushService],
})
export class NotificacionesModule {}
