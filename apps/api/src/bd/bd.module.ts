// T041 · Módulo global de la base: la conexión (token BD) y la unidad de trabajo (T042).
import { Global, Inject, Module, type OnModuleDestroy } from '@nestjs/common';
import { CONFIG, type Configuracion } from '../config.js';
import { BD, type BaseDatos, crearBaseDatos } from './conexion.js';
import { UnidadDeTrabajo } from './unidad-trabajo.js';

class CierreBaseDatos implements OnModuleDestroy {
  constructor(@Inject(BD) private readonly bd: BaseDatos) {}

  async onModuleDestroy(): Promise<void> {
    await this.bd.destroy();
  }
}

@Global()
@Module({
  providers: [
    {
      provide: BD,
      inject: [CONFIG],
      useFactory: (config: Configuracion) => crearBaseDatos(config.DATABASE_URL),
    },
    CierreBaseDatos,
    UnidadDeTrabajo,
  ],
  exports: [BD, UnidadDeTrabajo],
})
export class BdModule {}
