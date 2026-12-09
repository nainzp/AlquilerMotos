import { Module } from '@nestjs/common';
import { ServiciosModule } from '../servicios/servicios.module.js';
import { DronController } from './dron.controller.js';
import { DronService } from './dron.service.js';

@Module({ imports: [ServiciosModule], controllers: [DronController], providers: [DronService] })
export class DronModule {}
