// T046 · Guard global de autenticación: exige `Authorization: Bearer <token>` salvo en endpoints
// @Publico(), verifica la firma, que la sesión y usuario sigan vigentes y exige cambio de contraseña
// si `debe_cambiar_clave = true` salvo en endpoints @PermitirConClaveTemporal().
import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ErrorNegocio } from '../../comun/errores.js';
import { METADATO_CLAVE_TEMPORAL, METADATO_PUBLICO } from '../../comun/permisos.js';
import type { PeticionConSesion } from '../../comun/permisos.guard.js';
import { TokensService } from './tokens.service.js';

@Injectable()
export class AutenticacionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokensService,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    if (contexto.getType() !== 'http') return true;
    const publico = this.reflector.getAllAndOverride<boolean>(METADATO_PUBLICO, [
      contexto.getHandler(),
      contexto.getClass(),
    ]);
    if (publico) return true;

    const req = contexto.switchToHttp().getRequest<PeticionConSesion>();
    const [tipo, token] = (req.header('authorization') ?? '').split(' ');
    if (tipo !== 'Bearer' || !token) {
      throw new ErrorNegocio(401, 'NO_AUTENTICADO', 'Inicie sesión para continuar');
    }
    const { usuario } = await this.tokens.verificarAcceso(token);
    const estado = await this.tokens.estadoSesion(usuario.sesionId);
    if (!estado.vigente || !estado.activo) {
      throw new ErrorNegocio(401, 'NO_AUTENTICADO', 'La sesión no es válida o venció');
    }
    if (estado.debeCambiarClave) {
      const permitido = this.reflector.getAllAndOverride<boolean>(METADATO_CLAVE_TEMPORAL, [
        contexto.getHandler(),
        contexto.getClass(),
      ]);
      if (!permitido) {
        throw new ErrorNegocio(
          403,
          'CAMBIO_CLAVE_REQUERIDO',
          'Debe cambiar su contraseña temporal antes de continuar',
        );
      }
    }
    req.usuario = usuario;
    return true;
  }
}
