import { Global, Module } from '@nestjs/common';
import { LimpiezaTecnicaTrabajo } from './limpieza-tecnica.trabajo.js';
import { TrabajosService } from './trabajos.service.js';

@Global()
@Module({
  providers: [TrabajosService, LimpiezaTecnicaTrabajo],
  exports: [TrabajosService, LimpiezaTecnicaTrabajo],
})
export class TrabajosModule {}
