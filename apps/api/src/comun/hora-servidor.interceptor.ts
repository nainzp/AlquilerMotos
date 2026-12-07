// T044 · Toda respuesta lleva la hora del servidor en `X-Servidor-En` (R-15): el cliente mide su
// desfase de reloj con ella.
import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import type { Response } from 'express';
import type { Observable } from 'rxjs';

export const CABECERA_HORA = 'X-Servidor-En';

@Injectable()
export class HoraServidorInterceptor implements NestInterceptor {
  intercept(contexto: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (contexto.getType() === 'http') {
      contexto
        .switchToHttp()
        .getResponse<Response>()
        .setHeader(CABECERA_HORA, new Date().toISOString());
    }
    return next.handle();
  }
}
