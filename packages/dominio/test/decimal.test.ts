// T024 · Aritmética decimal del motor (RN-20).
import { describe, expect, it } from 'vitest';
import {
  Decimal,
  EntradaInvalida,
  R,
  aGalones,
  aMonto,
  aPct,
  aTexto,
  porcentaje,
} from '../src/index.js';

describe('R(x): redondeo al peso entero con las mitades alejándose de cero', () => {
  it.each([
    ['0.5', '1'],
    ['-0.5', '-1'],
    ['1234.49', '1234'],
    ['1234.5', '1235'],
    ['-1234.5', '-1235'],
    ['0.49', '0'],
  ])('R(%s) = %s', (x, esperado) => {
    expect(R(new Decimal(x)).toString()).toBe(esperado);
  });
});

describe('porcentaje', () => {
  it('redondea cada resultado porcentual al peso', () => {
    expect(aTexto(porcentaje(aMonto('672000'), aPct('20')))).toBe('134400.00');
    expect(aTexto(porcentaje(aMonto('67520'), aPct('10')))).toBe('6752.00');
    expect(aTexto(porcentaje(aMonto('5'), aPct('10')))).toBe('1.00'); // 0,5 → 1
  });
});

describe('conversiones', () => {
  it('aMonto acepta texto decimal y Decimal', () => {
    expect(aTexto(aMonto('120000'))).toBe('120000.00');
    expect(aTexto(aMonto('-46500.5'))).toBe('-46500.50');
    expect(aTexto(aMonto(new Decimal('17500')))).toBe('17500.00');
  });

  it.each(['', 'abc', '1,5', '1e5', ' 10', '10.123'])('aMonto rechaza «%s»', (texto) => {
    expect(() => aMonto(texto)).toThrow(EntradaInvalida);
  });

  it('aMonto rechaza un Decimal no finito o con más de dos decimales', () => {
    expect(() => aMonto(new Decimal(Infinity))).toThrow(EntradaInvalida);
    expect(() => aMonto(new Decimal('1.001'))).toThrow(EntradaInvalida);
  });

  it('aPct exige un valor entre 0 y 100', () => {
    expect(aPct('25').toString()).toBe('25');
    expect(() => aPct('100.01')).toThrow(EntradaInvalida);
    expect(() => aPct('-1')).toThrow(EntradaInvalida);
  });

  it('aGalones exige un valor no negativo con hasta dos decimales', () => {
    expect(aGalones('8').toString()).toBe('8');
    expect(aGalones(new Decimal('18.5')).toString()).toBe('18.5');
    expect(() => aGalones('-1')).toThrow(EntradaInvalida);
    expect(() => aGalones('1.234')).toThrow(EntradaInvalida);
  });

  it('EntradaInvalida dice el campo', () => {
    try {
      aMonto('x', 'valorPlan');
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(EntradaInvalida);
      expect((error as EntradaInvalida).campo).toBe('valorPlan');
      expect((error as Error).message).toContain('valorPlan');
    }
  });
});
