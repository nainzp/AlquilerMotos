// T148 · POST /sync (contracts/sincronizacion.md §3, RF-062): lote de operaciones hechas sin conexión.
import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import { LoteSync, RespuestaSync } from '@malibu/contratos';
import { SinUnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { SoloSesion } from '../../comun/permisos.js';
import type { PeticionConSesion } from '../../comun/permisos.guard.js';
import { exigirRol } from '../../comun/registros.js';
import { Respuesta } from '../../comun/respuesta.decorator.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { ValidacionZod } from '../../comun/validacion.pipe.js';
import { CABECERA_SECRETO_DISPOSITIVO } from '../auth/dispositivos.js';
import { ROLES_PLAYA } from '../auth/pin.service.js';
import { SyncService } from './sync.service.js';

@Controller('sync')
export class SyncController {
  constructor(private readonly sync: SyncService) {}

  // Sin unidad de trabajo: cada operación abre su propia transacción con el contexto de quien la hizo.
  // El permiso de cada operación se revisa con el rol de su usuario (matriz 3.3), no aquí.
  @Post()
  @HttpCode(200)
  @SoloSesion()
  @SinUnidadDeTrabajo()
  @Respuesta(RespuestaSync)
  async sincronizar(
    @Body(new ValidacionZod(LoteSync)) lote: LoteSync,
    @Req() req: PeticionConSesion,
  ): Promise<RespuestaSync> {
    const usuario = req.usuario as UsuarioSesion;
    exigirRol(usuario, ROLES_PLAYA);
    const resultados = await this.sync.procesar(usuario, lote, {
      ip: req.ip ?? null,
      userAgent: req.header('user-agent') ?? null,
      dispositivoSecreto: req.header(CABECERA_SECRETO_DISPOSITIVO) ?? null,
    });
    return { servidor_en: new Date().toISOString(), resultados };
  }
}
