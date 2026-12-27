// T090 · Endpoints de la jornada (contracts/api-rest.md §4): M06 de la matriz 3.3.
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import {
  CambioMotoJornada,
  CambioMotoristas,
  CambioPlanillera,
  EstadoCierreRespuesta,
  ConsultaJornadas,
  EstadoJornadaActual,
  JornadaApertura,
  JornadaHistorial,
  JornadaRespuesta,
  LecturaMotoEntrada,
  MotoJornada,
  MotoristasJornada,
  Paginado,
  ReaperturaEntrada,
  UltimosHorometros,
  Uuid,
} from '@malibu/contratos';
import { LimiteIngreso } from '../../comun/limites.js';
import { Permiso } from '../../comun/permisos.js';
import type { PeticionConSesion } from '../../comun/permisos.guard.js';
import { Respuesta } from '../../comun/respuesta.decorator.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { ValidacionZod } from '../../comun/validacion.pipe.js';
import { origen } from '../auth/auth.controller.js';
import { JornadasService } from './jornadas.service.js';
import { ReaperturaService } from './reapertura.service.js';

@Controller('jornadas')
export class JornadasController {
  constructor(
    private readonly jornadas: JornadasService,
    private readonly reapertura: ReaperturaService,
  ) {}

  @Post(':id/reabrir')
  @HttpCode(200)
  @Permiso('M19', 'P')
  @LimiteIngreso()
  @Respuesta(EstadoCierreRespuesta)
  reabrir(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(ReaperturaEntrada)) e: ReaperturaEntrada,
    @Req() req: PeticionConSesion,
  ) {
    return this.reapertura.reabrir(req.usuario as UsuarioSesion, id, e, origen(req));
  }

  @Post()
  @Permiso('M06', 'C')
  @Respuesta(JornadaRespuesta)
  abrir(
    @Body(new ValidacionZod(JornadaApertura)) a: JornadaApertura,
    @Req() req: PeticionConSesion,
  ) {
    return this.jornadas.abrir(req.usuario as UsuarioSesion, a);
  }

  @Get('actual')
  @Permiso('M06', 'L')
  @Respuesta(JornadaRespuesta)
  actual() {
    return this.jornadas.actual();
  }

  @Get('actual/estado')
  @Permiso('M06', 'L')
  @Respuesta(EstadoJornadaActual)
  estado(@Req() req: PeticionConSesion) {
    return this.jornadas.estado(req.usuario as UsuarioSesion);
  }

  @Get('horometros')
  @Permiso('M06', 'C')
  @Respuesta(UltimosHorometros)
  horometros() {
    return this.jornadas.horometros();
  }

  @Put(':id/motos/:moto_id/horometro')
  @Permiso('M06', 'A')
  @Respuesta(MotoJornada)
  registrarHorometro(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Param('moto_id', new ValidacionZod(Uuid)) motoId: string,
    @Body(new ValidacionZod(LecturaMotoEntrada)) e: LecturaMotoEntrada,
  ) {
    return this.jornadas.registrarHorometro(id, motoId, e);
  }

  @Get()
  @Permiso('M06', 'L')
  @Respuesta(Paginado(JornadaHistorial))
  listar(
    @Query(new ValidacionZod(ConsultaJornadas)) c: ConsultaJornadas,
    @Req() req: PeticionConSesion,
  ) {
    return this.jornadas.listar(req.usuario as UsuarioSesion, c);
  }

  @Patch(':id/motos/:moto_id')
  @Permiso('M06', 'A')
  @Respuesta(MotoJornada)
  cambiarMoto(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Param('moto_id', new ValidacionZod(Uuid)) motoId: string,
    @Body(new ValidacionZod(CambioMotoJornada)) c: CambioMotoJornada,
  ) {
    return this.jornadas.cambiarMoto(id, motoId, c);
  }

  @Put(':id/motoristas')
  @Permiso('M06', 'A')
  @Respuesta(MotoristasJornada)
  cambiarMotoristas(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(CambioMotoristas)) c: CambioMotoristas,
  ) {
    return this.jornadas.cambiarMotoristas(id, c);
  }

  @Patch(':id/planillera')
  @Permiso('M06', 'A')
  @Respuesta(JornadaRespuesta)
  cambiarPlanillera(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(CambioPlanillera)) c: CambioPlanillera,
  ) {
    return this.jornadas.cambiarPlanillera(id, c.planillero_id);
  }
}
