// T109 · Endpoints de novedades (contracts/api-rest.md §6): M12 de la matriz 3.3.
import { Body, Controller, Get, HttpCode, Param, Post, Query, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import {
  AutorizacionNovedad,
  AvisoNovedad,
  ConsultaNovedades,
  NovedadEntrada,
  NovedadRespuesta,
  Paginado,
  ResolucionNovedad,
  Uuid,
} from '@malibu/contratos';
import { SinUnidadDeTrabajo, contextoDePeticion } from '../../bd/unidad-trabajo.js';
import { LimiteIngreso } from '../../comun/limites.js';
import { Permiso } from '../../comun/permisos.js';
import type { PeticionConSesion } from '../../comun/permisos.guard.js';
import { Respuesta } from '../../comun/respuesta.decorator.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { ValidacionZod } from '../../comun/validacion.pipe.js';
import { origen } from '../auth/auth.controller.js';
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

  /** Otra persona la resuelve con su usuario y contraseña, sin cerrar la sesión de quien la atiende. */
  @Post(':id/autorizar')
  @HttpCode(200)
  @Permiso('M12', 'C')
  @LimiteIngreso()
  @SinUnidadDeTrabajo()
  @Respuesta(NovedadRespuesta)
  async autorizar(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(AutorizacionNovedad)) a: AutorizacionNovedad,
    @Req() req: PeticionConSesion,
  ) {
    await this.novedades.exigirVisible(yo(req), req.alcance, id);
    return this.novedades.autorizar(yo(req), id, a, origen(req), contextoDePeticion(req));
  }

  /** Aviso en la campana a quienes pueden resolverla. */
  @Post(':id/avisar')
  @HttpCode(200)
  @Permiso('M12', 'C')
  @Respuesta(AvisoNovedad)
  async avisar(@Param('id', new ValidacionZod(Uuid)) id: string, @Req() req: PeticionConSesion) {
    await this.novedades.exigirVisible(yo(req), req.alcance, id);
    return this.novedades.avisar(yo(req), id);
  }

  /**
   * JP sin ajuste de valor; ADM con o sin ajuste; nunca quien reportó (RF-029), salvo el ADM con las devoluciones
   * (RF-074).
   */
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
