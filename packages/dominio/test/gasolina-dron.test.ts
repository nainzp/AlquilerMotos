// T029 · Diferencia de gasolina (RN-12), precio real sugerido (S-11) y dron (RN-10, CP-20).
import { describe, expect, it } from 'vitest';
import {
  EntradaInvalida,
  diferenciaGasolina,
  liquidarDron,
  precioRealSugerido,
} from '../src/index.js';

describe('diferenciaGasolina (RN-12)', () => {
  it('28 galones a precio fijo ($490.000) con precio real $16.500 → $28.000', () => {
    expect(
      diferenciaGasolina({
        sumaGasolinaMotos: '490000',
        galonesTotales: '28',
        precioRealGalon: '16500',
      }),
    ).toEqual({
      costoReal: '462000.00',
      diferencia: '28000.00',
    });
  });

  it('con precio real mayor que el fijo la diferencia es negativa: 10 galones a $18.000 → −$5.000', () => {
    expect(
      diferenciaGasolina({
        sumaGasolinaMotos: '175000',
        galonesTotales: '10',
        precioRealGalon: '18000',
      }),
    ).toEqual({
      costoReal: '180000.00',
      diferencia: '-5000.00',
    });
  });

  it('redondea el costo real al peso', () => {
    expect(
      diferenciaGasolina({
        sumaGasolinaMotos: '29925',
        galonesTotales: '1.71',
        precioRealGalon: '16550.50',
      }).costoReal,
    ).toBe('28301.00'); // 1,71 × 16.550,50 = 28.301,355
  });

  it('rechaza un precio real no positivo', () => {
    expect(() =>
      diferenciaGasolina({ sumaGasolinaMotos: '0', galonesTotales: '0', precioRealGalon: '0' }),
    ).toThrow(EntradaInvalida);
  });
});

describe('precioRealSugerido (S-11)', () => {
  it('usa el promedio ponderado de las compras del día', () => {
    expect(
      precioRealSugerido({
        comprasDelDia: [
          { galones: '20', valor: '330000' },
          { galones: '10', valor: '170000' },
        ],
      }),
    ).toBe('16666.67');
  });

  it('sin compras en el día usa la última compra', () => {
    expect(
      precioRealSugerido({ comprasDelDia: [], ultimaCompra: { galones: '30', valor: '495000' } }),
    ).toBe('16500.00');
  });

  it('sin compras no sugiere nada', () => {
    expect(precioRealSugerido({ comprasDelDia: [] })).toBeNull();
  });

  it('rechaza compras sin galones', () => {
    expect(() => precioRealSugerido({ comprasDelDia: [{ galones: '0', valor: '1000' }] })).toThrow(
      EntradaInvalida,
    );
  });
});

describe('liquidarDron (RN-10, CP-20)', () => {
  it('$300.000 al 20 % → empresa $60.000 y operador $240.000', () => {
    expect(liquidarDron({ valorProducido: '300000', pctEmpresa: '20' })).toEqual({
      empresa: '60000.00',
      operador: '240000.00',
    });
  });

  it('redondea la parte de la empresa y deja al operador la diferencia', () => {
    expect(liquidarDron({ valorProducido: '12345', pctEmpresa: '20' })).toEqual({
      empresa: '2469.00',
      operador: '9876.00',
    });
    expect(liquidarDron({ valorProducido: '12347', pctEmpresa: '20' })).toEqual({
      empresa: '2469.00', // 2.469,4
      operador: '9878.00',
    });
  });

  it('rechaza un valor producido no positivo', () => {
    expect(() => liquidarDron({ valorProducido: '0', pctEmpresa: '20' })).toThrow(EntradaInvalida);
  });
});
