// T045 · Aplica la matriz de permisos por endpoint. Un 403 responde `SIN_PERMISO` y queda en
// auditoria.evento_seguridad como `acceso_denegado` (R-09, CP-16).
import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { BD, type BaseDatos } from '../bd/conexion.js';
import { ErrorNegocio } from './errores.js';
import {
  type Accion,
  type Alcance,
  METADATO_PERMISO,
  METADATO_PUBLICO,
  METADATO_SOLO_SESION,
  type Modulo,
  alcanceDe,
} from './permisos.js';
import type { UsuarioSesion } from './sesion.js';

export type PeticionConSesion = Request & { usuario?: UsuarioSesion; alcance?: Alcance };

export async function registrarEventoSeguridad(
  bd: BaseDatos,
  evento: {
    tipo: string;
    usuarioId?: string | null;
    usuarioIntentado?: string | null;
    ip?: string | null;
    userAgent?: string | null;
    detalle?: Record<string, unknown>;
  },
): Promise<void> {
  await bd
    .insertInto('auditoria.evento_seguridad')
    .values({
      tipo: evento.tipo,
      usuario_id: evento.usuarioId ?? null,
      usuario_intentado: evento.usuarioIntentado?.slice(0, 60) ?? null,
      ip: evento.ip ?? null,
      user_agent: evento.userAgent ?? null,
      detalle: evento.detalle ? JSON.stringify(evento.detalle) : null,
    })
    .execute();
}

@Injectable()
export class PermisosGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(BD) private readonly bd: BaseDatos,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    if (contexto.getType() !== 'http') return true;
    const objetivos = [contexto.getHandler(), contexto.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(METADATO_PUBLICO, objetivos)) return true;
    const req = contexto.switchToHttp().getRequest<PeticionConSesion>();
    if (this.reflector.getAllAndOverride<boolean>(METADATO_SOLO_SESION, objetivos)) return true;

    const permiso = this.reflector.getAllAndOverride<
      { modulo: Modulo; accion: Accion } | undefined
    >(METADATO_PERMISO, objetivos);
    const usuario = req.usuario!;
    // Un endpoint sin permiso declarado se niega: la matriz debe cubrir todo endpoint (CP-16).
    const alcance = permiso ? alcanceDe(usuario.rol, permiso.modulo, permiso.accion) : null;
    if (alcance) {
      req.alcance = alcance;
      return true;
    }
    await registrarEventoSeguridad(this.bd, {
      tipo: 'acceso_denegado',
      usuarioId: usuario.id,
      ip: req.ip ?? null,
      userAgent: req.header('user-agent') ?? null,
      detalle: { metodo: req.method, ruta: req.originalUrl, ...permiso },
    });
    throw new ErrorNegocio(403, 'SIN_PERMISO', 'No tiene permiso para esta acción');
  }
}
