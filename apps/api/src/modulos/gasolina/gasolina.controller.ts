// T107 · Endpoints de gasolina (contracts/api-rest.md §4 y §6): M10 de la matriz 3.3. Los roles que el
// contrato restringe más que la matriz (tanqueos, compras, precio real) se revisan en el servicio.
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
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  AnulacionRegistro,
  CompraGasolinaEntrada,
  CompraGasolinaRespuesta,
  ConsultaCompras,
  ConsultaTanqueos,
  GasolinaJornada,
  MotoJornada,
  MotoTanqueando,
  Paginado,
  PrecioRealEntrada,
  TanqueoEntrada,
  TanqueoRespuesta,
  Uuid,
} from '@malibu/contratos';
import { Permiso } from '../../comun/permisos.js';
import type { PeticionConSesion } from '../../comun/permisos.guard.js';
import { Respuesta } from '../../comun/respuesta.decorator.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { ValidacionZod } from '../../comun/validacion.pipe.js';
import { GasolinaService } from './gasolina.service.js';

const yo = (req: PeticionConSesion) => req.usuario as UsuarioSesion;

@Controller()
export class GasolinaController {
  constructor(private readonly gasolina: GasolinaService) {}

  @Patch('tanqueos/motos/:moto_id')
  @Permiso('M10', 'C')
  @Respuesta(MotoJornada)
  tanqueando(
    @Param('moto_id', new ValidacionZod(Uuid)) motoId: string,
    @Body(new ValidacionZod(MotoTanqueando)) t: MotoTanqueando,
    @Req() req: PeticionConSesion,
  ) {
    return this.gasolina.tanqueando(yo(req), motoId, t);
  }

  @Post('tanqueos')
  @Permiso('M10', 'C')
  @Respuesta(TanqueoRespuesta)
  async crearTanqueo(
    @Body(new ValidacionZod(TanqueoEntrada)) e: TanqueoEntrada,
    @Req() req: PeticionConSesion,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { tanqueo, creado } = await this.gasolina.crearTanqueo(
      yo(req),
      e,
      req.header('x-dispositivo-id') ?? null,
    );
    if (!creado) res.status(200);
    return tanqueo;
  }

  @Get('tanqueos')
  @Permiso('M10', 'L')
  @Respuesta(Paginado(TanqueoRespuesta))
  listarTanqueos(
    @Query(new ValidacionZod(ConsultaTanqueos)) c: ConsultaTanqueos,
    @Req() req: PeticionConSesion,
  ) {
    return this.gasolina.listarTanqueos(yo(req), req.alcance, c);
  }

  @Post('tanqueos/:id/aprobar')
  @HttpCode(200)
  @Permiso('M10', 'P')
  @Respuesta(TanqueoRespuesta)
  aprobarTanqueo(@Param('id', new ValidacionZod(Uuid)) id: string, @Req() req: PeticionConSesion) {
    return this.gasolina.aprobarTanqueo(yo(req), id);
  }

  /** ADM, o JP con un registro del día creado por otro (RN-18). */
  @Post('tanqueos/:id/anular')
  @HttpCode(200)
  @Permiso('M10', 'L')
  @Respuesta(TanqueoRespuesta)
  anularTanqueo(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(AnulacionRegistro)) a: AnulacionRegistro,
    @Req() req: PeticionConSesion,
  ) {
    return this.gasolina.anularTanqueo(yo(req), id, a.motivo);
  }

  @Post('compras-gasolina')
  @Permiso('M10', 'C')
  @Respuesta(CompraGasolinaRespuesta)
  async crearCompra(
    @Body(new ValidacionZod(CompraGasolinaEntrada)) e: CompraGasolinaEntrada,
    @Req() req: PeticionConSesion,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { compra, creado } = await this.gasolina.crearCompra(yo(req), e);
    if (!creado) res.status(200);
    return compra;
  }

  @Get('compras-gasolina')
  @Permiso('M10', 'L')
  @Respuesta(Paginado(CompraGasolinaRespuesta))
  listarCompras(
    @Query(new ValidacionZod(ConsultaCompras)) c: ConsultaCompras,
    @Req() req: PeticionConSesion,
  ) {
    return this.gasolina.listarCompras(yo(req), req.alcance, c);
  }

  @Post('compras-gasolina/:id/anular')
  @HttpCode(200)
  @Permiso('M10', 'L')
  @Respuesta(CompraGasolinaRespuesta)
  anularCompra(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(AnulacionRegistro)) a: AnulacionRegistro,
    @Req() req: PeticionConSesion,
  ) {
    return this.gasolina.anularCompra(yo(req), id, a.motivo);
  }

  @Get('jornadas/:id/gasolina')
  @Permiso('M10', 'L')
  @Respuesta(GasolinaJornada)
  resumen(@Param('id', new ValidacionZod(Uuid)) id: string, @Req() req: PeticionConSesion) {
    return this.gasolina.resumen(yo(req), req.alcance, id);
  }

  /** SEC y ADM (RF-025); el motivo pasa al contexto de auditoría. */
  @Put('jornadas/:id/precio-real-galon')
  @Permiso('M10', 'C')
  @Respuesta(GasolinaJornada)
  precioReal(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(PrecioRealEntrada)) p: PrecioRealEntrada,
    @Req() req: PeticionConSesion,
  ) {
    return this.gasolina.fijarPrecioReal(yo(req), req.alcance, id, p);
  }
}
