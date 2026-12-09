import { Module } from '@nestjs/common';
import { ConfiguracionModule } from '../configuracion/configuracion.module.js';
import { NotificacionesModule } from '../notificaciones/notificaciones.module.js';
import { ServiciosModule } from '../servicios/servicios.module.js';
import { JornadasController } from './jornadas.controller.js';
import { JornadasService } from './jornadas.service.js';

@Module({
  imports: [ConfiguracionModule, NotificacionesModule, ServiciosModule],
  controllers: [JornadasController],
  providers: [JornadasService],
})
export class JornadasModule {}
