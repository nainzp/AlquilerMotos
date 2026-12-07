// T046 · Guard global de autenticación: exige `Authorization: Bearer <token>` salvo en endpoints
// @Publico(), verifica la firma y que la sesión siga vigente (RF-061: restablecer la contraseña
// revoca los tokens anteriores) y deja el usuario en `req.usuario`.
import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ErrorNegocio } from '../../comun/errores.js';
import { METADATO_PUBLICO } from '../../comun/permisos.js';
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
    if (!(await this.tokens.sesionVigente(usuario.sesionId))) {
      throw new ErrorNegocio(401, 'NO_AUTENTICADO', 'La sesión no es válida o venció');
    }
    req.usuario = usuario;
    return true;
  }
}
