// T110 · Endpoints del dron (contracts/api-rest.md §6): M13 de la matriz 3.3.
import { Body, Controller, Get, HttpCode, Param, Post, Query, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import {
  AnulacionRegistro,
  ConsultaDron,
  ListadoDron,
  RegistroDronEntrada,
  RegistroDronRespuesta,
  Uuid,
} from '@malibu/contratos';
import { Permiso } from '../../comun/permisos.js';
import type { PeticionConSesion } from '../../comun/permisos.guard.js';
import { Respuesta } from '../../comun/respuesta.decorator.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { ValidacionZod } from '../../comun/validacion.pipe.js';
import { DronService } from './dron.service.js';

const yo = (req: PeticionConSesion) => req.usuario as UsuarioSesion;

@Controller('registros-dron')
export class DronController {
  constructor(private readonly dron: DronService) {}

  @Post()
  @Permiso('M13', 'C')
  @Respuesta(RegistroDronRespuesta)
  async crear(
    @Body(new ValidacionZod(RegistroDronEntrada)) e: RegistroDronEntrada,
    @Req() req: PeticionConSesion,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { registro, creado } = await this.dron.crear(
      yo(req),
      e,
      req.header('x-dispositivo-id') ?? null,
    );
    if (!creado) res.status(200);
    return registro;
  }

  @Get()
  @Permiso('M13', 'L')
  @Respuesta(ListadoDron)
  listar(@Query(new ValidacionZod(ConsultaDron)) c: ConsultaDron) {
    return this.dron.listar(c);
  }

  /** ADM, o JP con un registro del día creado por otro (RN-18). */
  @Post(':id/anular')
  @HttpCode(200)
  @Permiso('M13', 'L')
  @Respuesta(RegistroDronRespuesta)
  anular(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(AnulacionRegistro)) a: AnulacionRegistro,
    @Req() req: PeticionConSesion,
  ) {
    return this.dron.anular(yo(req), id, a.motivo);
  }
}
