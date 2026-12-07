import { Global, Module } from '@nestjs/common';
import { TrabajosService } from './trabajos.service.js';

@Global()
@Module({ providers: [TrabajosService], exports: [TrabajosService] })
export class TrabajosModule {}
