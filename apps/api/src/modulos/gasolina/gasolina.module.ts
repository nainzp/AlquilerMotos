import { Module, type OnModuleInit } from '@nestjs/common';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { ArchivosModule } from '../archivos/archivos.module.js';
import { ArchivosService } from '../archivos/archivos.service.js';
import { NotificacionesModule } from '../notificaciones/notificaciones.module.js';
import { ServiciosModule } from '../servicios/servicios.module.js';
import { GasolinaController } from './gasolina.controller.js';
import { GasolinaService } from './gasolina.service.js';

@Module({
  imports: [ServiciosModule, ArchivosModule, NotificacionesModule],
  controllers: [GasolinaController],
  providers: [GasolinaService],
  exports: [GasolinaService],
})
export class GasolinaModule implements OnModuleInit {
  constructor(
    private readonly archivos: ArchivosService,
    private readonly unidad: UnidadDeTrabajo,
  ) {}

  /** El dueño (M10 L propio) ve el recibo de los tanqueos de sus motos. */
  onModuleInit(): void {
    this.archivos.registrarResolver('recibo_tanqueo', async (usuario, archivoId) => {
      if (usuario.rol !== 'dueno' || !usuario.duenoId) return false;
      const t = await this.unidad.bd
        .selectFrom('tanqueo as t')
        .innerJoin('moto as m', 'm.id', 't.moto_id')
        .select('t.id')
        .where('t.recibo_id', '=', archivoId)
        .where('m.dueno_id', '=', usuario.duenoId)
        .executeTakeFirst();
      return !!t;
    });
  }
}
