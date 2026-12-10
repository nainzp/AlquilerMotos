// T133 · Caja (contracts/api-rest.md §8): M14 de la matriz 3.3. Consultan ADM, SEC y JP; el arqueo
// (A) es de la secretaria: la matriz manda sobre el «SEC, ADM» del contrato.
import { Body, Controller, Get, Param, Put, Req } from '@nestjs/common';
import { ArqueoEntrada, CajaJornada, Uuid } from '@malibu/contratos';
import { Permiso } from '../../comun/permisos.js';
import type { PeticionConSesion } from '../../comun/permisos.guard.js';
import { Respuesta } from '../../comun/respuesta.decorator.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { ValidacionZod } from '../../comun/validacion.pipe.js';
import { CajaService } from './caja.service.js';

@Controller('jornadas/:id/caja')
export class CajaController {
  constructor(private readonly caja: CajaService) {}

  @Get()
  @Permiso('M14', 'L')
  @Respuesta(CajaJornada)
  obtener(@Param('id', new ValidacionZod(Uuid)) id: string) {
    return this.caja.obtener(id);
  }

  @Put('arqueo')
  @Permiso('M14', 'A')
  @Respuesta(CajaJornada)
  arqueo(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(ArqueoEntrada)) a: ArqueoEntrada,
    @Req() req: PeticionConSesion,
  ) {
    return this.caja.arqueo(req.usuario as UsuarioSesion, id, a);
  }
}
