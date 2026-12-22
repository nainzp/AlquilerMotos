// T041 · Módulo global de la base: la conexión (token BD), conexión opcional de reportes y la unidad
// de trabajo (T042).
import { Global, Inject, Module, type OnModuleDestroy } from '@nestjs/common';
import { CONFIG, type Configuracion } from '../config.js';
import { BD, BD_REPORTES, type BaseDatos, crearBaseDatos } from './conexion.js';
import { UnidadDeTrabajo } from './unidad-trabajo.js';

class CierreBaseDatos implements OnModuleDestroy {
  constructor(
    @Inject(BD) private readonly bd: BaseDatos,
    @Inject(BD_REPORTES) private readonly bdReportes: BaseDatos,
  ) {}

  async onModuleDestroy(): Promise<void> {
    if (this.bdReportes !== this.bd) await this.bdReportes.destroy();
    await this.bd.destroy();
  }
}

@Global()
@Module({
  providers: [
    {
      provide: BD,
      inject: [CONFIG],
      useFactory: (config: Configuracion) =>
        crearBaseDatos(config.DATABASE_URL, {
          max: 15,
          statementTimeoutMs: 15_000,
          etiqueta: 'BaseDatos',
        }),
    },
    {
      provide: BD_REPORTES,
      inject: [CONFIG, BD],
      useFactory: (config: Configuracion, bd: BaseDatos) =>
        config.DATABASE_URL_REPORTES
          ? crearBaseDatos(config.DATABASE_URL_REPORTES, {
              max: 5,
              statementTimeoutMs: 120_000,
              etiqueta: 'BaseDatosReportes',
            })
          : bd,
    },
    CierreBaseDatos,
    UnidadDeTrabajo,
  ],
  exports: [BD, BD_REPORTES, UnidadDeTrabajo],
})
export class BdModule {}
