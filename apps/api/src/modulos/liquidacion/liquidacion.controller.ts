// T122, T124 · Endpoints de liquidación (contracts/api-rest.md §7): M16 de la matriz 3.3. Los
// roles que el contrato restringe más que la matriz (firma, fondo) se revisan en el
// servicio; «Mi día» es de MOT, PLA y VEN (el vendedor no tiene M16) y se revisa también allí.
import { Body, Controller, Get, HttpCode, Param, Post, Put, Query, Req } from '@nestjs/common';
import {
  AhorroEntrada,
  ConsultaLiquidacion,
  FirmaMotoristaEntrada,
  FondoMantenimiento,
  LiquidacionJornada,
  MiDia,
  MotoristaJornada,
  RepartoCostosEntrada,
  Uuid,
} from '@malibu/contratos';
import { Permiso, SoloSesion } from '../../comun/permisos.js';
import type { PeticionConSesion } from '../../comun/permisos.guard.js';
import { Respuesta } from '../../comun/respuesta.decorator.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { ValidacionZod } from '../../comun/validacion.pipe.js';
import { origen } from '../auth/auth.controller.js';
import { LiquidacionService } from './liquidacion.service.js';
import { MotoristasService } from './motoristas.service.js';
import { RepartoService } from './reparto.service.js';

const yo = (req: PeticionConSesion) => req.usuario as UsuarioSesion;

@Controller()
export class LiquidacionController {
  constructor(
    private readonly liquidacion: LiquidacionService,
    private readonly motoristas: MotoristasService,
    private readonly reparto: RepartoService,
  ) {}

  @Get('jornadas/:id/liquidacion')
  @Permiso('M16', 'L')
  @Respuesta(LiquidacionJornada)
  obtener(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Query(new ValidacionZod(ConsultaLiquidacion)) c: ConsultaLiquidacion,
    @Req() req: PeticionConSesion,
  ) {
    return this.liquidacion.obtener(yo(req), req.alcance, id, c.version);
  }

  /** Cuánto asume cada moto de la planillera y de los almuerzos (RF-076): ADM, SEC y JP. */
  @Put('jornadas/:id/reparto-costos')
  @Permiso('M16', 'A')
  @Respuesta(LiquidacionJornada)
  async repartir(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(RepartoCostosEntrada)) r: RepartoCostosEntrada,
    @Req() req: PeticionConSesion,
  ) {
    await this.reparto.ajustar(req.alcance, id, r);
    return this.liquidacion.obtener(yo(req), req.alcance, id);
  }

  @Get('yo/mi-dia')
  @SoloSesion()
  @Respuesta(MiDia)
  miDia(@Req() req: PeticionConSesion) {
    return this.liquidacion.miDia(yo(req));
  }

  @Put('jornadas/:id/motoristas/:empleado_id/ahorro')
  @Permiso('M16', 'A')
  @Respuesta(MotoristaJornada)
  ahorro(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Param('empleado_id', new ValidacionZod(Uuid)) empleadoId: string,
    @Body(new ValidacionZod(AhorroEntrada)) a: AhorroEntrada,
    @Req() req: PeticionConSesion,
  ) {
    return this.motoristas.ahorro(
      yo(req),
      req.alcance,
      id,
      empleadoId,
      a,
      req.header('x-dispositivo-id') ?? null,
    );
  }

  @Post('jornadas/:id/motoristas/:empleado_id/firma')
  @HttpCode(200)
  @Permiso('M16', 'P')
  @Respuesta(MotoristaJornada)
  firmar(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Param('empleado_id', new ValidacionZod(Uuid)) empleadoId: string,
    @Body(new ValidacionZod(FirmaMotoristaEntrada)) f: FirmaMotoristaEntrada,
    @Req() req: PeticionConSesion,
  ) {
    return this.motoristas.firmar(
      yo(req),
      id,
      empleadoId,
      f,
      origen(req, req.header('x-dispositivo-id')),
    );
  }

  @Get('fondos-mantenimiento')
  @Permiso('M16', 'L')
  @Respuesta(FondoMantenimiento)
  fondo(@Req() req: PeticionConSesion) {
    return this.liquidacion.fondoMantenimiento(yo(req));
  }
}
