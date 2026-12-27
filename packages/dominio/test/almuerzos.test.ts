// Almuerzos por motorista (27-dic-2026): se calculan solos y se restan antes de la comisión.
import { describe, expect, it } from 'vitest';
import {
  almuerzoAutomatico,
  type EntradaJornada,
  EntradaInvalida,
  liquidarJornada,
  repartirAlmuerzos,
} from '../src/index.js';
import { EJEMPLO_2, SNAPSHOT } from './fixtures.js';

const VENTA_60 = [
  { valorTotal: '400000', minutosContratados: 60, minutosExceso: 0, motoristaId: null },
];
const moto = (id: string, servicios: typeof VENTA_60 | [], almuerzo = '0') => ({
  motoId: id,
  duenoId: `dueno-${id}`,
  servicios,
  galones: '0',
  otrosPlaya: '0',
  almuerzo,
});

function jornada(valor: string | undefined, motos: EntradaJornada['motos']): EntradaJornada {
  return {
    ...EJEMPLO_2,
    motos,
    motoristasDelDia: ['mot-1', 'mot-2', 'mot-3'],
    snapshot: {
      ...SNAPSHOT,
      parametros: {
        ...SNAPSHOT.parametros,
        'motorista.reparto': 'partes_iguales' as const,
        ...(valor === undefined ? {} : { 'almuerzo.valor_motorista': valor }),
      },
    },
  };
}

describe('repartirAlmuerzos', () => {
  it('reparte solo entre las motos que trabajaron, en pesos enteros', () => {
    expect(
      repartirAlmuerzos({ valorPorMotorista: '15000', motoristas: 4, servicios: [2, 0, 1] }),
    ).toEqual(['30000.00', '0.00', '30000.00']);
    expect(
      repartirAlmuerzos({ valorPorMotorista: '10000', motoristas: 1, servicios: [1, 1, 1] }),
    ).toEqual(['3334.00', '3333.00', '3333.00']);
  });

  it('sin motos con servicios no carga nada', () => {
    expect(
      repartirAlmuerzos({ valorPorMotorista: '15000', motoristas: 3, servicios: [0, 0] }),
    ).toEqual(['0.00', '0.00']);
  });

  it('rechaza centavos y valores negativos', () => {
    for (const valorPorMotorista of ['100.5', '-1']) {
      expect(() => repartirAlmuerzos({ valorPorMotorista, motoristas: 1, servicios: [1] })).toThrow(
        EntradaInvalida,
      );
    }
  });
});

describe('almuerzo en la liquidación', () => {
  it('se resta antes del 20 % del motorista y no suma lo anotado a mano', () => {
    const s = liquidarJornada(
      jornada('15000', [moto('a', VENTA_60, '99000'), moto('b', VENTA_60), moto('c', [])]),
    );
    // 3 motoristas × $15.000 = $45.000 entre dos motos. Base: 320.000 − 35.000 − 22.500 = 262.500.
    expect(s.porMoto.map((m) => m.almuerzo)).toEqual(['22500.00', '22500.00', '0.00']);
    expect(s.porMoto[0]).toMatchObject({ motorista: '52500.00', ingresoDueno: '210000.00' });
    expect(s.resumenFinal.comisionMotoristas).toBe('105000.00');
  });

  it('sin el parámetro, o en $0, vale el almuerzo anotado en cada moto', () => {
    for (const valor of [undefined, '0']) {
      const s = liquidarJornada(jornada(valor, [moto('a', VENTA_60, '15000')]));
      expect(s.porMoto[0]!.almuerzo).toBe('15000.00');
    }
    expect(almuerzoAutomatico({})).toBe(false);
    expect(almuerzoAutomatico({ 'almuerzo.valor_motorista': '15000.00' })).toBe(true);
  });
});
