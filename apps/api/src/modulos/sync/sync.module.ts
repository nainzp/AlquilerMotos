// Historia 6 · Operación sin conexión (T148, T149): reutiliza los servicios de las historias 2 a 4.
import { Module } from '@nestjs/common';
import { GasolinaModule } from '../gasolina/gasolina.module.js';
import { GastosModule } from '../gastos/gastos.module.js';
import { NovedadesModule } from '../novedades/novedades.module.js';
import { PagosModule } from '../pagos/pagos.module.js';
import { ServiciosModule } from '../servicios/servicios.module.js';
import { DispositivosController } from './dispositivos.controller.js';
import { DispositivosService } from './dispositivos.service.js';
import { SyncController } from './sync.controller.js';
import { SyncService } from './sync.service.js';

@Module({
  imports: [ServiciosModule, PagosModule, GasolinaModule, GastosModule, NovedadesModule],
  controllers: [SyncController, DispositivosController],
  providers: [SyncService, DispositivosService],
})
export class SyncModule {}
