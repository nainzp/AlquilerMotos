// T126 y T127 · Lógica pura de O-11 Liquidaciones y M-11 Mi día: marca de la versión, totales de la
// planilla, acciones sobre las líneas de beneficiario y validación del ahorro voluntario.
import { describe, expect, it } from 'vitest';
import type { LiquidacionMoto } from '@malibu/contratos';
import {
  accionesLinea,
  cuadreReparto,
  marcaVersion,
  soloPesos,
  totalesPorMoto,
  validarAhorro,
} from '../src/oficina/liquidaciones/liquidacion.js';

describe('marcaVersion', () => {
  it('distingue la preliminar, la definitiva vigente y la que quedó sin efecto', () => {
    expect(marcaVersion({ tipo: 'preliminar', version: 0, vigente: true })).toBe('Preliminar');
    expect(marcaVersion({ tipo: 'definitiva', version: 2, vigente: true })).toBe('Definitiva v2');
    expect(marcaVersion({ tipo: 'definitiva', version: 1, vigente: false })).toBe(
      'Definitiva v1 (sin efecto)',
    );
  });
});

describe('reparto a mano entre las motos (RF-076)', () => {
  it('dice cuánto falta o sobra para el total, con los valores como se escriban', () => {
    expect(soloPesos('$15.000')).toBe('15000');
    expect(cuadreReparto('50000.00', ['15.000', '15000', '10000', '10000'])).toBe(0);
    expect(cuadreReparto('50000.00', ['15000', '', '10000'])).toBe(25000);
    expect(cuadreReparto('50000.00', ['60000'])).toBe(-10000);
  });
});

describe('totalesPorMoto', () => {
  const fila = (venta: string, dueno: string, minutos: number, servicios: number) =>
    ({
      valor_venta: venta,
      ingreso_empresa: '0.00',
      neto: '0.00',
      galones: '1.50',
      gasolina: '0.00',
      otros_playa: '0.00',
      planillera: '0.00',
      almuerzo: '0.00',
      base_calculo: '0.00',
      motorista: '0.00',
      mantenimiento: '0.00',
      motorista_neto: '0.00',
      ingreso_dueno: dueno,
      minutos_facturados: minutos,
      servicios,
    }) as unknown as LiquidacionMoto;

  it('suma cada columna sin perder decimales, incluidos los negativos (respuesta H)', () => {
    const t = totalesPorMoto([
      fila('400000.00', '184000.00', 60, 1),
      fila('0.10', '-35000.20', 19, 2),
    ]);
    expect(t.valor_venta).toBe('400000.10');
    expect(t.ingreso_dueno).toBe('148999.80');
    expect(t.galones).toBe('3.00');
    expect(t.minutos).toBe(79);
    expect(t.servicios).toBe(3);
  });

  it('sin motos, todo en cero', () => {
    const t = totalesPorMoto([]);
    expect(t.valor_venta).toBe('0.00');
    expect(t.minutos).toBe(0);
  });
});

describe('accionesLinea', () => {
  const linea = { id: 'l1', estado_transferencia: 'pendiente' as const, valor: '50768.00' };

  it('la secretaria y el administrador transfieren o retienen una línea pendiente de una vigente', () => {
    expect(accionesLinea(linea, 'secretaria', true)).toEqual({ transferir: true, retener: true });
    expect(accionesLinea(linea, 'administrador', true)).toEqual({
      transferir: true,
      retener: true,
    });
  });

  it('otros roles, versiones sin efecto o líneas sin guardar no tienen acciones', () => {
    const ninguna = { transferir: false, retener: false };
    expect(accionesLinea(linea, 'jefe_playa', true)).toEqual(ninguna);
    expect(accionesLinea(linea, undefined, true)).toEqual(ninguna);
    expect(accionesLinea(linea, 'secretaria', false)).toEqual(ninguna);
    expect(accionesLinea({ ...linea, id: null }, 'secretaria', true)).toEqual(ninguna);
  });

  it('una retenida se puede transferir pero no volver a retener; transferidas y no_aplica, nada', () => {
    expect(
      accionesLinea({ ...linea, estado_transferencia: 'retenido' }, 'secretaria', true),
    ).toEqual({ transferir: true, retener: false });
    for (const estado of ['transferido', 'no_aplica'] as const) {
      expect(accionesLinea({ ...linea, estado_transferencia: estado }, 'secretaria', true)).toEqual(
        { transferir: false, retener: false },
      );
    }
  });

  it('un valor de cero o negativo no se transfiere, aunque se pueda retener', () => {
    expect(accionesLinea({ ...linea, valor: '0.00' }, 'secretaria', true)).toEqual({
      transferir: false,
      retener: true,
    });
  });
});

describe('validarAhorro', () => {
  it('acepta pesos enteros con o sin formato y quita los ceros a la izquierda', () => {
    expect(validarAhorro('10000', '41400.00', true)).toEqual({ valor: '10000' });
    expect(validarAhorro('$10.000', '41400.00', true)).toEqual({ valor: '10000' });
    expect(validarAhorro('0', '0.00', true)).toEqual({ valor: '0' });
    expect(validarAhorro('007', '41400.00', true)).toEqual({ valor: '7' });
  });

  it('rechaza vacío, decimales, negativos y texto', () => {
    expect(validarAhorro('', '41400.00', true)).toHaveProperty('error');
    expect(validarAhorro('10,5', '41400.00', true)).toHaveProperty('error');
    expect(validarAhorro('-5', '41400.00', true)).toHaveProperty('error');
    expect(validarAhorro('diez', '41400.00', true)).toHaveProperty('error');
  });

  it('con retención no supera el pago neto (RF-064); sin retención no hay tope', () => {
    expect(validarAhorro('41400', '41400.00', true)).toEqual({ valor: '41400' });
    expect(validarAhorro('41401', '41400.00', true)).toEqual({
      error: 'El ahorro no puede superar el pago neto de hoy',
    });
    expect(validarAhorro('41401', '41400.00', false)).toEqual({ valor: '41401' });
  });
});
