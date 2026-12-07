// Proveedor global de la configuración (token CONFIG), para que los módulos la inyecten.
import { type DynamicModule, Global, Module } from '@nestjs/common';
import { CONFIG, type Configuracion } from './config.js';

@Global()
@Module({})
export class ConfigModule {
  static con(config: Configuracion): DynamicModule {
    return {
      module: ConfigModule,
      providers: [{ provide: CONFIG, useValue: config }],
      exports: [CONFIG],
    };
  }
}
