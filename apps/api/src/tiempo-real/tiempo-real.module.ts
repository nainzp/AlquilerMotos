import { Global, Module } from '@nestjs/common';
import { AuthModule } from '../modulos/auth/auth.module.js';
import { TiempoRealGateway } from './tiempo-real.gateway.js';

@Global()
@Module({ imports: [AuthModule], providers: [TiempoRealGateway], exports: [TiempoRealGateway] })
export class TiempoRealModule {}
