import { Module, type OnModuleInit } from '@nestjs/common';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { AuthModule } from '../auth/auth.module.js';
import { ArchivosModule } from '../archivos/archivos.module.js';
import { ArchivosService } from '../archivos/archivos.service.js';
import { NotificacionesModule } from '../notificaciones/notificaciones.module.js';
import { ServiciosModule } from '../servicios/servicios.module.js';
import { NovedadesController } from './novedades.controller.js';
import { NovedadesService } from './novedades.service.js';

@Module({
  imports: [AuthModule, ServiciosModule, ArchivosModule, NotificacionesModule],
  controllers: [NovedadesController],
  providers: [NovedadesService],
  exports: [NovedadesService],
})
export class NovedadesModule implements OnModuleInit {
  constructor(
    private readonly archivos: ArchivosService,
    private readonly unidad: UnidadDeTrabajo,
  ) {}

  /**
   * Fotos de novedades con alcance propio (M12 L propio): el dueño, las de sus motos; el motorista y el
   * vendedor, las de los servicios asignados a ellos.
   */
  onModuleInit(): void {
    this.archivos.registrarResolver('foto_novedad', async (usuario, archivoId) => {
      const fila = await this.unidad.bd
        .selectFrom('novedad_archivo as na')
        .innerJoin('novedad as n', 'n.id', 'na.novedad_id')
        .leftJoin('moto as m', 'm.id', 'n.moto_id')
        .leftJoin('servicio as s', 's.id', 'n.servicio_id')
        .select(['n.reportado_por', 'm.dueno_id', 's.motorista_id', 's.vendedor_id'])
        .where('na.archivo_id', '=', archivoId)
        .executeTakeFirst();
      if (!fila) return false;
      if (usuario.rol === 'dueno') return !!usuario.duenoId && fila.dueno_id === usuario.duenoId;
      return (
        fila.reportado_por === usuario.id ||
        (!!usuario.empleadoId &&
          (fila.motorista_id === usuario.empleadoId || fila.vendedor_id === usuario.empleadoId))
      );
    });
  }
}
