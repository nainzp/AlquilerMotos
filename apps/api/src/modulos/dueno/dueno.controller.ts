// T163 · Consulta del dueño (contracts/api-rest.md §10): M16 de la matriz con alcance propio.
import { Controller, Get, Param, Query, Req } from '@nestjs/common';
import {
  ConsultaLiquidacionDueno,
  ConsultaResumenDueno,
  LiquidacionDueno,
  ResumenDueno,
  Uuid,
} from '@malibu/contratos';
import { Permiso } from '../../comun/permisos.js';
import type { PeticionConSesion } from '../../comun/permisos.guard.js';
import { Respuesta } from '../../comun/respuesta.decorator.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { ValidacionZod } from '../../comun/validacion.pipe.js';
import { DuenoService } from './dueno.service.js';

@Controller('dueno')
export class DuenoController {
  constructor(private readonly dueno: DuenoService) {}

  @Get('resumen')
  @Permiso('M16', 'L')
  @Respuesta(ResumenDueno)
  resumen(
    @Query(new ValidacionZod(ConsultaResumenDueno)) c: ConsultaResumenDueno,
    @Req() req: PeticionConSesion,
  ) {
    return this.dueno.resumen(req.usuario as UsuarioSesion, c);
  }

  @Get('liquidaciones/:jornada_id')
  @Permiso('M16', 'L')
  @Respuesta(LiquidacionDueno)
  liquidacion(
    @Param('jornada_id', new ValidacionZod(Uuid)) jornadaId: string,
    @Query(new ValidacionZod(ConsultaLiquidacionDueno)) c: ConsultaLiquidacionDueno,
    @Req() req: PeticionConSesion,
  ) {
    return this.dueno.liquidacionDia(req.usuario as UsuarioSesion, jornadaId, c.moto_id);
  }
}
