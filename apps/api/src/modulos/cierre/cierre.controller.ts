// T135, T136 · Endpoints del cierre (contracts/api-rest.md §8): M15 de la matriz 3.3. Consultan ADM,
// SEC y JP; iniciar es de SEC y ADM (se revisa en el servicio); firmar, aprobar y devolver usan la «P»
// de M15 y el servicio revisa la etapa y el rol de cada uno (RF-043, RN-17).
import { Body, Controller, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import {
  AprobacionEntrada,
  AprobacionRespuesta,
  ConfirmacionDispositivo,
  DevolucionEntrada,
  DispositivoCierre,
  EstadoCierreRespuesta,
  FirmaCierreEntrada,
  IniciarCierreEntrada,
  Uuid,
  VerificacionCierre as VerificacionRespuesta,
} from '@malibu/contratos';
import { SinUnidadDeTrabajo, contextoDePeticion } from '../../bd/unidad-trabajo.js';
import { LimiteIngreso } from '../../comun/limites.js';
import { Permiso } from '../../comun/permisos.js';
import type { PeticionConSesion } from '../../comun/permisos.guard.js';
import { Respuesta } from '../../comun/respuesta.decorator.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { ValidacionZod } from '../../comun/validacion.pipe.js';
import { origen } from '../auth/auth.controller.js';
import { AprobacionCierre } from './aprobacion.service.js';
import { FirmasCierre } from './firmas.service.js';

const yo = (req: PeticionConSesion) => req.usuario as UsuarioSesion;

@Controller('jornadas/:id/cierre')
export class CierreController {
  constructor(
    private readonly firmas: FirmasCierre,
    private readonly aprobacion: AprobacionCierre,
  ) {}

  @Get('verificacion')
  @Permiso('M15', 'L')
  @Respuesta(VerificacionRespuesta)
  verificacion(@Param('id', new ValidacionZod(Uuid)) id: string, @Req() req: PeticionConSesion) {
    return this.firmas.obtener(yo(req), id);
  }

  @Post('iniciar')
  @HttpCode(200)
  @Permiso('M15', 'L')
  @Respuesta(EstadoCierreRespuesta)
  iniciar(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(IniciarCierreEntrada)) e: IniciarCierreEntrada,
    @Req() req: PeticionConSesion,
  ) {
    return this.firmas.iniciar(yo(req), id, e);
  }

  @Post('firmas')
  @HttpCode(200)
  @Permiso('M15', 'P')
  @LimiteIngreso()
  @SinUnidadDeTrabajo()
  @Respuesta(EstadoCierreRespuesta)
  firmar(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(FirmaCierreEntrada)) e: FirmaCierreEntrada,
    @Req() req: PeticionConSesion,
  ) {
    return this.firmas.firmar(yo(req), id, e, origen(req), contextoDePeticion(req));
  }

  /** RF-042: confirmación explícita del jefe de playa; el servicio revisa quién puede. */
  @Post('dispositivos/:dispositivo_id/confirmar')
  @HttpCode(200)
  @Permiso('M15', 'P')
  @Respuesta(DispositivoCierre)
  confirmarDispositivo(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Param('dispositivo_id', new ValidacionZod(Uuid)) dispositivoId: string,
    @Body(new ValidacionZod(ConfirmacionDispositivo)) e: ConfirmacionDispositivo,
    @Req() req: PeticionConSesion,
  ) {
    return this.firmas.confirmarDispositivo(yo(req), id, dispositivoId, e);
  }

  // Sin unidad de trabajo: la aprobación abre su propia transacción SERIALIZABLE con reintentos.
  @Post('aprobar')
  @HttpCode(200)
  @Permiso('M15', 'P')
  @LimiteIngreso()
  @SinUnidadDeTrabajo()
  @Respuesta(AprobacionRespuesta)
  aprobar(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(AprobacionEntrada)) e: AprobacionEntrada,
    @Req() req: PeticionConSesion,
  ) {
    return this.aprobacion.aprobar(yo(req), id, e, origen(req), contextoDePeticion(req));
  }

  @Post('devolver')
  @HttpCode(200)
  @Permiso('M15', 'P')
  @Respuesta(EstadoCierreRespuesta)
  devolver(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(DevolucionEntrada)) e: DevolucionEntrada,
    @Req() req: PeticionConSesion,
  ) {
    return this.firmas.devolver(yo(req), id, e);
  }
}
