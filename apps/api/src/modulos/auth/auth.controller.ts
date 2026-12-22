// T046 · Endpoints de autenticación y sesión (contracts/api-rest.md §2).
import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  CambiarClaveEntrada,
  IngresarEntrada,
  IngresoRespuesta,
  RenovarRespuesta,
  SinContenido,
  YoRespuesta,
} from '@malibu/contratos';
import { SinUnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { ErrorNegocio } from '../../comun/errores.js';
import { LimiteIngreso } from '../../comun/limites.js';
import { PermitirConClaveTemporal, Publico, SoloSesion } from '../../comun/permisos.js';
import type { PeticionConSesion } from '../../comun/permisos.guard.js';
import { Respuesta } from '../../comun/respuesta.decorator.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { ValidacionZod } from '../../comun/validacion.pipe.js';
import { AuthService, type Origen } from './auth.service.js';
import { CABECERA_SECRETO_DISPOSITIVO } from './dispositivos.js';

export const COOKIE_RENOVACION = 'malibu_renovacion';
/** La *cookie* solo viaja a los endpoints de autenticación. */
const RUTA_COOKIE = '/api/v1/auth';

export function origen(req: Request, dispositivoId?: string | null): Origen {
  return {
    ip: req.ip ?? null,
    userAgent: req.header('user-agent') ?? null,
    dispositivoId: dispositivoId ?? null,
    dispositivoSecreto: req.header(CABECERA_SECRETO_DISPOSITIVO) ?? null,
  };
}

export function fijarCookie(res: Response, token: string, expiraEn: Date): void {
  res.cookie(COOKIE_RENOVACION, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'strict',
    path: RUTA_COOKIE,
    expires: expiraEn,
  });
}

function borrarCookie(res: Response): void {
  res.clearCookie(COOKIE_RENOVACION, {
    httpOnly: true,
    secure: true,
    sameSite: 'strict',
    path: RUTA_COOKIE,
  });
}

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  // Sin unidad de trabajo: los fallos y bloqueos deben quedar registrados aunque la respuesta sea un error.
  @Post('ingresar')
  @HttpCode(200)
  @Publico()
  @LimiteIngreso()
  @SinUnidadDeTrabajo()
  @Respuesta(IngresoRespuesta)
  async ingresar(
    @Body(new ValidacionZod(IngresarEntrada)) cuerpo: IngresarEntrada,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<IngresoRespuesta> {
    const r = await this.auth.ingresar(
      cuerpo.usuario,
      cuerpo.contrasena,
      origen(req, cuerpo.dispositivo_id ?? req.header('x-dispositivo-id')),
    );
    fijarCookie(res, r.renovacion.token, r.renovacion.expiraEn);
    return {
      token_acceso: r.tokenAcceso,
      expira_en: r.expiraEn.toISOString(),
      usuario: r.usuario,
      ...(r.dispositivoSecreto ? { dispositivo_secreto: r.dispositivoSecreto } : {}),
    };
  }

  // Sin unidad de trabajo: la revocación por reutilización debe persistir aunque se responda 401.
  @Post('renovar')
  @HttpCode(200)
  @Publico()
  @SinUnidadDeTrabajo()
  @Respuesta(RenovarRespuesta)
  async renovar(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<RenovarRespuesta> {
    const token = (req.cookies as Record<string, string | undefined> | undefined)?.[
      COOKIE_RENOVACION
    ];
    if (!token) throw new ErrorNegocio(401, 'NO_AUTENTICADO', 'La sesión no es válida o venció');
    try {
      const r = await this.auth.renovar(token, origen(req));
      fijarCookie(res, r.renovacion.token, r.renovacion.expiraEn);
      return { token_acceso: r.tokenAcceso, expira_en: r.expiraEn.toISOString() };
    } catch (error) {
      borrarCookie(res);
      throw error;
    }
  }

  @Post('salir')
  @HttpCode(204)
  @SoloSesion()
  @PermitirConClaveTemporal()
  @Respuesta(SinContenido)
  async salir(
    @Req() req: PeticionConSesion,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.salir(req.usuario as UsuarioSesion);
    borrarCookie(res);
  }

  @Post('cambiar-clave')
  @HttpCode(204)
  @SoloSesion()
  @PermitirConClaveTemporal()
  @LimiteIngreso()
  @Respuesta(SinContenido)
  async cambiarClave(
    @Body(new ValidacionZod(CambiarClaveEntrada)) cuerpo: CambiarClaveEntrada,
    @Req() req: PeticionConSesion,
  ): Promise<void> {
    await this.auth.cambiarClave(
      req.usuario as UsuarioSesion,
      cuerpo.actual,
      cuerpo.nueva,
      origen(req),
    );
  }

  @Get('yo')
  @SoloSesion()
  @PermitirConClaveTemporal()
  @Respuesta(YoRespuesta)
  yo(@Req() req: PeticionConSesion): Promise<YoRespuesta> {
    return this.auth.yo(req.usuario as UsuarioSesion);
  }
}
