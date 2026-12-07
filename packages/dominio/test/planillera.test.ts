// T030 · Pago de la planillera por moto (RN-07, P-J): CP-03 y CP-03b.
import { describe, expect, it } from 'vitest';
import { EntradaInvalida, pagoPlanillera } from '../src/index.js';

const tramos = [
  { desde: 1, hasta: 180, valor: '35000' },
  { desde: 181, hasta: 240, valor: '50000' },
];
const arriba = { valorHoraAdicional: '15000', redondeoHora: 'arriba' as const };

describe('pagoPlanillera', () => {
  it.each([
    [0, '0.00'],
    [1, '35000.00'],
    [180, '35000.00'],
    [181, '50000.00'],
    [240, '50000.00'],
    [241, '65000.00'],
    [300, '65000.00'],
    [301, '80000.00'],
  ])('CP-03: %i minutos → %s', (minutos, pago) => {
    expect(pagoPlanillera({ minutosFacturados: minutos, tramos, params: arriba })).toBe(pago);
  });

  it.each([
    [241, '50000.00'],
    [300, '65000.00'],
    [301, '65000.00'],
  ])('CP-03b (redondeo hacia abajo): %i minutos → %s', (minutos, pago) => {
    expect(
      pagoPlanillera({
        minutosFacturados: minutos,
        tramos,
        params: { ...arriba, redondeoHora: 'abajo' },
      }),
    ).toBe(pago);
  });

  it('acepta los tramos en cualquier orden', () => {
    expect(
      pagoPlanillera({ minutosFacturados: 200, tramos: [...tramos].reverse(), params: arriba }),
    ).toBe('50000.00');
  });

  it('rechaza tramos con huecos, solapes, que no empiezan en 1 o vacíos', () => {
    const malos = [
      [],
      [{ desde: 2, hasta: 180, valor: '35000' }],
      [
        { desde: 1, hasta: 180, valor: '35000' },
        { desde: 200, hasta: 240, valor: '50000' },
      ],
      [
        { desde: 1, hasta: 180, valor: '35000' },
        { desde: 170, hasta: 240, valor: '50000' },
      ],
      [{ desde: 1, hasta: 0, valor: '35000' }],
    ];
    for (const t of malos) {
      expect(() => pagoPlanillera({ minutosFacturados: 10, tramos: t, params: arriba })).toThrow(
        EntradaInvalida,
      );
    }
  });

  it('rechaza minutos negativos o no enteros', () => {
    expect(() => pagoPlanillera({ minutosFacturados: -1, tramos, params: arriba })).toThrow(
      EntradaInvalida,
    );
    expect(() => pagoPlanillera({ minutosFacturados: 1.5, tramos, params: arriba })).toThrow(
      EntradaInvalida,
    );
  });
});
