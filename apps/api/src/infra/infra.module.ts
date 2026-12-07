// Servicios de infraestructura globales. Las pruebas pueden reemplazar el almacenamiento de objetos.
import { type DynamicModule, Global, Module } from '@nestjs/common';
import { CONFIG, type Configuracion } from '../config.js';
import { ALMACEN, type AlmacenObjetos, AlmacenS3 } from './almacen.js';

export interface OpcionesInfra {
  almacen?: AlmacenObjetos;
}

@Global()
@Module({})
export class InfraModule {
  static con(opciones: OpcionesInfra = {}): DynamicModule {
    return {
      module: InfraModule,
      providers: [
        opciones.almacen
          ? { provide: ALMACEN, useValue: opciones.almacen }
          : {
              provide: ALMACEN,
              inject: [CONFIG],
              useFactory: (c: Configuracion) => AlmacenS3.desdeConfiguracion(c),
            },
      ],
      exports: [ALMACEN],
    };
  }
}
