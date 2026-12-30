import { Module } from '@nestjs/common';
import { AnonimizarClientesTrabajo } from '../../trabajos/anonimizar-clientes.trabajo.js';
import { AuthModule } from '../auth/auth.module.js';
import { AnulacionService } from './anulacion.service.js';
import { CambioMotoService } from './cambio-moto.service.js';
import { EventosOperacion } from './eventos.service.js';
import { ServiciosLectura } from './lectura.service.js';
import { ServiciosController } from './servicios.controller.js';
import { ServiciosService } from './servicios.service.js';
import { TiempoService } from './tiempo.service.js';

@Module({
  imports: [AuthModule],
  controllers: [ServiciosController],
  providers: [
    ServiciosService,
    TiempoService,
    CambioMotoService,
    AnulacionService,
    ServiciosLectura,
    EventosOperacion,
    AnonimizarClientesTrabajo,
  ],
  exports: [
    ServiciosLectura,
    EventosOperacion,
    AnulacionService,
    ServiciosService,
    TiempoService,
    CambioMotoService,
  ],
})
export class ServiciosModule {}
