// T048 · Endpoints de archivos (contracts/api-rest.md §10). El permiso depende del tipo de archivo, así
// que lo revisa el servicio contra la matriz 3.3.
import { Body, Controller, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import {
  ArchivoConfirmado,
  SolicitudArchivoEntrada,
  SolicitudArchivoRespuesta,
  UrlArchivoRespuesta,
  Uuid,
} from '@malibu/contratos';
import { SinUnidadDeTrabajo, contextoDePeticion } from '../../bd/unidad-trabajo.js';
import { SoloSesion } from '../../comun/permisos.js';
import type { PeticionConSesion } from '../../comun/permisos.guard.js';
import { Respuesta } from '../../comun/respuesta.decorator.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { ValidacionZod } from '../../comun/validacion.pipe.js';
import { ArchivosService } from './archivos.service.js';

@Controller('archivos')
@SoloSesion()
export class ArchivosController {
  constructor(private readonly archivos: ArchivosService) {}

  @Post('solicitud')
  @Respuesta(SolicitudArchivoRespuesta)
  solicitar(
    @Body(new ValidacionZod(SolicitudArchivoEntrada)) cuerpo: SolicitudArchivoEntrada,
    @Req() req: PeticionConSesion,
  ): Promise<SolicitudArchivoRespuesta> {
    return this.archivos.solicitar(req.usuario as UsuarioSesion, cuerpo);
  }

  @Post(':id/confirmar')
  @HttpCode(200)
  @SinUnidadDeTrabajo()
  @Respuesta(ArchivoConfirmado)
  confirmar(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Req() req: PeticionConSesion,
  ): Promise<ArchivoConfirmado> {
    return this.archivos.confirmar(req.usuario as UsuarioSesion, id, contextoDePeticion(req));
  }

  @Get(':id/url')
  @Respuesta(UrlArchivoRespuesta)
  url(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Req() req: PeticionConSesion,
  ): Promise<UrlArchivoRespuesta> {
    return this.archivos.urlLectura(req.usuario as UsuarioSesion, id);
  }
}
