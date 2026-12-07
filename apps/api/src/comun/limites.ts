// T047 · Límites de peticiones (R-18): 10/min por IP en el inicio de sesión y 300/min por usuario en
// el resto de la API. Los límites salen de la configuración.
import { type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { ThrottlerModuleOptions } from '@nestjs/throttler';
import type { Configuracion } from '../config.js';
import type { PeticionConSesion } from './permisos.guard.js';

export const METADATO_LIMITE_INGRESO = 'limiteIngreso';
/** Marca el endpoint de inicio de sesión: aplica el límite por IP en lugar del general. */
export const LimiteIngreso = () => SetMetadata(METADATO_LIMITE_INGRESO, true);

const MINUTO = 60_000;

function esIngreso(contexto: ExecutionContext): boolean {
  return Reflect.getMetadata(METADATO_LIMITE_INGRESO, contexto.getHandler()) === true;
}

export function opcionesLimites(config: Configuracion): ThrottlerModuleOptions {
  return {
    errorMessage: 'Demasiadas solicitudes; intente de nuevo en un momento',
    throttlers: [
      {
        name: 'ingreso',
        ttl: MINUTO,
        limit: config.LIMITE_INGRESO_MIN,
        skipIf: (c) => !esIngreso(c),
        getTracker: (req) => (req as PeticionConSesion).ip ?? 'sin-ip',
      },
      {
        name: 'api',
        ttl: MINUTO,
        limit: config.LIMITE_API_MIN,
        skipIf: (c) => c.getType() !== 'http' || esIngreso(c),
        getTracker: (req) => {
          const peticion = req as PeticionConSesion;
          return peticion.usuario ? `u:${peticion.usuario.id}` : `ip:${peticion.ip ?? 'sin-ip'}`;
        },
      },
    ],
  };
}
