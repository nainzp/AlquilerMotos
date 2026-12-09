import { Module } from '@nestjs/common';
import {
  ParametrosController,
  PlanesController,
  TramosController,
} from './configuracion.controller.js';
import { ConfiguracionService } from './configuracion.service.js';
import { SnapshotService } from './snapshot.service.js';

@Module({
  controllers: [PlanesController, ParametrosController, TramosController],
  providers: [SnapshotService, ConfiguracionService],
  exports: [SnapshotService, ConfiguracionService],
})
export class ConfiguracionModule {}
