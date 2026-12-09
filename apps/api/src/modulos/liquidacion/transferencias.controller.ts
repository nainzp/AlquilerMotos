// T125 · Transferencias y retenciones de las líneas por beneficiario (contracts/api-rest.md §7,
// RF-037): M16 «A» en la matriz; el servicio las limita a la secretaria y el administrador.
import { Body, Controller, HttpCode, Param, Post, Req } from '@nestjs/common';
import { LineaBeneficiario, RetencionEntrada, TransferenciaEntrada, Uuid } from '@malibu/contratos';
import { Permiso } from '../../comun/permisos.js';
import type { PeticionConSesion } from '../../comun/permisos.guard.js';
import { Respuesta } from '../../comun/respuesta.decorator.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { ValidacionZod } from '../../comun/validacion.pipe.js';
import { TransferenciasService } from './transferencias.service.js';

const yo = (req: PeticionConSesion) => req.usuario as UsuarioSesion;

@Controller('beneficiarios')
export class TransferenciasController {
  constructor(private readonly transferencias: TransferenciasService) {}

  @Post(':id/transferencia')
  @HttpCode(200)
  @Permiso('M16', 'A')
  @Respuesta(LineaBeneficiario)
  transferir(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(TransferenciaEntrada)) t: TransferenciaEntrada,
    @Req() req: PeticionConSesion,
  ) {
    return this.transferencias.transferir(yo(req), id, t);
  }

  @Post(':id/retener')
  @HttpCode(200)
  @Permiso('M16', 'A')
  @Respuesta(LineaBeneficiario)
  retener(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(RetencionEntrada)) r: RetencionEntrada,
    @Req() req: PeticionConSesion,
  ) {
    return this.transferencias.retener(yo(req), id, r);
  }
}
