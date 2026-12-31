// RN-07, RN-26 y RN-28 contra dos planillas de papel diligenciadas por el negocio: el sistema debe dar las mismas
// cifras, moto por moto. Los motoristas van con nombres de prueba.
import { describe, expect, it } from 'vitest';
import {
  type EntradaJornada,
  type ParametrosJornada,
  almuerzosPorMoto,
  liquidarJornada,
  repartirEnMultiplos,
} from '../src/index.js';
import { SNAPSHOT } from './fixtures.js';

const REGLAS: ParametrosJornada = {
  ...SNAPSHOT,
  parametros: {
    ...SNAPSHOT.parametros,
    'motorista.reparto': 'partes_iguales',
    'planillera.base': 'jornada',
    'planillera.redondeo_hora': 'media_hora',
    'planillera.reparto': 'iguales_por_moto',
    'planillera.reparto_multiplo': '5000',
    'almuerzo.valor_motorista': '15000',
    'almuerzo.reparto': 'uno_por_moto',
  },
  tramos_planillera: [{ desde: 1, hasta: 180, valor: '35000' }],
};

/** Alquileres de 15 minutos a $120.000, en el orden de la lista de motos. */
function dia(
  motos: Record<string, [alquileres: number, galones: string]>,
  resto: Partial<EntradaJornada>,
): EntradaJornada {
  return {
    motos: Object.entries(motos).map(([motoId, [n, galones]]) => ({
      motoId,
      duenoId: `dueno-${motoId}`,
      servicios: Array.from({ length: n }, () => ({
        valorTotal: '120000',
        minutosContratados: 15,
        minutosExceso: 0,
        motoristaId: null,
      })),
      galones,
      otrosPlaya: '0',
      almuerzo: '0',
    })),
    drones: [],
    motoristasDelDia: ['m1', 'm2', 'm3'],
    precioRealGalon: '16230',
    planilleroId: 'pla-1',
    ahorros: [],
    snapshot: REGLAS,
    ...resto,
  };
}

const filas = (e: EntradaJornada) =>
  liquidarJornada(e).porMoto.map((m) => [
    m.motoId,
    m.minutosFacturados,
    ...[m.valorVenta, m.gasolina, m.planillera, m.almuerzo, m.motorista, m.ingresoDueno].map(
      Number,
    ),
  ]);

const DICIEMBRE_27 = dia(
  {
    CELI: [4, '3'],
    CHLOE: [5, '4'],
    DEMATHIAS: [5, '4'],
    DEREK: [0, '0'],
    'ESCORPION II': [0, '0'],
    'MELISSA I': [0, '0'],
    'MISS NATALY II': [1, '1'],
  },
  {
    drones: [{ operadorNombre: 'Dron', valorProducido: '110000', recaudoEnCaja: true }],
    ahorros: [
      { motoristaId: 'm1', valor: '4000' },
      { motoristaId: 'm2', valor: '4000' },
      { motoristaId: 'm3', valor: '3000' },
    ],
  },
);

describe('planillas de papel', () => {
  it('15 de diciembre: 270 minutos, $57.500 de planillera', () => {
    const e = dia(
      {
        CELI: [0, '0'],
        CHLOE: [6, '4.5'],
        DEMATHIAS: [6, '4.5'],
        DEREK: [0, '0'],
        'ESCORPION II': [3, '2'],
        'MELISSA I': [0, '0'],
        'MISS NATALY II': [3, '2'],
      },
      { drones: [{ operadorNombre: 'Dron', valorProducido: '210000', recaudoEnCaja: true }] },
    );
    expect(filas(e).filter((f) => f[1] !== 0)).toEqual([
      ['CHLOE', 90, 720000, 78750, 15000, 15000, 93450, 373800],
      ['DEMATHIAS', 90, 720000, 78750, 15000, 15000, 93450, 373800],
      ['ESCORPION II', 45, 360000, 35000, 15000, 15000, 44600, 178400],
      ['MISS NATALY II', 45, 360000, 35000, 12500, 0, 48100, 192400],
    ]);
    expect(liquidarJornada(e).resumenFinal).toMatchObject({
      totalVendido: '2160000.00',
      ingresoEmpresaMotos: '432000.00',
      ingresoEmpresaDron: '42000.00',
      pagoPlanillera: '57500.00',
      comisionMotoristas: '279600.00',
      ingresoDuenos: '1118400.00',
      fondoMantenimiento: '27960.00',
    });
  });

  it('27 de diciembre: 225 minutos, $50.000 de planillera', () => {
    // En el papel, DEMATHIAS dice $10.000 de planillera, pero su 20 % se calculó con $15.000: $76.000 y $304.000 en
    // lugar de $77.000 y $308.000. Las demás filas son iguales.
    expect(filas(DICIEMBRE_27).filter((f) => f[1] !== 0)).toEqual([
      ['CELI', 60, 480000, 52500, 15000, 15000, 60300, 241200],
      ['CHLOE', 75, 600000, 70000, 15000, 15000, 76000, 304000],
      ['DEMATHIAS', 75, 600000, 70000, 10000, 15000, 77000, 308000],
      ['MISS NATALY II', 15, 120000, 17500, 10000, 0, 13700, 54800],
    ]);
    expect(liquidarJornada(DICIEMBRE_27).resumenFinal).toMatchObject({
      totalVendido: '1800000.00',
      ingresoEmpresaMotos: '360000.00',
      ingresoEmpresaDron: '22000.00',
      diferenciaGasolina: '15240.00',
      pagoPlanillera: '50000.00',
      comisionMotoristas: '227000.00',
      ingresoDuenos: '908000.00',
      fondoMantenimiento: '22700.00',
      ahorroEmpleados: '11000.00',
    });
  });
});

describe('ajuste a mano del reparto (RN-28)', () => {
  const ajustar = (planillera: Record<string, string>, almuerzo: Record<string, string> = {}) =>
    liquidarJornada({
      ...DICIEMBRE_27,
      motos: DICIEMBRE_27.motos.map((m) => ({
        ...m,
        planilleraAjustada: planillera[m.motoId] ?? null,
        almuerzoAjustado: almuerzo[m.motoId] ?? null,
      })),
    });

  it('rige si suma lo mismo, y no cambia los totales del día', () => {
    const s = ajustar(
      { CELI: '15000', CHLOE: '15000', DEMATHIAS: '15000', 'MISS NATALY II': '5000' },
      { 'MISS NATALY II': '15000', CHLOE: '30000' },
    );
    expect(s.repartos.planillera).toMatchObject({ estado: 'ajustado', total: '50000.00' });
    expect(s.repartos.almuerzo).toMatchObject({ estado: 'ajustado', total: '45000.00' });
    expect(s.porMoto.map((m) => [Number(m.planillera), Number(m.almuerzo)])).toEqual([
      [15000, 0],
      [15000, 30000],
      [15000, 0],
      [0, 0],
      [0, 0],
      [0, 0],
      [5000, 15000],
    ]);
    expect(s.resumenFinal).toMatchObject({
      pagoPlanillera: '50000.00',
      ingresoDuenos: '908000.00',
    });
  });

  it.each([
    ['ya no suma el total', { CELI: '35000' }],
    ['carga una moto que no trabajó', { CELI: '40000', DEREK: '10000' }],
    ['tiene un valor negativo', { CELI: '60000', CHLOE: '-10000' }],
    ['tiene centavos', { CELI: '49999.5', CHLOE: '0.5' }],
  ])('queda vencido y vuelve a la propuesta si %s', (_caso, planillera) => {
    const s = ajustar(planillera);
    expect(s.repartos.planillera!.estado).toBe('vencido');
    expect(s.repartos.planillera!.valores).toEqual(s.repartos.planillera!.propuestos);
    expect(s.repartos.almuerzo!.estado).toBe('propuesto');
  });

  it('con una sola moto asume todo, y con más motoristas que motos hay otra vuelta de almuerzos', () => {
    const s = liquidarJornada({
      ...DICIEMBRE_27,
      ahorros: [],
      motos: DICIEMBRE_27.motos.slice(0, 2),
    });
    expect(s.porMoto.map((m) => [Number(m.planillera), Number(m.almuerzo)])).toEqual([
      [20000, 30000],
      [15000, 15000],
    ]);
    const una = liquidarJornada({
      ...DICIEMBRE_27,
      ahorros: [],
      motos: DICIEMBRE_27.motos.slice(0, 1),
    });
    expect(una.porMoto[0]).toMatchObject({ planillera: '35000.00', almuerzo: '45000.00' });
    const ninguna = liquidarJornada({
      ...DICIEMBRE_27,
      ahorros: [],
      motos: DICIEMBRE_27.motos.slice(3, 5),
    });
    expect(ninguna.resumenFinal).toMatchObject({ pagoPlanillera: '0.00', ingresoDuenos: '0.00' });
  });
});

describe('valores de los parámetros del reparto', () => {
  it('sin múltiplo reparte por pesos enteros, y rechaza múltiplos o almuerzos que no sirven', () => {
    const { 'planillera.reparto_multiplo': _, ...parametros } = REGLAS.parametros;
    const s = liquidarJornada({
      ...DICIEMBRE_27,
      ahorros: [],
      motos: DICIEMBRE_27.motos.slice(0, 3),
      snapshot: { ...REGLAS, parametros },
    });
    // 210 minutos: $42.500.
    expect(s.porMoto.map((m) => Number(m.planillera))).toEqual([14167, 14167, 14166]);
    const activas = [true];
    for (const multiplo of ['0', '2.5'])
      expect(() => repartirEnMultiplos({ total: '35000', multiplo, activas })).toThrow(
        /múltiplo|entero/,
      );
    for (const valorPorMotorista of ['-1', '0.5'])
      expect(() => almuerzosPorMoto({ valorPorMotorista, motoristas: 1, activas })).toThrow(
        /pesos enteros/,
      );
  });
});
