// O-20 · Endpoints de la empresa: leer los datos y el logo es público (la pantalla de ingreso los muestra
// antes de iniciar sesión); cambiarlos es del administrador (M01 A, matriz 3.3: configuración).
import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpStatus,
  Put,
  Query,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  ConsultaQuitarLogo,
  EmpresaEntrada,
  EmpresaRespuesta,
  ImagenLogo,
  LogoEntrada,
} from '@malibu/contratos';
import { ErrorNegocio } from '../../comun/errores.js';
import { Permiso, Publico } from '../../comun/permisos.js';
import type { PeticionConSesion } from '../../comun/permisos.guard.js';
import { Respuesta } from '../../comun/respuesta.decorator.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { ValidacionZod } from '../../comun/validacion.pipe.js';
import { EmpresaService } from './empresa.service.js';

const yo = (req: PeticionConSesion) => req.usuario as UsuarioSesion;

@Controller('empresa')
export class EmpresaController {
  constructor(private readonly empresa: EmpresaService) {}

  @Get()
  @Publico()
  @Header('Cache-Control', 'no-cache')
  @Respuesta(EmpresaRespuesta)
  obtener(): Promise<EmpresaRespuesta> {
    return this.empresa.obtener();
  }

  @Put()
  @Permiso('M01', 'A')
  @Respuesta(EmpresaRespuesta)
  guardar(
    @Body(new ValidacionZod(EmpresaEntrada)) e: EmpresaEntrada,
    @Req() req: PeticionConSesion,
  ): Promise<EmpresaRespuesta> {
    return this.empresa.guardar(yo(req), e);
  }

  /**
   * La imagen del logo. Con `?v=` igual a la versión vigente se guarda en caché un año (la URL cambia
   * con cada logo nuevo); sin ella, el navegador revalida con la ETag.
   */
  @Get('logo')
  @Publico()
  @Respuesta(ImagenLogo)
  async logo(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile | undefined> {
    const imagen = await this.empresa.logo();
    if (!imagen) throw new ErrorNegocio(404, 'NO_ENCONTRADO', 'La empresa no tiene logo');
    const etiqueta = `"logo-${imagen.version}"`;
    const pedida = typeof req.query.v === 'string' ? Number(req.query.v) : null;
    res.setHeader(
      'Cache-Control',
      pedida === imagen.version ? 'public, max-age=31536000, immutable' : 'no-cache',
    );
    res.setHeader('ETag', etiqueta);
    if (req.headers['if-none-match'] === etiqueta) {
      res.status(HttpStatus.NOT_MODIFIED);
      return undefined;
    }
    return new StreamableFile(imagen.datos, {
      type: imagen.mime,
      disposition: 'inline; filename="logo"',
      length: imagen.datos.byteLength,
    });
  }

  @Put('logo')
  @Permiso('M01', 'A')
  @Respuesta(EmpresaRespuesta)
  cambiarLogo(
    @Body(new ValidacionZod(LogoEntrada)) e: LogoEntrada,
    @Req() req: PeticionConSesion,
  ): Promise<EmpresaRespuesta> {
    return this.empresa.cambiarLogo(yo(req), e);
  }

  @Delete('logo')
  @Permiso('M01', 'A')
  @Respuesta(EmpresaRespuesta)
  quitarLogo(
    @Query(new ValidacionZod(ConsultaQuitarLogo)) c: ConsultaQuitarLogo,
    @Req() req: PeticionConSesion,
  ): Promise<EmpresaRespuesta> {
    return this.empresa.quitarLogo(yo(req), c.version);
  }
}
