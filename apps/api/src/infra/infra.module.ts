// Servicios de infraestructura globales. Las pruebas pueden reemplazar el almacenamiento de objetos y
// el generador de PDF.
import { type DynamicModule, Global, Module } from '@nestjs/common';
import { CONFIG, type Configuracion } from '../config.js';
import { ALMACEN, type AlmacenObjetos, AlmacenS3 } from './almacen.js';
import { GENERADOR_PDF, GeneradorChromium, type GeneradorPdf } from './pdf.js';

export interface OpcionesInfra {
  almacen?: AlmacenObjetos;
  pdf?: GeneradorPdf;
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
        opciones.pdf
          ? { provide: GENERADOR_PDF, useValue: opciones.pdf }
          : {
              provide: GENERADOR_PDF,
              inject: [CONFIG],
              useFactory: (c: Configuracion) => GeneradorChromium.desdeConfiguracion(c),
            },
      ],
      exports: [ALMACEN, GENERADOR_PDF],
    };
  }
}
