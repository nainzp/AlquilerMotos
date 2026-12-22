// T075 · Endpoints del PIN de playa (contracts/api-rest.md §2, RF-059).
import { Body, Controller, HttpCode, Post, Put, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import {
  DesbloquearPinEntrada,
  DesbloquearPinRespuesta,
  PinEntrada,
  SinContenido,
} from '@malibu/contratos';
import { SinUnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { LimiteIngreso } from '../../comun/limites.js';
import { SoloSesion } from '../../comun/permisos.js';
import type { PeticionConSesion } from '../../comun/permisos.guard.js';
import { Respuesta } from '../../comun/respuesta.decorator.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { ValidacionZod } from '../../comun/validacion.pipe.js';
import { fijarCookie, origen } from './auth.controller.js';
import { PinService } from './pin.service.js';

@Controller('auth/pin')
export class PinController {
  constructor(private readonly pin: PinService) {}

  @Put()
  @HttpCode(204)
  @SoloSesion()
  @LimiteIngreso()
  @Respuesta(SinContenido)
  async fijar(
    @Body(new ValidacionZod(PinEntrada)) e: PinEntrada,
    @Req() req: PeticionConSesion,
  ): Promise<void> {
    await this.pin.fijar(req.usuario as UsuarioSesion, e.contrasena, e.pin, origen(req));
  }

  // Sin unidad de trabajo: los PIN errados deben quedar registrados aunque se responda 401.
  @Post('desbloquear')
  @HttpCode(200)
  @SoloSesion()
  @LimiteIngreso()
  @SinUnidadDeTrabajo()
  @Respuesta(DesbloquearPinRespuesta)
  async desbloquear(
    @Body(new ValidacionZod(DesbloquearPinEntrada)) e: DesbloquearPinEntrada,
    @Req() req: PeticionConSesion,
    @Res({ passthrough: true }) res: Response,
  ): Promise<DesbloquearPinRespuesta> {
    const r = await this.pin.desbloquear(
      req.usuario as UsuarioSesion,
      e.usuario,
      e.pin,
      origen(req, req.header('x-dispositivo-id')),
    );
    fijarCookie(res, r.renovacion.token, r.renovacion.expiraEn);
    return {
      token_acceso: r.tokenAcceso,
      expira_en: r.expiraEn.toISOString(),
      usuario: r.usuario,
      cambio_operador: r.cambio,
      ...(r.dispositivoSecreto ? { dispositivo_secreto: r.dispositivoSecreto } : {}),
    };
  }
}
