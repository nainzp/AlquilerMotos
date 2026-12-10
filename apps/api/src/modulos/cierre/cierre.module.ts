// Historia 5 · Caja y cierre del día (T133 a T140).
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { CajaController } from '../caja/caja.controller.js';
import { CajaService } from '../caja/caja.service.js';
import { NotificacionesModule } from '../notificaciones/notificaciones.module.js';
import { ServiciosModule } from '../servicios/servicios.module.js';
import { AprobacionCierre } from './aprobacion.service.js';
import { CierreController } from './cierre.controller.js';
import { FirmasCierre } from './firmas.service.js';
import { VerificacionService } from './verificacion.service.js';

@Module({
  imports: [AuthModule, NotificacionesModule, ServiciosModule],
  controllers: [CajaController, CierreController],
  providers: [CajaService, VerificacionService, FirmasCierre, AprobacionCierre],
  exports: [FirmasCierre, CajaService, VerificacionService],
})
export class CierreModule {}
