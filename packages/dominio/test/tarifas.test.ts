// T028 · Tarifas y valor del servicio (RN-01 a RN-04): CP-23, CP-04 y RF-011.
import { describe, expect, it } from 'vitest';
import {
  EntradaInvalida,
  calcularExceso,
  minutosPorMoto,
  recargoDe,
  saldo,
  valorContratado,
  valorTotal,
} from '../src/index.js';

const P15 = { minutos: 15, valor: '120000' };
const P60 = { minutos: 60, valor: '400000' };
const params = { valorMinuto: '8000', repiteBloque60: false };

describe('valorContratado (RN-01, CP-23)', () => {
  it.each([
    [P15, 0, 15, '120000.00', '0.00', '120000.00'],
    [P15, 15, 30, '120000.00', '120000.00', '240000.00'],
    [P60, 0, 60, '400000.00', '0.00', '400000.00'],
    [P60, 30, 90, '400000.00', '240000.00', '640000.00'],
    [P60, 60, 120, '400000.00', '480000.00', '880000.00'],
  ])(
    'plan %o + %i min adicionales',
    (plan, adicionales, minutos, valorPlan, valorAdicional, total) => {
      const r = valorContratado({ plan, minutosAdicionales: adicionales, params });
      expect(r).toEqual({
        minutosContratados: minutos,
        valorPlan,
        valorAdicional,
        valorContratado: total,
        sugerirBloque60: false,
      });
    },
  );

  it('con tarifa.repite_bloque_60 cobra cada 60 adicionales completos al valor del bloque (P-I)', () => {
    const conRepeticion = { ...params, repiteBloque60: true };
    expect(
      valorContratado({ plan: P60, minutosAdicionales: 60, params: conRepeticion }).valorContratado,
    ).toBe('800000.00');
    // 60 + 75: un bloque más y 15 minutos a $8.000.
    expect(
      valorContratado({ plan: P60, minutosAdicionales: 75, params: conRepeticion }).valorContratado,
    ).toBe('920000.00');
    // Solo se repite sobre un bloque de 60: desde un bloque de 15, todo minuto vale $8.000.
    expect(
      valorContratado({ plan: P15, minutosAdicionales: 60, params: conRepeticion }).valorContratado,
    ).toBe('600000.00');
  });

  it('sugiere el bloque de 60 cuando el de 15 deja entre 51 y 59 minutos (RF-010)', () => {
    const r = valorContratado({ plan: P15, minutosAdicionales: 40, params });
    expect(r.valorContratado).toBe('440000.00');
    expect(r.sugerirBloque60).toBe(true);
    expect(valorContratado({ plan: P15, minutosAdicionales: 36, params }).sugerirBloque60).toBe(
      true,
    );
    expect(valorContratado({ plan: P15, minutosAdicionales: 44, params }).sugerirBloque60).toBe(
      true,
    );
    expect(valorContratado({ plan: P15, minutosAdicionales: 35, params }).sugerirBloque60).toBe(
      false,
    );
    expect(valorContratado({ plan: P15, minutosAdicionales: 45, params }).sugerirBloque60).toBe(
      false,
    );
    expect(valorContratado({ plan: P60, minutosAdicionales: 0, params }).sugerirBloque60).toBe(
      false,
    );
  });

  it('rechaza minutos adicionales fuera de 0 a 480 o no enteros', () => {
    for (const m of [-1, 481, 1.5]) {
      expect(() => valorContratado({ plan: P15, minutosAdicionales: m, params })).toThrow(
        EntradaInvalida,
      );
    }
  });

  it('rechaza un plan sin minutos válidos', () => {
    expect(() =>
      valorContratado({ plan: { minutos: 0, valor: '1' }, minutosAdicionales: 0, params }),
    ).toThrow(EntradaInvalida);
  });
});

const salida = '2026-12-07T14:00:00.000Z';
const mas = (mmss: string): string => {
  const [m, s] = mmss.split(':') as [string, string];
  const ms = (Math.trunc(+m) * 60 + Math.trunc(+s)) * 1000;
  return new Date(Date.parse(salida) + ms).toISOString();
};
const pExceso = { valorMinuto: '8000', toleranciaMinutos: 0, redondeo: 'arriba' as const };

describe('calcularExceso (RN-02)', () => {
  it.each([
    ['15:00', 15, 0, '0.00'],
    ['15:01', 16, 1, '8000.00'],
    ['19:10', 20, 5, '40000.00'],
    ['14:59', 15, 0, '0.00'],
  ])('plan de 15 min que llega a los %s (CP-04)', (llegada, reales, exceso, valor) => {
    expect(
      calcularExceso({
        salidaEn: salida,
        llegadaEn: mas(llegada),
        minutosContratados: 15,
        params: pExceso,
      }),
    ).toEqual({ minutosReales: reales, minutosExceso: exceso, valorExceso: valor });
  });

  it('cobra el exceso por minuto aunque llegue a 60 minutos (CP-23)', () => {
    const r = calcularExceso({
      salidaEn: salida,
      llegadaEn: mas('60:00'),
      minutosContratados: 15,
      params: pExceso,
    });
    expect(r).toEqual({ minutosReales: 60, minutosExceso: 45, valorExceso: '360000.00' });
    expect(
      valorTotal({
        valorPlan: '120000',
        valorAdicional: '0',
        valorExceso: r.valorExceso,
        valorAjuste: '0',
      }),
    ).toBe('480000.00');
  });

  it('90 minutos que regresan a los 92:30 pagan 3 minutos de exceso (RF-011)', () => {
    const r = calcularExceso({
      salidaEn: salida,
      llegadaEn: mas('92:30'),
      minutosContratados: 90,
      params: pExceso,
    });
    expect(r.minutosExceso).toBe(3);
    expect(
      valorTotal({
        valorPlan: '400000',
        valorAdicional: '240000',
        valorExceso: r.valorExceso,
        valorAjuste: '0',
      }),
    ).toBe('664000.00');
  });

  it('descuenta la tolerancia', () => {
    const r = calcularExceso({
      salidaEn: salida,
      llegadaEn: mas('19:10'),
      minutosContratados: 15,
      params: { ...pExceso, toleranciaMinutos: 2 },
    });
    expect(r.minutosExceso).toBe(3);
  });

  it('rechaza una llegada que no es posterior a la salida o una hora inválida', () => {
    expect(() =>
      calcularExceso({
        salidaEn: salida,
        llegadaEn: salida,
        minutosContratados: 15,
        params: pExceso,
      }),
    ).toThrow(EntradaInvalida);
    expect(() =>
      calcularExceso({
        salidaEn: 'ayer',
        llegadaEn: salida,
        minutosContratados: 15,
        params: pExceso,
      }),
    ).toThrow(EntradaInvalida);
    expect(() =>
      calcularExceso({
        salidaEn: salida,
        llegadaEn: mas('20:00'),
        minutosContratados: -1,
        params: pExceso,
      }),
    ).toThrow(EntradaInvalida);
    expect(() =>
      calcularExceso({
        salidaEn: salida,
        llegadaEn: mas('20:00'),
        minutosContratados: 15,
        params: { ...pExceso, toleranciaMinutos: -1 },
      }),
    ).toThrow(EntradaInvalida);
  });
});

describe('valorTotal y saldo (RN-03, RN-04)', () => {
  it('suma plan, adicional, exceso y ajuste', () => {
    expect(
      valorTotal({
        valorPlan: '120000',
        valorAdicional: '0',
        valorExceso: '32000',
        valorAjuste: '-2000',
      }),
    ).toBe('150000.00');
  });

  it('nunca es negativo', () => {
    expect(() =>
      valorTotal({
        valorPlan: '120000',
        valorAdicional: '0',
        valorExceso: '0',
        valorAjuste: '-120001',
      }),
    ).toThrow(EntradaInvalida);
  });

  it('el saldo resta los pagos y puede quedar en cero o a favor', () => {
    expect(saldo({ valorTotal: '400000', pagos: ['250000', '150000'] })).toBe('0.00');
    expect(saldo({ valorTotal: '152000', pagos: ['120000'] })).toBe('32000.00');
    expect(saldo({ valorTotal: '100000', pagos: ['120000'] })).toBe('-20000.00');
    expect(saldo({ valorTotal: '100000', pagos: [] })).toBe('100000.00');
  });
});

describe('recargoDe (recargo del medio de pago)', () => {
  it.each([
    ['120000', '8', '9600.00', '129600.00'],
    ['120000', '0', '0.00', '120000.00'],
    ['99999.99', '8', '8000.00', '107999.99'],
  ])('%s con %s %%', (valor, pct, recargo, total) => {
    expect(recargoDe({ valor, pct })).toEqual({ recargo, total });
  });
});

it('recargoDe rechaza un valor negativo', () => {
  expect(() => recargoDe({ valor: '-1', pct: '8' })).toThrow(EntradaInvalida);
});

describe('minutosPorMoto (RF-072)', () => {
  const salidaEn = '2026-12-30T10:00:00-05:00';
  it('sin cambios, todo el tiempo es de la moto', () => {
    expect(
      minutosPorMoto({ salidaEn, finEn: '2026-12-30T10:15:30-05:00', motoId: 'a', cambios: [] }),
    ).toEqual([{ motoId: 'a', minutos: 16 }]);
  });

  it('cada moto responde por su tramo y las partes suman los minutos reales', () => {
    expect(
      minutosPorMoto({
        salidaEn,
        finEn: '2026-12-30T10:30:10-05:00',
        motoId: 'a',
        cambios: [
          { anteriorId: 'a', en: '2026-12-30T10:05:40-05:00' },
          { anteriorId: 'b', en: '2026-12-30T10:20:00-05:00' },
        ],
      }),
    ).toEqual([
      { motoId: 'a', minutos: 16 },
      { motoId: 'b', minutos: 15 },
    ]);
  });

  it('nunca da minutos negativos', () => {
    expect(
      minutosPorMoto({
        salidaEn,
        finEn: '2026-12-30T09:59:00-05:00',
        motoId: 'b',
        cambios: [{ anteriorId: 'a', en: '2026-12-30T10:05:00-05:00' }],
      }),
    ).toEqual([
      { motoId: 'a', minutos: 0 },
      { motoId: 'b', minutos: 0 },
    ]);
  });
});
