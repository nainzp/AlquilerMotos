import { Module } from '@nestjs/common';
import { EmpresaModule } from '../empresa/empresa.module.js';
import { ServiciosModule } from '../servicios/servicios.module.js';
import { ContratoController } from './contrato.controller.js';
import { ContratoService } from './contrato.service.js';

@Module({
  imports: [EmpresaModule, ServiciosModule],
  controllers: [ContratoController],
  providers: [ContratoService],
})
export class ContratoModule {}
