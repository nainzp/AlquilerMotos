// T162, T169 · Centro de notificaciones (contracts/api-rest.md §9, RF-052) y suscripción a los avisos push.
// Cada usuario ve las suyas y las de su rol: basta la sesión.
import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import {
  BajaPushEntrada,
  ConfiguracionPush,
  ConsultaNotificaciones,
  ListadoNotificaciones,
  NotificacionesLeidas,
  ParametroNotificacion,
  SinContenido,
  SuscripcionPushEntrada,
} from '@malibu/contratos';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { SoloSesion } from '../../comun/permisos.js';
import type { PeticionConSesion } from '../../comun/permisos.guard.js';
import { Respuesta } from '../../comun/respuesta.decorator.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { ValidacionZod } from '../../comun/validacion.pipe.js';
import { dispositivoRegistrado } from '../servicios/reglas.js';
import { NotificacionesService } from './notificaciones.service.js';
import { PushService } from './push.service.js';

@Controller('notificaciones')
export class NotificacionesController {
  constructor(
    private readonly notificaciones: NotificacionesService,
    private readonly push: PushService,
    private readonly unidad: UnidadDeTrabajo,
  ) {}

  @Get()
  @SoloSesion()
  @Respuesta(ListadoNotificaciones)
  listar(
    @Query(new ValidacionZod(ConsultaNotificaciones)) c: ConsultaNotificaciones,
    @Req() req: PeticionConSesion,
  ) {
    return this.notificaciones.listar(req.usuario as UsuarioSesion, c.limite);
  }

  @Post('leer')
  @HttpCode(200)
  @SoloSesion()
  @Respuesta(NotificacionesLeidas)
  leerTodas(@Req() req: PeticionConSesion) {
    return this.notificaciones.leer(req.usuario as UsuarioSesion);
  }

  @Post(':id/leer')
  @HttpCode(200)
  @SoloSesion()
  @Respuesta(NotificacionesLeidas)
  leer(
    @Param('id', new ValidacionZod(ParametroNotificacion)) id: string,
    @Req() req: PeticionConSesion,
  ) {
    return this.notificaciones.leer(req.usuario as UsuarioSesion, id);
  }

  @Get('push')
  @SoloSesion()
  @Respuesta(ConfiguracionPush)
  configuracion() {
    return { clave_publica: this.push.clavePublica };
  }

  @Post('suscripcion')
  @HttpCode(204)
  @SoloSesion()
  @Respuesta(SinContenido)
  async suscribir(
    @Body(new ValidacionZod(SuscripcionPushEntrada)) e: SuscripcionPushEntrada,
    @Req() req: PeticionConSesion,
  ) {
    const dispositivo = await dispositivoRegistrado(
      this.unidad.bd,
      req.header('x-dispositivo-id') ?? null,
    );
    await this.push.suscribir(req.usuario as UsuarioSesion, e, dispositivo);
  }

  @Delete('suscripcion')
  @HttpCode(204)
  @SoloSesion()
  @Respuesta(SinContenido)
  async baja(
    @Body(new ValidacionZod(BajaPushEntrada)) e: BajaPushEntrada,
    @Req() req: PeticionConSesion,
  ) {
    await this.push.desactivar(req.usuario as UsuarioSesion, e.endpoint);
  }
}
