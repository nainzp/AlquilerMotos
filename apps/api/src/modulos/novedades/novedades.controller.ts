// T109 · Endpoints de novedades (contracts/api-rest.md §6): M12 de la matriz 3.3.
import { Body, Controller, Get, HttpCode, Param, Post, Query, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import {
  ConsultaNovedades,
  NovedadEntrada,
  NovedadRespuesta,
  Paginado,
  ResolucionNovedad,
  Uuid,
} from '@malibu/contratos';
import { Permiso } from '../../comun/permisos.js';
import type { PeticionConSesion } from '../../comun/permisos.guard.js';
import { Respuesta } from '../../comun/respuesta.decorator.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { ValidacionZod } from '../../comun/validacion.pipe.js';
import { NovedadesService } from './novedades.service.js';

const yo = (req: PeticionConSesion) => req.usuario as UsuarioSesion;

@Controller('novedades')
export class NovedadesController {
  constructor(private readonly novedades: NovedadesService) {}

  @Post()
  @Permiso('M12', 'C')
  @Respuesta(NovedadRespuesta)
  async crear(
    @Body(new ValidacionZod(NovedadEntrada)) e: NovedadEntrada,
    @Req() req: PeticionConSesion,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { novedad, creado } = await this.novedades.crear(
      yo(req),
      req.alcance,
      e,
      req.header('x-dispositivo-id') ?? null,
    );
    if (!creado) res.status(200);
    return novedad;
  }

  @Get()
  @Permiso('M12', 'L')
  @Respuesta(Paginado(NovedadRespuesta))
  listar(
    @Query(new ValidacionZod(ConsultaNovedades)) c: ConsultaNovedades,
    @Req() req: PeticionConSesion,
  ) {
    return this.novedades.listar(yo(req), req.alcance, c);
  }

  /** JP sin ajuste de valor; ADM con o sin ajuste; nunca quien reportó (RF-029). */
  @Post(':id/resolver')
  @HttpCode(200)
  @Permiso('M12', 'P')
  @Respuesta(NovedadRespuesta)
  resolver(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(ResolucionNovedad)) r: ResolucionNovedad,
    @Req() req: PeticionConSesion,
  ) {
    return this.novedades.resolver(yo(req), id, r);
  }
}
