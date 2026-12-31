// RF-014 y RN-18 · Quién puede anular o devolver dinero: quien tiene N en el módulo lo hace por sí mismo; quien
// registra (C) necesita que un administrador digite su usuario y contraseña en el mismo equipo.
import { Injectable } from '@nestjs/common';
import type { AutorizacionAdministrador } from '@malibu/contratos';
import { exigirPermiso } from '../../comun/alcance.js';
import { ErrorAcceso } from '../../comun/errores.js';
import { type Alcance, alcanceDe, type Modulo } from '../../comun/permisos.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { AuthService, type Origen } from './auth.service.js';

@Injectable()
export class AutorizacionService {
  constructor(private readonly auth: AuthService) {}

  /** Verifica la contraseña (Argon2id): se llama fuera de la transacción. Devuelve quién autorizó. */
  async autorizar(
    usuario: UsuarioSesion,
    modulo: Modulo,
    autorizacion: AutorizacionAdministrador | undefined,
    origen: Origen,
  ): Promise<{ autorizadoPor: string | null; alcance: Alcance | null }> {
    const propio = alcanceDe(usuario.rol, modulo, 'N');
    if (propio) return { autorizadoPor: null, alcance: propio };
    const alcance = exigirPermiso(usuario, modulo, 'C');
    if (!autorizacion) {
      throw new ErrorAcceso(
        'AUTORIZACION_REQUERIDA',
        'Se requiere la autorización de un administrador',
      );
    }
    const autorizadoPor = await this.auth.autorizarAdministrador(autorizacion, {
      ...origen,
      solicitadoPor: usuario.id,
    });
    return { autorizadoPor, alcance };
  }
}
