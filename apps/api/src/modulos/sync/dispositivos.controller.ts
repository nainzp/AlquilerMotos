// T149 · Dispositivos (contracts/api-rest.md §9, RF-063): latido de la playa cada 30 s y consulta de JP
// y ADM con el último contacto y las operaciones sin sincronizar.
import { Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import { LatidoEntrada, ListadoDispositivos, SinContenido } from '@malibu/contratos';
import { SoloSesion } from '../../comun/permisos.js';
import type { PeticionConSesion } from '../../comun/permisos.guard.js';
import { exigirRol } from '../../comun/registros.js';
import { Respuesta } from '../../comun/respuesta.decorator.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { ValidacionZod } from '../../comun/validacion.pipe.js';
import { CABECERA_SECRETO_DISPOSITIVO } from '../auth/dispositivos.js';
import { ROLES_PLAYA } from '../auth/pin.service.js';
import { DispositivosService } from './dispositivos.service.js';

@Controller('dispositivos')
export class DispositivosController {
  constructor(private readonly dispositivos: DispositivosService) {}

  @Post('latido')
  @HttpCode(204)
  @SoloSesion()
  @Respuesta(SinContenido)
  async latido(
    @Body(new ValidacionZod(LatidoEntrada)) e: LatidoEntrada,
    @Req() req: PeticionConSesion,
  ): Promise<void> {
    const usuario = req.usuario as UsuarioSesion;
    exigirRol(usuario, ROLES_PLAYA);
    await this.dispositivos.latido(
      usuario,
      e,
      req.header('user-agent') ?? null,
      req.header(CABECERA_SECRETO_DISPOSITIVO) ?? null,
    );
  }

  @Get()
  @SoloSesion()
  @Respuesta(ListadoDispositivos)
  listar(@Req() req: PeticionConSesion) {
    exigirRol(req.usuario as UsuarioSesion, ['jefe_playa', 'administrador']);
    return this.dispositivos.listar();
  }
}
