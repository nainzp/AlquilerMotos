// T047 · Salud para el monitoreo externo (RNF-19): estado de la API y de la base, sin datos sensibles.
import { Controller, Get, Inject } from '@nestjs/common';
import { sql } from 'kysely';
import { SaludRespuesta } from '@malibu/contratos';
import { BD, type BaseDatos } from '../../bd/conexion.js';
import { ErrorNegocio } from '../../comun/errores.js';
import { Publico } from '../../comun/permisos.js';
import { Respuesta } from '../../comun/respuesta.decorator.js';

@Controller('salud')
export class SaludController {
  constructor(@Inject(BD) private readonly bd: BaseDatos) {}

  @Get()
  @Publico()
  @Respuesta(SaludRespuesta)
  async salud(): Promise<SaludRespuesta> {
    try {
      await sql`SELECT 1`.execute(this.bd);
    } catch {
      throw new ErrorNegocio(503, 'BASE_NO_DISPONIBLE', 'La base de datos no responde');
    }
    return { estado: 'ok', base: 'ok' };
  }
}
