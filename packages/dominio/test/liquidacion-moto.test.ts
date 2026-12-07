// T031 · Liquidación por moto (RN-05 a RN-09, RN-11, RN-22): CP-01, CP-02, CP-05, RF-002 y reparto.
import { describe, expect, it } from 'vitest';
import {
  EntradaInvalida,
  liquidarMoto,
  repartirLiquidacion,
  repartirMotoristas,
  verificarIdentidad,
  type EntradaMotoLiquidacion,
} from '../src/index.js';

const PARAMS = {
  pctEmpresa: '20',
  pctMotorista: '20',
  pctMantenimiento: '10',
  precioFijoGalon: '17500',
  baseNegativa: 'cargo_dueno' as const,
  tramos: [
    { desde: 1, hasta: 180, valor: '35000' },
    { desde: 181, hasta: 240, valor: '50000' },
  ],
  valorHoraAdicional: '15000',
  redondeoHora: 'arriba' as const,
};

const EJEMPLO_2: EntradaMotoLiquidacion = {
  motoId: 'moto-esc2',
  servicios: [
    { valorTotal: '400000', minutosContratados: 60, minutosExceso: 0, motoristaId: 'mot-1' },
    { valorTotal: '120000', minutosContratados: 15, minutosExceso: 0, motoristaId: 'mot-1' },
    { valorTotal: '152000', minutosContratados: 15, minutosExceso: 4, motoristaId: 'mot-1' },
  ],
  galones: '8',
  otrosPlaya: '10000',
  almuerzo: '15000',
  params: PARAMS,
};

describe('repartirLiquidacion', () => {
  it('CP-01: ejemplo del cliente con la gasolina dada de $30.000', () => {
    const r = repartirLiquidacion({
      valorVenta: '400000',
      gasolina: '30000',
      otrosPlaya: '10000',
      planillera: '35000',
      almuerzo: '15000',
      pctEmpresa: '20',
      pctMotorista: '20',
      pctMantenimiento: '10',
      ventasPorMotorista: [{ motoristaId: 'mot-1', ventas: '400000' }],
    });
    expect(r).toMatchObject({
      ingresoEmpresa: '80000.00',
      neto: '320000.00',
      baseCalculo: '230000.00',
      motorista: '46000.00',
      mantenimiento: '4600.00',
      motoristaNeto: '41400.00',
      ingresoDueno: '184000.00',
      duenoRetenido: false,
    });
    expect(
      verificarIdentidad({
        ...r,
        valorVenta: '400000',
        gasolina: '30000',
        otrosPlaya: '10000',
        planillera: '35000',
        almuerzo: '15000',
      }),
    ).toBe(true);
  });
});

describe('liquidarMoto', () => {
  it('CP-02: ejemplo 2 (ESCORPION II con tres servicios y 8 galones)', () => {
    const r = liquidarMoto(EJEMPLO_2);
    expect(r).toMatchObject({
      motoId: 'moto-esc2',
      servicios: 3,
      minutosFacturados: 94,
      valorVenta: '672000.00',
      pctEmpresa: '20.00',
      ingresoEmpresa: '134400.00',
      neto: '537600.00',
      galones: '8.00',
      gasolina: '140000.00',
      otrosPlaya: '10000.00',
      planillera: '35000.00',
      almuerzo: '15000.00',
      baseCalculo: '337600.00',
      motorista: '67520.00',
      mantenimiento: '6752.00',
      motoristaNeto: '60768.00',
      ingresoDueno: '270080.00',
      duenoRetenido: false,
      porMotorista: [
        {
          motoristaId: 'mot-1',
          ventas: '672000.00',
          motorista: '67520.00',
          mantenimiento: '6752.00',
          motoristaNeto: '60768.00',
        },
      ],
    });
    expect(r.hashCalculo).toMatch(/^[0-9a-f]{64}$/);
    expect(verificarIdentidad(r)).toBe(true);
  });

  it('CP-05: base negativa → motorista $0 y el dueño asume la pérdida, retenido (RN-22)', () => {
    const r = liquidarMoto({
      motoId: 'moto-cel',
      servicios: [
        { valorTotal: '120000', minutosContratados: 15, minutosExceso: 0, motoristaId: 'mot-2' },
      ],
      galones: '5',
      otrosPlaya: '20000',
      almuerzo: '0',
      params: PARAMS,
    });
    expect(r).toMatchObject({
      ingresoEmpresa: '24000.00',
      neto: '96000.00',
      gasolina: '87500.00',
      planillera: '35000.00',
      baseCalculo: '-46500.00',
      motorista: '0.00',
      mantenimiento: '0.00',
      motoristaNeto: '0.00',
      ingresoDueno: '-46500.00',
      duenoRetenido: true,
    });
    expect(verificarIdentidad(r)).toBe(true);
  });

  it('RF-002: una moto con porcentaje propio del 25 %', () => {
    const r = liquidarMoto({ ...EJEMPLO_2, params: { ...PARAMS, pctEmpresa: '25' } });
    expect(r.pctEmpresa).toBe('25.00');
    expect(r.ingresoEmpresa).toBe('168000.00');
    expect(verificarIdentidad(r)).toBe(true);
  });

  it('una moto sin servicios: venta $0, planillera $0 y sus costos los asume el dueño', () => {
    const r = liquidarMoto({
      ...EJEMPLO_2,
      servicios: [],
      galones: '1',
      otrosPlaya: '0',
      almuerzo: '0',
    });
    expect(r).toMatchObject({
      servicios: 0,
      minutosFacturados: 0,
      valorVenta: '0.00',
      planillera: '0.00',
      gasolina: '17500.00',
      ingresoDueno: '-17500.00',
      duenoRetenido: true,
      porMotorista: [],
    });
  });

  it('con base en cero no hay retención', () => {
    const r = liquidarMoto({
      ...EJEMPLO_2,
      servicios: [],
      galones: '0',
      otrosPlaya: '0',
      almuerzo: '0',
    });
    expect(r.baseCalculo).toBe('0.00');
    expect(r.duenoRetenido).toBe(false);
  });

  it('dos motoristas en la moto: Σ partes = motorista de la moto y mantenimiento = Σ partes (RN-11)', () => {
    const r = liquidarMoto({
      ...EJEMPLO_2,
      servicios: [
        { valorTotal: '400000', minutosContratados: 60, minutosExceso: 0, motoristaId: 'mot-1' },
        { valorTotal: '120000', minutosContratados: 15, minutosExceso: 0, motoristaId: 'mot-2' },
        { valorTotal: '152000', minutosContratados: 15, minutosExceso: 4, motoristaId: 'mot-2' },
      ],
    });
    const suma = (k: 'motorista' | 'mantenimiento' | 'motoristaNeto') =>
      r.porMotorista.reduce((s, p) => s + Math.round(+p[k]), 0);
    expect(suma('motorista')).toBe(67520);
    expect(`${suma('mantenimiento')}.00`).toBe(r.mantenimiento);
    expect(`${suma('motoristaNeto')}.00`).toBe(r.motoristaNeto);
    expect(r.porMotorista.map((p) => p.motoristaId)).toEqual(['mot-1', 'mot-2']);
    expect(verificarIdentidad(r)).toBe(true);
  });

  it('la misma entrada da la misma huella y otra entrada, otra', () => {
    expect(liquidarMoto(EJEMPLO_2).hashCalculo).toBe(liquidarMoto(EJEMPLO_2).hashCalculo);
    expect(liquidarMoto({ ...EJEMPLO_2, galones: '7' }).hashCalculo).not.toBe(
      liquidarMoto(EJEMPLO_2).hashCalculo,
    );
  });

  it('rechaza servicios con minutos inválidos y baseNegativa desconocida', () => {
    expect(() =>
      liquidarMoto({
        ...EJEMPLO_2,
        servicios: [
          { valorTotal: '1', minutosContratados: -1, minutosExceso: 0, motoristaId: 'm' },
        ],
      }),
    ).toThrow(EntradaInvalida);
    expect(() =>
      liquidarMoto({
        ...EJEMPLO_2,
        servicios: [
          { valorTotal: '1', minutosContratados: 15, minutosExceso: 0.5, motoristaId: 'm' },
        ],
      }),
    ).toThrow(EntradaInvalida);
    expect(() =>
      liquidarMoto({ ...EJEMPLO_2, params: { ...PARAMS, baseNegativa: 'otra' as 'cargo_dueno' } }),
    ).toThrow(EntradaInvalida);
  });

  it('verificarIdentidad detecta una moto que no cuadra', () => {
    const r = liquidarMoto(EJEMPLO_2);
    expect(verificarIdentidad({ ...r, ingresoDueno: '270081.00' })).toBe(false);
    expect(verificarIdentidad({ ...r, mantenimiento: '6753.00' })).toBe(false);
  });
});

describe('repartirMotoristas (RN-11)', () => {
  it('el residuo de redondeo (−$1) va al motorista de mayor venta', () => {
    // 67.521 × 1/6 = 11.253,5 → 11.254 y 67.521 × 5/6 = 56.267,5 → 56.268: suman 67.522.
    const partes = repartirMotoristas({
      motorista: '67521',
      pctMantenimiento: '10',
      ventas: [
        { motoristaId: 'a', ventas: '120000' },
        { motoristaId: 'b', ventas: '600000' },
      ],
    });
    expect(partes).toEqual([
      {
        motoristaId: 'a',
        ventas: '120000.00',
        motorista: '11254.00',
        mantenimiento: '1125.00',
        motoristaNeto: '10129.00',
      },
      {
        motoristaId: 'b',
        ventas: '600000.00',
        motorista: '56267.00',
        mantenimiento: '5627.00',
        motoristaNeto: '50640.00',
      },
    ]);
  });

  it('el residuo (+$1) va al de mayor venta; en empate, al primero', () => {
    const partes = repartirMotoristas({
      motorista: '10',
      pctMantenimiento: '10',
      ventas: [
        { motoristaId: 'a', ventas: '100' },
        { motoristaId: 'b', ventas: '100' },
        { motoristaId: 'c', ventas: '100' },
      ],
    });
    expect(partes.map((p) => p.motorista)).toEqual(['4.00', '3.00', '3.00']);
  });

  it('sin ventas no hay reparto, y con motorista $0 todos quedan en $0', () => {
    expect(repartirMotoristas({ motorista: '0', pctMantenimiento: '10', ventas: [] })).toEqual([]);
    const ceros = repartirMotoristas({
      motorista: '0',
      pctMantenimiento: '10',
      ventas: [{ motoristaId: 'a', ventas: '0' }],
    });
    expect(ceros[0]).toMatchObject({
      motorista: '0.00',
      mantenimiento: '0.00',
      motoristaNeto: '0.00',
    });
  });
});
