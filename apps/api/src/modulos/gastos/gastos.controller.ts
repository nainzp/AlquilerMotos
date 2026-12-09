// T108 · Endpoints de gastos de playa (contracts/api-rest.md §6): M11 de la matriz 3.3.
import { Body, Controller, Get, HttpCode, Param, Post, Query, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import {
  AnulacionRegistro,
  ConsultaGastos,
  GastoEntrada,
  GastoRespuesta,
  Paginado,
  Uuid,
} from '@malibu/contratos';
import { Permiso } from '../../comun/permisos.js';
import type { PeticionConSesion } from '../../comun/permisos.guard.js';
import { Respuesta } from '../../comun/respuesta.decorator.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { ValidacionZod } from '../../comun/validacion.pipe.js';
import { GastosService } from './gastos.service.js';

const yo = (req: PeticionConSesion) => req.usuario as UsuarioSesion;

@Controller('gastos')
export class GastosController {
  constructor(private readonly gastos: GastosService) {}

  @Post()
  @Permiso('M11', 'C')
  @Respuesta(GastoRespuesta)
  async crear(
    @Body(new ValidacionZod(GastoEntrada)) e: GastoEntrada,
    @Req() req: PeticionConSesion,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { gasto, creado } = await this.gastos.crear(
      yo(req),
      e,
      req.header('x-dispositivo-id') ?? null,
    );
    if (!creado) res.status(200);
    return gasto;
  }

  @Get()
  @Permiso('M11', 'L')
  @Respuesta(Paginado(GastoRespuesta))
  listar(
    @Query(new ValidacionZod(ConsultaGastos)) c: ConsultaGastos,
    @Req() req: PeticionConSesion,
  ) {
    return this.gastos.listar(yo(req), req.alcance, c);
  }

  /** ADM, o JP con un gasto del día registrado por otro (RN-18). */
  @Post(':id/anular')
  @HttpCode(200)
  @Permiso('M11', 'L')
  @Respuesta(GastoRespuesta)
  anular(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(AnulacionRegistro)) a: AnulacionRegistro,
    @Req() req: PeticionConSesion,
  ) {
    return this.gastos.anular(yo(req), id, a.motivo);
  }
}
