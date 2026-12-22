// T042 · Unidad de trabajo: una transacción por petición de escritura, con el contexto de auditoría
// fijado como primera sentencia (R-10) y los eventos de tiempo real emitidos solo después del COMMIT
// (R-12).
import { AsyncLocalStorage } from 'node:async_hooks';
import {
  type CallHandler,
  type ExecutionContext,
  Inject,
  Injectable,
  Logger,
  type NestInterceptor,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { type Kysely, type Transaction, sql } from 'kysely';
import { from, lastValueFrom, type Observable } from 'rxjs';
import { BD, type BaseDatos } from './conexion.js';
import type { DB } from './tipos.js';
import type { UsuarioSesion } from '../comun/sesion.js';

export interface ContextoAuditoria {
  usuarioId?: string | null;
  dispositivoId?: string | null;
  ip?: string | null;
  motivo?: string | null;
}

interface Contexto {
  trx: Transaction<DB>;
  alConfirmar: (() => void)[];
}

const almacen = new AsyncLocalStorage<Contexto>();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const REINTENTABLES = new Set(['40001', '40P01']);

/** Reintenta una operación SERIALIZABLE ante fallos de serialización (40001) o deadlock (40P01). */
export async function conReintentoSerializable<T>(fn: () => Promise<T>, intentos = 3): Promise<T> {
  for (let intento = 1; ; intento++) {
    try {
      return await fn();
    } catch (error) {
      const codigo = (error as { code?: string }).code;
      if (!codigo || !REINTENTABLES.has(codigo) || intento >= intentos) throw error;
      const esperaMs = 25 * 2 ** (intento - 1) + Math.floor(Math.random() * 25);
      await new Promise((r) => setTimeout(r, esperaMs));
    }
  }
}

@Injectable()
export class UnidadDeTrabajo {
  private readonly log = new Logger(UnidadDeTrabajo.name);

  constructor(@Inject(BD) private readonly base: BaseDatos) {}

  /** La transacción de la petición en curso o, fuera de ella, la base (lecturas). */
  get bd(): Kysely<DB> {
    return almacen.getStore()?.trx ?? this.base;
  }

  /** Indica si el código se ejecuta dentro de una transacción abierta por la unidad de trabajo. */
  enTransaccion(): boolean {
    return almacen.getStore() !== undefined;
  }

  /** Ejecuta `fn` después del COMMIT de la transacción en curso (o ya, si no hay transacción). */
  alConfirmar(fn: () => void): void {
    const contexto = almacen.getStore();
    if (contexto) contexto.alConfirmar.push(fn);
    else {
      try {
        fn();
      } catch (error) {
        this.log.error({ err: error }, 'Error en callback alConfirmar');
      }
    }
  }

  /** Abre una transacción, fija el contexto de auditoría y ejecuta `fn` dentro de ella. */
  async ejecutar<T>(
    auditoria: ContextoAuditoria,
    fn: () => Promise<T>,
    opciones: { serializable?: boolean } = {},
  ): Promise<T> {
    const alConfirmar: (() => void)[] = [];
    let transaccion = this.base.transaction();
    if (opciones.serializable) transaccion = transaccion.setIsolationLevel('serializable');
    const resultado = await transaccion.execute(async (trx) => {
      await sql`SELECT set_config('app.usuario_id', ${auditoria.usuarioId ?? ''}, true),
                       set_config('app.dispositivo_id', ${auditoria.dispositivoId ?? ''}, true),
                       set_config('app.ip', ${auditoria.ip ?? ''}, true),
                       set_config('app.motivo', ${auditoria.motivo ?? ''}, true)`.execute(trx);
      return almacen.run({ trx, alConfirmar }, fn);
    });
    for (const emitir of alConfirmar) {
      try {
        emitir();
      } catch (error) {
        this.log.error({ err: error }, 'Error en callback alConfirmar tras COMMIT');
      }
    }
    return resultado;
  }
}

/** Marca un endpoint de escritura que maneja sus propias transacciones (por ejemplo, el ingreso). */
export const SIN_UNIDAD_DE_TRABAJO = 'sinUnidadDeTrabajo';
export const SinUnidadDeTrabajo = () => SetMetadata(SIN_UNIDAD_DE_TRABAJO, true);

/** Contexto de auditoría a partir de la petición: usuario, dispositivo, IP y motivo. */
export function contextoDePeticion(req: Request & { usuario?: UsuarioSesion }): ContextoAuditoria {
  const dispositivo = req.header('x-dispositivo-id');
  const motivo = (req.body as { motivo?: unknown } | undefined)?.motivo;
  return {
    usuarioId: req.usuario?.id ?? null,
    dispositivoId: dispositivo && UUID.test(dispositivo) ? dispositivo : null,
    ip: req.ip ?? null,
    motivo: typeof motivo === 'string' ? motivo.slice(0, 1000) : null,
  };
}

const LECTURAS = new Set(['GET', 'HEAD', 'OPTIONS']);

@Injectable()
export class UnidadDeTrabajoInterceptor implements NestInterceptor {
  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly reflector: Reflector,
  ) {}

  intercept(contexto: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (contexto.getType() !== 'http') return next.handle();
    const req = contexto.switchToHttp().getRequest<Request & { usuario?: UsuarioSesion }>();
    const omitir = this.reflector.getAllAndOverride<boolean>(SIN_UNIDAD_DE_TRABAJO, [
      contexto.getHandler(),
      contexto.getClass(),
    ]);
    if (LECTURAS.has(req.method) || omitir) return next.handle();
    return from(
      this.unidad.ejecutar(contextoDePeticion(req), () =>
        lastValueFrom(next.handle(), { defaultValue: undefined }),
      ),
    );
  }
}
