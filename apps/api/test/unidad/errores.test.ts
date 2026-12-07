// T043 · Traducción de errores a `{ codigo, mensaje, detalles }`.
import { BadRequestException, HttpException, Logger, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ErrorNegocio, FiltroErrores, traducirError } from '../../src/comun/errores.js';

const pg = (code: string, constraint?: string) =>
  Object.assign(new Error('pg'), { code, constraint });

describe('traducirError', () => {
  it('conserva los errores de negocio', () => {
    const r = traducirError(
      new ErrorNegocio(422, 'SALDO_PENDIENTE', 'Falta pagar', [{ campo: 'x', mensaje: 'y' }]),
    );
    expect(r).toEqual({
      estado: 422,
      cuerpo: {
        codigo: 'SALDO_PENDIENTE',
        mensaje: 'Falta pagar',
        detalles: [{ campo: 'x', mensaje: 'y' }],
      },
    });
  });

  it('convierte un ZodError en 400 DATOS_INVALIDOS con el campo', () => {
    const resultado = z.object({ valor: z.string() }).safeParse({ valor: 3 });
    const r = traducirError(resultado.error);
    expect(r.estado).toBe(400);
    expect(r.cuerpo.codigo).toBe('DATOS_INVALIDOS');
    expect(r.cuerpo.detalles?.[0]?.campo).toBe('valor');
  });

  it('usa el estado de las excepciones HTTP de Nest', () => {
    expect(traducirError(new NotFoundException()).cuerpo.codigo).toBe('NO_ENCONTRADO');
    expect(traducirError(new BadRequestException()).cuerpo.codigo).toBe('SOLICITUD_INVALIDA');
    expect(traducirError(new HttpException('raro', 418)).cuerpo.codigo).toBe('ERROR_HTTP');
  });

  it.each([
    ['P0001', 409, 'JORNADA_CERRADA'],
    ['P0002', 409, 'BORRADO_NO_PERMITIDO'],
    ['P0003', 409, 'LIQUIDACION_INMUTABLE'],
    ['P0004', 422, 'GASTO_REQUIERE_MOTO'],
    ['P0005', 422, 'CAPACIDAD_TANQUE'],
    ['23P01', 422, 'VIGENCIA_SOLAPADA'],
    ['23503', 422, 'REFERENCIA_INEXISTENTE'],
    ['23514', 422, 'DATOS_INVALIDOS'],
    ['40001', 409, 'CONFLICTO_CONCURRENCIA'],
  ])('traduce el SQLSTATE %s', (code, estado, codigo) => {
    expect(traducirError(pg(code))).toMatchObject({ estado, cuerpo: { codigo } });
  });

  it('traduce las violaciones de unicidad según la restricción', () => {
    expect(traducirError(pg('23505', 'ux_pago_referencia')).cuerpo.codigo).toBe(
      'REFERENCIA_DUPLICADA',
    );
    expect(traducirError(pg('23505', 'ux_servicio_moto_en_agua')).cuerpo.codigo).toBe(
      'MOTO_NO_DISPONIBLE',
    );
    expect(traducirError(pg('23505', 'jornada_fecha_key')).cuerpo.codigo).toBe('JORNADA_EXISTENTE');
    expect(traducirError(pg('23505', 'otra'))).toMatchObject({
      estado: 409,
      cuerpo: { codigo: 'REGISTRO_DUPLICADO' },
    });
  });

  it('cualquier otro error es 500 sin trazas', () => {
    for (const error of [new Error('secreto interno'), pg('XX000'), 'texto', null]) {
      expect(traducirError(error)).toEqual({
        estado: 500,
        cuerpo: { codigo: 'ERROR_INTERNO', mensaje: 'Ocurrió un error inesperado' },
      });
    }
  });
});

describe('FiltroErrores', () => {
  it('responde con el cuerpo traducido y la hora del servidor; no responde fuera de HTTP', () => {
    const res = { setHeader: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn() };
    const host = { getType: () => 'http', switchToHttp: () => ({ getResponse: () => res }) };
    const filtro = new FiltroErrores();
    filtro.catch(new ErrorNegocio(409, 'CONFLICTO', 'x'), host as never);
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith({
      codigo: 'CONFLICTO',
      mensaje: 'x',
      detalles: undefined,
    });
    expect(res.setHeader).toHaveBeenCalledWith('X-Servidor-En', expect.any(String));

    const ws = { getType: () => 'ws', switchToHttp: () => ({ getResponse: () => res }) };
    const registro = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    filtro.catch(new Error('falla'), ws as never);
    expect(res.status).toHaveBeenCalledTimes(1);
    expect(registro).toHaveBeenCalled();
  });
});
