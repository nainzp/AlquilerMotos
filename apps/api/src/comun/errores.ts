// T043 · Formato único de errores `{ codigo, mensaje, detalles }` (SRS 9.7). Traduce los errores de
// PostgreSQL (triggers P000x, restricciones) a códigos estables y nunca devuelve trazas.
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { ZodError } from 'zod';
import { CABECERA_HORA } from './hora-servidor.interceptor.js';

export interface DetalleError {
  campo: string;
  mensaje: string;
}

/** Error de negocio con código estable; lo lanzan los servicios. */
export class ErrorNegocio extends Error {
  constructor(
    readonly estado: number,
    readonly codigo: string,
    mensaje: string,
    readonly detalles?: DetalleError[],
  ) {
    super(mensaje);
    this.name = 'ErrorNegocio';
  }
}

interface ErrorPg {
  code: string;
  constraint?: string;
}

const POR_CODIGO_PG: Record<string, [number, string, string]> = {
  P0001: [409, 'JORNADA_CERRADA', 'La jornada está cerrada'],
  P0002: [409, 'BORRADO_NO_PERMITIDO', 'Los registros no se borran: se anulan con motivo'],
  P0003: [409, 'LIQUIDACION_INMUTABLE', 'La liquidación definitiva no se modifica'],
  P0004: [422, 'GASTO_REQUIERE_MOTO', 'Este tipo de gasto exige indicar la moto'],
  P0005: [422, 'CAPACIDAD_TANQUE', 'Los galones superan la capacidad del tanque'],
  '23P01': [422, 'VIGENCIA_SOLAPADA', 'La vigencia se cruza con otra existente'],
  '23503': [422, 'REFERENCIA_INEXISTENTE', 'Un registro relacionado no existe'],
  '23514': [422, 'DATOS_INVALIDOS', 'Los datos no cumplen las reglas del registro'],
  '40001': [409, 'CONFLICTO_CONCURRENCIA', 'Otro cambio simultáneo impidió completar la operación'],
};

/** Índices y restricciones únicas con un código propio (23505). */
const POR_RESTRICCION_UNICA: Record<string, [string, string]> = {
  ux_pago_referencia: ['REFERENCIA_DUPLICADA', 'Ya existe un pago con esa referencia en ese medio'],
  ux_servicio_moto_en_agua: ['MOTO_NO_DISPONIBLE', 'La moto ya tiene un servicio en el agua'],
  uq_dueno_documento: ['DOCUMENTO_DUPLICADO', 'Ya existe un dueño con ese documento'],
  uq_empleado_documento: ['DOCUMENTO_DUPLICADO', 'Ya existe un empleado con ese documento'],
  jornada_fecha_key: ['JORNADA_EXISTENTE', 'Ya existe una jornada para esa fecha'],
};

const POR_ESTADO_HTTP: Record<number, string> = {
  400: 'SOLICITUD_INVALIDA',
  401: 'NO_AUTENTICADO',
  403: 'SIN_PERMISO',
  404: 'NO_ENCONTRADO',
  405: 'METODO_NO_PERMITIDO',
  409: 'CONFLICTO',
  413: 'CARGA_DEMASIADO_GRANDE',
  422: 'REGLA_DE_NEGOCIO',
  429: 'DEMASIADAS_SOLICITUDES',
};

function esErrorPg(error: unknown): error is ErrorPg {
  const codigo = (error as { code?: unknown } | null)?.code;
  return typeof codigo === 'string' && /^[0-9A-Z]{5}$/.test(codigo);
}

export interface CuerpoError {
  codigo: string;
  mensaje: string;
  detalles?: DetalleError[];
}

/** Traduce cualquier error a estado HTTP y cuerpo estable. */
export function traducirError(error: unknown): { estado: number; cuerpo: CuerpoError } {
  if (error instanceof ErrorNegocio) {
    return {
      estado: error.estado,
      cuerpo: { codigo: error.codigo, mensaje: error.message, detalles: error.detalles },
    };
  }
  if (error instanceof ZodError) {
    return {
      estado: HttpStatus.BAD_REQUEST,
      cuerpo: {
        codigo: 'DATOS_INVALIDOS',
        mensaje: 'Los datos enviados no son válidos',
        detalles: error.issues.map((i) => ({ campo: i.path.join('.'), mensaje: i.message })),
      },
    };
  }
  if (error instanceof HttpException) {
    const estado = error.getStatus();
    return {
      estado,
      cuerpo: { codigo: POR_ESTADO_HTTP[estado] ?? 'ERROR_HTTP', mensaje: error.message },
    };
  }
  if (esErrorPg(error)) {
    if (error.code === '23505') {
      const [codigo, mensaje] = POR_RESTRICCION_UNICA[error.constraint ?? ''] ?? [
        'REGISTRO_DUPLICADO',
        'Ya existe un registro con esos datos',
      ];
      return { estado: HttpStatus.CONFLICT, cuerpo: { codigo, mensaje } };
    }
    const conocido = POR_CODIGO_PG[error.code];
    if (conocido) {
      const [estado, codigo, mensaje] = conocido;
      return { estado, cuerpo: { codigo, mensaje } };
    }
  }
  return {
    estado: HttpStatus.INTERNAL_SERVER_ERROR,
    cuerpo: { codigo: 'ERROR_INTERNO', mensaje: 'Ocurrió un error inesperado' },
  };
}

@Catch()
export class FiltroErrores implements ExceptionFilter {
  private readonly registro = new Logger('Errores');

  catch(error: unknown, host: ArgumentsHost): void {
    const { estado, cuerpo } = traducirError(error);
    if (estado >= 500) this.registro.error(error);
    if (host.getType() !== 'http') return;
    // Los errores de las guardas no pasan por los interceptores: la hora del servidor se pone aquí.
    const res = host.switchToHttp().getResponse<Response>();
    res.setHeader(CABECERA_HORA, new Date().toISOString());
    res.status(estado).json(cuerpo);
  }
}
