// T047 · Límites de peticiones (R-18): 10/min por IP en el inicio de sesión y 300/min por usuario en
// el resto de la API. Además un límite previo por IP frena inundaciones de 401 antes de verificar JWT.
import {
  type CanActivate,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import type { ThrottlerModuleOptions } from '@nestjs/throttler';
import { CONFIG, type Configuracion } from '../config.js';
import type { PeticionConSesion } from './permisos.guard.js';

export const METADATO_LIMITE_INGRESO = 'limiteIngreso';
/** Marca endpoints sensibles (ingreso, PIN, cambio de clave, firmas, anulaciones): límite por IP. */
export const LimiteIngreso = () => SetMetadata(METADATO_LIMITE_INGRESO, true);

const MINUTO = 60_000;

function esIngreso(contexto: ExecutionContext): boolean {
  return Reflect.getMetadata(METADATO_LIMITE_INGRESO, contexto.getHandler()) === true;
}

/**
 * Guardia previo a AutenticacionGuard: frena inundaciones no autenticadas por IP (401 masivos)
 * con una ventana deslizante ligera en memoria antes de ejecutar verificación JWT o BD.
 */
@Injectable()
export class LimiteIpPrevioGuard implements CanActivate {
  private readonly ventanas = new Map<string, { conteo: number; vence: number }>();

  constructor(@Inject(CONFIG) private readonly config: Configuracion) {}

  canActivate(contexto: ExecutionContext): boolean {
    if (contexto.getType() !== 'http') return true;
    const req = contexto.switchToHttp().getRequest<PeticionConSesion>();
    // Solo frena peticiones sin cabecera Bearer o endpoints de ingreso; el tráfico autenticado pasa a ThrottlerGuard.
    if (req.header('authorization')?.startsWith('Bearer ') && !esIngreso(contexto)) return true;
    const ip = req.ip ?? 'sin-ip';
    const ahora = Date.now();
    // Limpieza acotada para evitar crecimiento de memoria ante IPs efímeras.
    if (this.ventanas.size > 5_000) {
      for (const [k, v] of this.ventanas) if (v.vence <= ahora) this.ventanas.delete(k);
    }
    const limite = esIngreso(contexto)
      ? Math.max(this.config.LIMITE_INGRESO_MIN * 2, 20)
      : Math.max(this.config.LIMITE_API_MIN * 2, 600);
    const actual = this.ventanas.get(ip);
    if (!actual || actual.vence <= ahora) {
      this.ventanas.set(ip, { conteo: 1, vence: ahora + MINUTO });
      return true;
    }
    actual.conteo += 1;
    if (actual.conteo > limite) {
      throw new HttpException(
        'Demasiadas solicitudes; intente de nuevo en un momento',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }
}

export function opcionesLimites(config: Configuracion): ThrottlerModuleOptions {
  return {
    errorMessage: 'Demasiadas solicitudes; intente de nuevo en un momento',
    throttlers: [
      {
        name: 'ingreso',
        ttl: MINUTO,
        limit: config.LIMITE_INGRESO_MIN,
        skipIf: (c) => c.getType() !== 'http' || !esIngreso(c),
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
