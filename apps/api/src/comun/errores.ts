// T043 · Formato único de errores `{ codigo, mensaje, detalles }` (SRS 9.7). Traduce los errores de
// PostgreSQL (triggers P000x, restricciones) a códigos estables y nunca devuelve trazas.
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Inject,
  Logger,
  Optional,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { BD, type BaseDatos } from '../bd/conexion.js';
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

/**
 * 403 por alcance «(p)» o por un permiso que se revisa dentro del endpoint (exportar, roles de playa).
 * El filtro de errores lo registra en auditoria.evento_seguridad como `acceso_denegado` (CP-16); los
 * 403 de la guarda de permisos ya se registran allí.
 */
export class ErrorAcceso extends ErrorNegocio {
  constructor(codigo: string, mensaje: string) {
    super(403, codigo, mensaje);
    this.name = 'ErrorAcceso';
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
  '22001': [422, 'DATOS_INVALIDOS', 'Un texto enviado supera la longitud máxima permitida'],
  '22003': [422, 'DATOS_INVALIDOS', 'Un valor numérico está fuera del rango permitido'],
  '23P01': [422, 'VIGENCIA_SOLAPADA', 'La vigencia se cruza con otra existente'],
  '23503': [422, 'REFERENCIA_INEXISTENTE', 'Un registro relacionado no existe'],
  '23514': [422, 'DATOS_INVALIDOS', 'Los datos no cumplen las reglas del registro'],
  '40001': [409, 'CONFLICTO_CONCURRENCIA', 'Otro cambio simultáneo impidió completar la operación'],
};

/** Índices y restricciones únicas con un código propio (23505). */
const POR_RESTRICCION_UNICA: Record<string, [string, string]> = {
  ux_pago_referencia: ['REFERENCIA_DUPLICADA', 'Referencia ya registrada'],
  ux_servicio_moto_en_agua: ['MOTO_NO_DISPONIBLE', 'La moto ya tiene un servicio en el agua'],
  uq_dueno_documento: ['DOCUMENTO_DUPLICADO', 'Ya existe un dueño con ese documento'],
  uq_empleado_documento: ['DOCUMENTO_DUPLICADO', 'Ya existe un empleado con ese documento'],
  jornada_fecha_key: ['JORNADA_EXISTENTE', 'Ya existe una jornada para esa fecha'],
  moto_nombre_key: ['MOTO_DUPLICADA', 'Ya existe una moto con ese nombre'],
  moto_codigo_key: ['CODIGO_DUPLICADO', 'Ya existe una moto con ese código'],
  moto_matricula_key: ['MATRICULA_DUPLICADA', 'Ya existe una moto con esa matrícula'],
  usuario_usuario_key: ['USUARIO_DUPLICADO', 'Ya existe un usuario con ese nombre'],
  usuario_email_key: ['CORREO_DUPLICADO', 'Ya existe un usuario con ese correo'],
  empleado_usuario_id_key: ['USUARIO_YA_VINCULADO', 'El usuario ya está vinculado a otro empleado'],
  dueno_usuario_id_key: ['USUARIO_YA_VINCULADO', 'El usuario ya está vinculado a otro dueño'],
  medio_pago_codigo_key: ['CODIGO_DUPLICADO', 'Ya existe un medio de pago con ese código'],
  medio_pago_nombre_key: ['NOMBRE_DUPLICADO', 'Ya existe un medio de pago con ese nombre'],
  tipo_gasto_codigo_key: ['CODIGO_DUPLICADO', 'Ya existe un tipo de gasto con ese código'],
  tipo_novedad_codigo_key: ['CODIGO_DUPLICADO', 'Ya existe un tipo de novedad con ese código'],
  motivo_cambio_moto_codigo_key: ['CODIGO_DUPLICADO', 'Ya existe un motivo con ese código'],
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

  constructor(@Optional() @Inject(BD) private readonly bd?: BaseDatos) {}

  catch(error: unknown, host: ArgumentsHost): void | Promise<void> {
    const { estado, cuerpo } = traducirError(error);
    if (estado >= 500) this.registro.error(error);
    if (host.getType() !== 'http') return;
    // Los errores de las guardas no pasan por los interceptores: la hora del servidor se pone aquí.
    const res = host.switchToHttp().getResponse<Response>();
    const responder = () => {
      res.setHeader(CABECERA_HORA, new Date().toISOString());
      res.status(estado).json(cuerpo);
    };
    if (!(error instanceof ErrorAcceso) || !this.bd) return responder();
    // Fuera de la transacción de la petición (que se revierte): el evento queda aunque falle.
    const req = host.switchToHttp().getRequest<Request & { usuario?: { id: string } }>();
    return this.bd
      .insertInto('auditoria.evento_seguridad')
      .values({
        tipo: 'acceso_denegado',
        usuario_id: req.usuario?.id ?? null,
        ip: req.ip ?? null,
        user_agent: req.header('user-agent') ?? null,
        detalle: JSON.stringify({
          metodo: req.method,
          ruta: req.originalUrl,
          codigo: error.codigo,
        }),
      })
      .execute()
      .catch((e: unknown) => this.registro.error(e))
      .then(responder);
  }
}
