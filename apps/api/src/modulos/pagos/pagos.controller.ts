// T094 · Endpoints de cobros (contracts/api-rest.md §5): M08 de la matriz 3.3.
import { Body, Controller, HttpCode, Param, Post, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import { AnulacionPago, PagoEntrada, PagoRespuesta, ResultadoPago, Uuid } from '@malibu/contratos';
import { SinUnidadDeTrabajo, contextoDePeticion } from '../../bd/unidad-trabajo.js';
import { LimiteIngreso } from '../../comun/limites.js';
import { Permiso } from '../../comun/permisos.js';
import type { PeticionConSesion } from '../../comun/permisos.guard.js';
import { Respuesta } from '../../comun/respuesta.decorator.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { ValidacionZod } from '../../comun/validacion.pipe.js';
import { AnulacionService } from '../servicios/anulacion.service.js';
import { origen as origenDe } from '../auth/auth.controller.js';
import { PagosService } from './pagos.service.js';

@Controller('pagos')
export class PagosController {
  constructor(
    private readonly pagos: PagosService,
    private readonly anulacion: AnulacionService,
  ) {}

  @Post()
  @Permiso('M08', 'C')
  @Respuesta(ResultadoPago)
  async crear(
    @Body(new ValidacionZod(PagoEntrada)) p: PagoEntrada,
    @Req() req: PeticionConSesion,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ResultadoPago> {
    const { resultado, creado } = await this.pagos.crear(
      req.usuario as UsuarioSesion,
      req.alcance,
      p,
      req.header('x-dispositivo-id') ?? null,
    );
    if (!creado) res.status(200);
    return resultado;
  }

  /** ADM, o quien registra cobros con la autorización de un administrador (D-10: SEC no anula sola). */
  @Post(':id/anular')
  @HttpCode(200)
  @Permiso('M08', 'L')
  @LimiteIngreso()
  @SinUnidadDeTrabajo()
  @Respuesta(PagoRespuesta)
  anular(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(AnulacionPago)) a: AnulacionPago,
    @Req() req: PeticionConSesion,
  ) {
    return this.anulacion.anularPago(
      req.usuario as UsuarioSesion,
      id,
      a,
      origenDe(req),
      contextoDePeticion(req),
    );
  }
}
