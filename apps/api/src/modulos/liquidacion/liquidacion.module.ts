// Historia 4 · Liquidación automática (T121 a T125). Es global para que los módulos de la operación
// (servicios, gasolina, gastos, novedades, dron) avisen sus cambios con `CambiosLiquidacion` sin
// importarlo uno por uno.
import { Global, Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { NotificacionesModule } from '../notificaciones/notificaciones.module.js';
import { CambiosLiquidacion } from './cambios.service.js';
import { CargadorLiquidacion } from './cargador.service.js';
import { DefinitivaService } from './definitiva.service.js';
import { LiquidacionController } from './liquidacion.controller.js';
import { LiquidacionService } from './liquidacion.service.js';
import { MotoristasService } from './motoristas.service.js';
import { PreliminarPublicador } from './preliminar.publicador.js';
import { RepartoService } from './reparto.service.js';
import { TransferenciasController } from './transferencias.controller.js';
import { TransferenciasService } from './transferencias.service.js';

@Global()
@Module({
  imports: [AuthModule, NotificacionesModule],
  controllers: [LiquidacionController, TransferenciasController],
  providers: [
    CargadorLiquidacion,
    CambiosLiquidacion,
    PreliminarPublicador,
    LiquidacionService,
    MotoristasService,
    RepartoService,
    TransferenciasService,
    DefinitivaService,
  ],
  exports: [
    CargadorLiquidacion,
    CambiosLiquidacion,
    DefinitivaService,
    LiquidacionService,
    MotoristasService,
  ],
})
export class LiquidacionModule {}
