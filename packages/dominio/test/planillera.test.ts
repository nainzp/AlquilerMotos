// T030 · Pago de la planillera (RN-07): por el total del día (CP-37) y por moto, la regla anterior (CP-03, CP-03b).
import { describe, expect, it } from 'vitest';
import {
  EntradaInvalida,
  liquidarJornada,
  pagoPlanillera,
  repartirPlanillera,
  verificarIdentidad,
} from '../src/index.js';
import { EJEMPLO_2, SNAPSHOT } from './fixtures.js';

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

describe('planillera por el total de la jornada (30-dic-2026)', () => {
  const basico = [{ desde: 1, hasta: 180, valor: '35000' }];
  const proporcional = { valorHoraAdicional: '15000', redondeoHora: 'proporcional' as const };

  it.each([
    [0, '0.00'],
    [15, '35000.00'],
    [180, '35000.00'],
    [181, '35250.00'],
    [200, '40000.00'],
    [240, '50000.00'],
    [270, '57500.00'],
    [300, '65000.00'],
  ])('CP-37: %i minutos → %s', (minutos, pago) => {
    expect(
      pagoPlanillera({ minutosFacturados: minutos, tramos: basico, params: proporcional }),
    ).toBe(pago);
  });

  it('reparte según los minutos y las partes suman el pago', () => {
    expect(repartirPlanillera({ pago: '57500', minutos: [90, 90, 0, 45, 45] })).toEqual([
      '19167.00',
      '19167.00',
      '0.00',
      '9583.00',
      '9583.00',
    ]);
    // 35.000 entre tres iguales da 11.667 para cada una: el peso de más se le quita a la primera.
    expect(repartirPlanillera({ pago: '35000', minutos: [30, 30, 30] })).toEqual([
      '11666.00',
      '11667.00',
      '11667.00',
    ]);
    expect(repartirPlanillera({ pago: '0', minutos: [0, 0] })).toEqual(['0.00', '0.00']);
    expect(repartirPlanillera({ pago: '0', minutos: [] })).toEqual([]);
  });

  it('la jornada paga una sola vez y cada moto asume su parte', () => {
    const servicio = (minutosContratados: number, minutosExceso = 0) => ({
      valorTotal: '720000',
      minutosContratados,
      minutosExceso,
      motoristaId: 'mot-1',
    });
    const moto = (motoId: string, servicios: ReturnType<typeof servicio>[]) => ({
      ...EJEMPLO_2.motos[0]!,
      motoId,
      servicios,
    });
    const r = liquidarJornada({
      ...EJEMPLO_2,
      motos: [
        moto('a', [servicio(60), servicio(30)]),
        moto('b', [servicio(75, 15)]),
        moto('c', [servicio(45)]),
        moto('d', [servicio(45)]),
        moto('e', []),
      ],
      snapshot: {
        ...SNAPSHOT,
        parametros: {
          ...SNAPSHOT.parametros,
          'planillera.base': 'jornada',
          'planillera.redondeo_hora': 'proporcional',
        },
        tramos_planillera: basico,
      },
    });
    expect(r.porMoto.map((m) => m.planillera)).toEqual([
      '19167.00',
      '19167.00',
      '9583.00',
      '9583.00',
      '0.00',
    ]);
    expect(r.resumenFinal.pagoPlanillera).toBe('57500.00');
    expect(r.beneficiarios.find((b) => b.tipo === 'planillero')?.valor).toBe('57500.00');
    expect(r.porMoto.every(verificarIdentidad)).toBe(true);
  });

  it('una jornada anterior, sin el parámetro, sigue pagando por moto', () => {
    const [m] = EJEMPLO_2.motos;
    const r = liquidarJornada({ ...EJEMPLO_2, motos: [m!, { ...m!, motoId: 'otra' }] });
    expect(r.porMoto.map((x) => x.planillera)).toEqual(['35000.00', '35000.00']);
  });
});
