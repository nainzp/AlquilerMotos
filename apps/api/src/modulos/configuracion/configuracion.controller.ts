// T073 · Endpoints de configuración (contracts/api-rest.md §3): planes (M01; PLA y VEN solo «L
// (tarifas)»), parámetros y tramos de la planillera (M01, sin acceso para «tarifas»).
import { Body, Controller, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import {
  ConsultaPlanes,
  IdCatalogo,
  ParametroEntrada,
  ParametroRespuesta,
  ParametrosRespuesta,
  PlanEntrada,
  PlanRespuesta,
  TramosEntrada,
  TramosRespuesta,
} from '@malibu/contratos';
import { z } from 'zod';
import { ErrorAcceso } from '../../comun/errores.js';
import { Permiso } from '../../comun/permisos.js';
import type { PeticionConSesion } from '../../comun/permisos.guard.js';
import { Respuesta } from '../../comun/respuesta.decorator.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { ValidacionZod } from '../../comun/validacion.pipe.js';
import { ConfiguracionService } from './configuracion.service.js';

const yo = (req: PeticionConSesion) => req.usuario as UsuarioSesion;

/** «L (tarifas)» solo alcanza a los planes de tarifa (matriz 3.3, M01). */
function exigirMasQueTarifas(req: PeticionConSesion): void {
  if (req.alcance === 'tarifas') {
    throw new ErrorAcceso('FUERA_DE_ALCANCE', 'Su rol solo consulta las tarifas');
  }
}

@Controller('planes')
export class PlanesController {
  constructor(private readonly config: ConfiguracionService) {}

  @Get()
  @Permiso('M01', 'L')
  @Respuesta(z.array(PlanRespuesta))
  listar(@Query(new ValidacionZod(ConsultaPlanes)) c: ConsultaPlanes) {
    return this.config.listarPlanes(c);
  }

  @Post()
  @Permiso('M01', 'C')
  @Respuesta(PlanRespuesta)
  crear(@Body(new ValidacionZod(PlanEntrada)) e: PlanEntrada, @Req() req: PeticionConSesion) {
    return this.config.crearPlan(yo(req), e);
  }

  @Post(':id/inactivar')
  @HttpCode(200)
  @Permiso('M01', 'A')
  @Respuesta(PlanRespuesta)
  inactivar(@Param('id', new ValidacionZod(IdCatalogo)) id: number) {
    return this.config.inactivarPlan(id);
  }
}

@Controller('parametros')
export class ParametrosController {
  constructor(private readonly config: ConfiguracionService) {}

  @Get()
  @Permiso('M01', 'L')
  @Respuesta(ParametrosRespuesta)
  listar(@Req() req: PeticionConSesion) {
    exigirMasQueTarifas(req);
    return this.config.listarParametros();
  }

  @Post()
  @Permiso('M01', 'C')
  @Respuesta(ParametroRespuesta)
  crear(
    @Body(new ValidacionZod(ParametroEntrada)) e: ParametroEntrada,
    @Req() req: PeticionConSesion,
  ) {
    return this.config.crearParametro(yo(req), e);
  }
}

@Controller('tramos-planillera')
export class TramosController {
  constructor(private readonly config: ConfiguracionService) {}

  @Get()
  @Permiso('M01', 'L')
  @Respuesta(TramosRespuesta)
  listar(@Req() req: PeticionConSesion) {
    exigirMasQueTarifas(req);
    return this.config.listarTramos();
  }

  @Post()
  @Permiso('M01', 'C')
  @Respuesta(TramosRespuesta)
  crear(@Body(new ValidacionZod(TramosEntrada)) e: TramosEntrada) {
    return this.config.crearTramos(e);
  }
}
