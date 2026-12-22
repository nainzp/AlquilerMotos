// T033 · Reliquidación (RN-19): CP-18.
import { describe, expect, it } from 'vitest';
import { deltaBeneficiarios, liquidarJornada } from '../src/index.js';
import { EJEMPLO_2, EJEMPLO_3 } from './fixtures.js';

describe('deltaBeneficiarios', () => {
  it('CP-18: tanqueo corregido de 6 a 5 galones (8 → 7 en total)', () => {
    const anterior = liquidarJornada(EJEMPLO_2).beneficiarios;
    const nueva = liquidarJornada({
      ...EJEMPLO_2,
      motos: [{ ...EJEMPLO_2.motos[0]!, galones: '7' }],
    }).beneficiarios;
    const deltas = deltaBeneficiarios(anterior, nueva);
    const cambios = deltas
      .filter((l) => l.deltaVersionAnterior !== '0.00')
      .map((l) => [l.tipo, l.deltaVersionAnterior]);
    expect(cambios).toEqual([
      ['diferencia_gasolina', '-1000.00'],
      ['costos_operacion', '-16500.00'],
      ['dueno', '14000.00'],
      ['motorista', '3150.00'],
      ['fondo_mantenimiento', '350.00'],
    ]);
    expect(deltas.reduce((s, l) => s + Math.round(+l.deltaVersionAnterior), 0)).toBe(0);
    // Las líneas nuevas conservan su valor de la versión N+1.
    expect(deltas.find((l) => l.tipo === 'dueno')?.valor).toBe('284080.00');
  });

  it('una línea que desaparece queda en $0 con el delta negativo, y una nueva lleva todo su valor', () => {
    const conDron = liquidarJornada(EJEMPLO_3).beneficiarios;
    const sinDron = liquidarJornada({ ...EJEMPLO_3, drones: [] }).beneficiarios;
    const quitar = deltaBeneficiarios(conDron, sinDron).find((l) => l.tipo === 'operador_dron');
    expect(quitar).toMatchObject({ valor: '0.00', deltaVersionAnterior: '-240000.00' });
    const poner = deltaBeneficiarios(sinDron, conDron).find((l) => l.tipo === 'operador_dron');
    expect(poner).toMatchObject({ valor: '240000.00', deltaVersionAnterior: '240000.00' });
  });

  it('no colisiona cuando el mismo operador del dron tiene recaudo en caja y fuera de caja', () => {
    const anterior = liquidarJornada({
      ...EJEMPLO_3,
      drones: [
        { operadorNombre: 'Carlos|1', valorProducido: '100000', recaudoEnCaja: true },
        { operadorNombre: 'Carlos|1', valorProducido: '200000', recaudoEnCaja: false },
      ],
    }).beneficiarios;
    const nueva = liquidarJornada({
      ...EJEMPLO_3,
      drones: [
        { operadorNombre: 'Carlos|1', valorProducido: '150000', recaudoEnCaja: true },
        { operadorNombre: 'Carlos|1', valorProducido: '200000', recaudoEnCaja: false },
      ],
    }).beneficiarios;
    const deltas = deltaBeneficiarios(anterior, nueva).filter((l) => l.tipo === 'operador_dron');
    expect(deltas).toHaveLength(2);
    expect(deltas.find((l) => l.estadoTransferencia === 'pendiente')).toMatchObject({
      valor: '120000.00',
      deltaVersionAnterior: '40000.00',
    });
    expect(deltas.find((l) => l.estadoTransferencia === 'no_aplica')).toMatchObject({
      valor: '160000.00',
      deltaVersionAnterior: '0.00',
    });
  });
});
