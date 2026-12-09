import { Module } from '@nestjs/common';
import {
  DuenosController,
  EmpleadosController,
  MediosPagoController,
  MotosController,
  TiposGastoController,
  TiposNovedadController,
} from './catalogos.controller.js';
import { CatalogosSimplesService } from './catalogos-simples.service.js';
import { DuenosService } from './duenos.service.js';
import { EmpleadosService } from './empleados.service.js';
import { MotosService } from './motos.service.js';

@Module({
  controllers: [
    DuenosController,
    MotosController,
    EmpleadosController,
    MediosPagoController,
    TiposGastoController,
    TiposNovedadController,
  ],
  providers: [DuenosService, MotosService, EmpleadosService, CatalogosSimplesService],
})
export class CatalogosModule {}
