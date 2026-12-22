// RN-11 · Bolsa de comisiones del día en partes iguales (respuesta del cliente, 22-dic-2026).
import { describe, expect, it } from 'vitest';
import { type EntradaJornada, liquidarJornada, repartirBolsa } from '../src/index.js';
import { EJEMPLO_2, SNAPSHOT } from './fixtures.js';

const pesos = (v: string) => Math.round(Number(v));
const suma = (xs: string[]) => xs.reduce((t, x) => t + pesos(x), 0);

const COMUN = {
  ...SNAPSHOT,
  parametros: { ...SNAPSHOT.parametros, 'motorista.reparto': 'partes_iguales' as const },
};

/** El ejemplo 2 (comisión $67.520) y otra moto de un bloque de 60 sin costos (comisión $57.000). */
const DOS_MOTOS: EntradaJornada = {
  ...EJEMPLO_2,
  snapshot: COMUN,
  motoristasDelDia: ['mot-1', 'mot-2', 'mot-3'],
  motos: [
    ...EJEMPLO_2.motos,
    {
      motoId: 'moto-2',
      duenoId: 'dueno-2',
      servicios: [
        { valorTotal: '400000', minutosContratados: 60, minutosExceso: 0, motoristaId: null },
      ],
      galones: '0',
      otrosPlaya: '0',
      almuerzo: '0',
    },
  ],
};

describe('repartirBolsa', () => {
  it('$300.000 entre cuatro: $75.000, menos $7.500 de mantenimiento', () => {
    const r = repartirBolsa({
      comision: '300000',
      mantenimiento: '30000',
      motoristas: ['a', 'b', 'c', 'd'],
    });
    expect(r).toHaveLength(4);
    for (const p of r) {
      expect(p).toMatchObject({
        comision: '75000.00',
        mantenimiento: '7500.00',
        neto: '67500.00',
      });
    }
  });

  it('los pesos que sobran van de a uno a los primeros y la suma es exacta', () => {
    const r = repartirBolsa({ comision: '100', mantenimiento: '11', motoristas: ['a', 'b', 'c'] });
    expect(r.map((p) => p.comision)).toEqual(['34.00', '33.00', '33.00']);
    expect(r.map((p) => p.mantenimiento)).toEqual(['4.00', '4.00', '3.00']);
    expect(suma(r.map((p) => p.neto))).toBe(89);
  });

  it('sin motoristas no reparte', () => {
    expect(repartirBolsa({ comision: '100', mantenimiento: '10', motoristas: [] })).toEqual([]);
  });
});

describe('liquidarJornada con la bolsa común', () => {
  it('todos reciben lo mismo, sin importar quién atendió', () => {
    const r = liquidarJornada(DOS_MOTOS);
    expect(r.resumenFinal.comisionMotoristas).toBe('124520.00'); // 67.520 + 57.000
    expect(r.motoristas.map((m) => m.comision)).toEqual(['41507.00', '41507.00', '41506.00']);
    expect(r.porMoto.every((m) => m.porMotorista.length === 0)).toBe(true);
    expect(r.comisionSinRepartir).toBe('0.00');
  });

  it('las motos, los dueños y la empresa quedan igual que por servicio', () => {
    const comun = liquidarJornada(DOS_MOTOS);
    const porServicio = liquidarJornada({ ...DOS_MOTOS, snapshot: SNAPSHOT });
    for (const campo of ['ingresoDueno', 'ingresoEmpresa', 'motorista', 'mantenimiento'] as const) {
      expect(comun.porMoto.map((m) => m[campo])).toEqual(porServicio.porMoto.map((m) => m[campo]));
    }
    expect(comun.resumenFinal).toEqual(porServicio.resumenFinal);
  });

  it('las líneas de beneficiario suman lo vendido (RN-23) y el fondo cuadra', () => {
    const r = liquidarJornada(DOS_MOTOS);
    expect(suma(r.beneficiarios.map((l) => l.valor))).toBe(672000 + 400000);
    expect(suma(r.motoristas.map((m) => m.mantenimiento))).toBe(
      pesos(r.resumenFinal.fondoMantenimiento),
    );
  });

  it('el ahorro se descuenta de la parte de cada uno', () => {
    const r = liquidarJornada({
      ...DOS_MOTOS,
      ahorros: [{ motoristaId: 'mot-2', valor: '10000' }],
    });
    const m = r.motoristas.find((x) => x.motoristaId === 'mot-2')!;
    expect(pesos(m.neto) - pesos(m.transferencia)).toBe(10000);
  });

  it('un motorista repetido cuenta una vez', () => {
    const r = liquidarJornada({ ...DOS_MOTOS, motoristasDelDia: ['mot-1', 'mot-1', 'mot-2'] });
    expect(r.motoristas.map((m) => m.comision)).toEqual(['62260.00', '62260.00']);
  });

  it('sin motoristas en el día, la comisión queda sin repartir', () => {
    const r = liquidarJornada({ ...DOS_MOTOS, motoristasDelDia: [] });
    expect(r.motoristas).toEqual([]);
    expect(r.comisionSinRepartir).toBe('124520.00');
  });

  it('por servicio, la moto que nadie atendió deja su comisión sin repartir', () => {
    const r = liquidarJornada({ ...DOS_MOTOS, snapshot: SNAPSHOT });
    expect(r.motoristas.map((m) => m.motoristaId)).toEqual(['mot-1']);
    expect(r.comisionSinRepartir).toBe('57000.00');
  });
});
