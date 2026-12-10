import { Module } from '@nestjs/common';
import { CierreModule } from '../cierre/cierre.module.js';
import { ConfiguracionModule } from '../configuracion/configuracion.module.js';
import { NotificacionesModule } from '../notificaciones/notificaciones.module.js';
import { ServiciosModule } from '../servicios/servicios.module.js';
import { JornadasController } from './jornadas.controller.js';
import { JornadasService } from './jornadas.service.js';
import { ReaperturaService } from './reapertura.service.js';

@Module({
  imports: [CierreModule, ConfiguracionModule, NotificacionesModule, ServiciosModule],
  controllers: [JornadasController],
  providers: [JornadasService, ReaperturaService],
})
export class JornadasModule {}
