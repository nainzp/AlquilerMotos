// T141 a T143 · Lógica pura de O-09 Caja, O-10 Cierre del día y O-19 Jornadas: validación y cuerpo del
// arqueo, diferencia en vivo, pasos de la cadena de firmas, reapertura y fecha inicial por enlace.
import { describe, expect, it } from 'vitest';
import type { CajaJornada, MedioCaja, VerificacionCierre } from '@malibu/contratos';
import {
  cuerpoArqueo,
  diferenciaEnVivo,
  filasIniciales,
  limpiarMonto,
  pasosCierre,
  validarArqueo,
  validarReapertura,
} from '../src/oficina/cierre/cierre.js';
import { fechaInicial } from '../src/oficina/comun/jornada.js';

function medio(id: number, extra: Partial<MedioCaja> = {}, soporte = false): MedioCaja {
  return {
    medio_pago: {
      id,
      nombre: `Medio ${id}`,
      es_efectivo: id === 1,
      requiere_soporte_cierre: soporte,
    },
    con_movimiento: true,
    ingresos: '100000.00',
    recargos: '0.00',
    devoluciones: '0.00',
    egresos: '0.00',
    esperado: '100000.00',
    contado: null,
    diferencia: null,
    soporte_id: null,
    novedad: null,
    descuadre: false,
    falta_soporte: false,
    ...extra,
  };
}

const SOPORTE = '7d3f1c2a-4b5e-4c6d-8e9f-0a1b2c3d4e5f';

describe('arqueo', () => {
  it('quita separadores de miles y el signo de pesos', () => {
    expect(limpiarMonto('$ 677.000')).toBe('677000');
    expect(limpiarMonto('120.000,00')).toBe('120000');
  });

  it('exige lo contado en los medios con movimiento y el soporte del datáfono', () => {
    const medios = [medio(1), medio(2, { con_movimiento: false }), medio(3, {}, true)];
    expect(
      validarArqueo(medios, {
        1: { contado: '', soporteId: null },
        3: { contado: '120000', soporteId: null },
      }),
    ).toEqual({ 1: 'Digite lo contado', 3: 'Adjunte el soporte del cierre' });
    expect(
      validarArqueo(medios, {
        1: { contado: '677.000', soporteId: null },
        3: { contado: '120000', soporteId: SOPORTE },
      }),
    ).toEqual({});
  });

  it('en un día sin movimientos pide contar cero en efectivo en vez de enviar un arqueo vacío', () => {
    const medios = [medio(2, { con_movimiento: false }), medio(1, { con_movimiento: false })];
    expect(validarArqueo(medios, {})).toEqual({ 1: 'Digite 0 si no hubo movimiento' });
    expect(validarArqueo(medios, { 1: { contado: '0', soporteId: null } })).toEqual({});
  });

  it('rechaza negativos y centavos', () => {
    const medios = [medio(1), medio(2)];
    expect(
      validarArqueo(medios, {
        1: { contado: '-5000', soporteId: null },
        2: { contado: '10,5', soporteId: null },
      }),
    ).toEqual({ 1: 'El valor no puede ser negativo', 2: 'Digite pesos enteros' });
  });

  it('envía solo los medios digitados, limpios, y las observaciones vacías como null', () => {
    const medios = [medio(1), medio(2, { con_movimiento: false }), medio(3, {}, true)];
    expect(
      cuerpoArqueo(
        medios,
        {
          1: { contado: '677.000', soporteId: null },
          3: { contado: '120000', soporteId: SOPORTE },
        },
        '  ',
      ),
    ).toEqual({
      medios: [
        { medio_pago_id: 1, valor_contado: '677000', soporte_id: null },
        { medio_pago_id: 3, valor_contado: '120000', soporte_id: SOPORTE },
      ],
      observaciones: null,
    });
  });

  it('calcula la diferencia mientras se digita', () => {
    expect(diferenciaEnVivo('677000.00', '672.000')).toBe(-5000);
    expect(diferenciaEnVivo('677000.00', '')).toBeNull();
  });

  it('llena el formulario con lo guardado', () => {
    const c = {
      medios: [medio(1, { contado: '672000.00' }), medio(3, { soporte_id: SOPORTE }, true)],
    } as CajaJornada;
    expect(filasIniciales(c)).toEqual({
      1: { contado: '672000', soporteId: null },
      3: { contado: '', soporteId: SOPORTE },
    });
  });
});

describe('pasosCierre', () => {
  const firma = {
    etapa: 'revision_jefe' as const,
    firmante: { id: SOPORTE, nombre: 'Jefe de playa' },
    firmado_en: '2026-12-10T22:00:00.000Z',
    hash_resumen: 'a'.repeat(64),
    comentario: null,
    excepcion: false,
  };
  const jornada = (estado: VerificacionCierre['jornada']['estado']) =>
    ({ id: SOPORTE, fecha: '2026-12-10', estado, version: 3 }) as VerificacionCierre['jornada'];

  it('marca hecho, actual y pendiente según el estado de la jornada', () => {
    const p = pasosCierre({ jornada: jornada('revisada'), firmas: [firma] });
    expect(p.map((x) => x.estado)).toEqual(['hecho', 'hecho', 'actual', 'pendiente']);
    expect(p[1]).toMatchObject({ firmante: 'Jefe de playa', firmadoEn: firma.firmado_en });
  });

  it('abierta: el primer paso es iniciar; cerrada: todo hecho', () => {
    expect(pasosCierre({ jornada: jornada('abierta'), firmas: [] })[0]!.estado).toBe('actual');
    expect(
      pasosCierre({ jornada: jornada('cerrada'), firmas: [] }).every((x) => x.estado === 'hecho'),
    ).toBe(true);
  });
});

describe('reapertura y enlaces', () => {
  it('pide un motivo de 30 caracteres y la contraseña', () => {
    expect(validarReapertura('corto', '')).toEqual({
      motivo: 'El motivo tiene al menos 30 caracteres',
      contrasena: 'Digite su contraseña',
    });
    expect(
      validarReapertura('Se registraron 8 galones en lugar de 7 en ESCORPION II', 'x'),
    ).toEqual({});
  });

  it('toma la fecha del enlace si es válida y no es futura', () => {
    expect(fechaInicial('?fecha=2026-12-08', '2026-12-10')).toBe('2026-12-08');
    expect(fechaInicial('?fecha=2026-12-11', '2026-12-10')).toBe('2026-12-10');
    expect(fechaInicial('?fecha=ayer', '2026-12-10')).toBe('2026-12-10');
    expect(fechaInicial('', '2026-12-10')).toBe('2026-12-10');
  });
});
