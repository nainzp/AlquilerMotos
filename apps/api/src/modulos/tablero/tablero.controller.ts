// T158 · `GET /tablero` (contracts/api-rest.md §9, RF-046): M17 de la matriz, solo para la oficina y el
// jefe de playa; los demás roles con M17 «(p)» no tienen tablero.
import { Controller, Get, Req } from '@nestjs/common';
import { Tablero } from '@malibu/contratos';
import { Permiso } from '../../comun/permisos.js';
import type { PeticionConSesion } from '../../comun/permisos.guard.js';
import { VEN_TODO, exigirAlcanceDe } from '../../comun/registros.js';
import { Respuesta } from '../../comun/respuesta.decorator.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { TableroService } from './tablero.service.js';

@Controller('tablero')
export class TableroController {
  constructor(private readonly tablero: TableroService) {}

  @Get()
  @Permiso('M17', 'L')
  @Respuesta(Tablero)
  obtener(@Req() req: PeticionConSesion) {
    exigirAlcanceDe(req.usuario as UsuarioSesion, VEN_TODO, 'El tablero es de la oficina');
    return this.tablero.obtener();
  }
}
