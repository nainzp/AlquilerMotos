import { Module, type OnModuleInit } from '@nestjs/common';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { ArchivosModule } from '../archivos/archivos.module.js';
import { ArchivosService } from '../archivos/archivos.service.js';
import { ServiciosModule } from '../servicios/servicios.module.js';
import { GastosController } from './gastos.controller.js';
import { GastosService } from './gastos.service.js';

@Module({
  imports: [ServiciosModule, ArchivosModule],
  controllers: [GastosController],
  providers: [GastosService],
  exports: [GastosService],
})
export class GastosModule implements OnModuleInit {
  constructor(
    private readonly archivos: ArchivosService,
    private readonly unidad: UnidadDeTrabajo,
  ) {}

  /** El dueño (M11 L propio) ve el soporte de los gastos de sus motos. */
  onModuleInit(): void {
    this.archivos.registrarResolver('soporte_gasto', async (usuario, archivoId) => {
      if (usuario.rol !== 'dueno' || !usuario.duenoId) return false;
      const g = await this.unidad.bd
        .selectFrom('gasto as g')
        .innerJoin('moto as m', 'm.id', 'g.moto_id')
        .select('g.id')
        .where('g.soporte_id', '=', archivoId)
        .where('m.dueno_id', '=', usuario.duenoId)
        .executeTakeFirst();
      return !!g;
    });
  }
}
