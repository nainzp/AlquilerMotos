// T056 · Formato de montos, fechas, horas y cronómetro.
import { describe, expect, it } from 'vitest';
import {
  formatearCronometro,
  formatearFecha,
  formatearHora,
  formatearMonto,
} from '../src/comun/formato.js';

describe('formatearMonto', () => {
  it.each([
    ['1250000.00', '$1.250.000'],
    ['400000', '$400.000'],
    ['999.49', '$999'],
    ['999.50', '$1.000'],
    ['0', '$0'],
    ['-0.40', '$0'],
    ['-46000.00', '-$46.000'],
    [17500, '$17.500'],
    ['1234567890.5', '$1.234.567.891'],
  ])('%s → %s', (valor, esperado) => {
    expect(formatearMonto(valor)).toBe(esperado);
  });
});

describe('formatearFecha y formatearHora', () => {
  it('una fecha local se muestra tal cual, sin cambio de zona', () => {
    expect(formatearFecha('2026-12-07')).toBe('07/12/2026');
  });

  it('un instante se convierte a America/Bogota (UTC−5)', () => {
    // 2026-12-08 03:30 UTC es todavía el 7 de diciembre en Bogotá.
    expect(formatearFecha('2026-12-08T03:30:00Z')).toBe('07/12/2026');
    expect(formatearHora('2026-12-08T03:30:00Z')).toBe('22:30');
    expect(formatearHora(new Date('2026-12-07T13:05:00Z'))).toBe('08:05');
    expect(formatearHora('2026-12-07T05:00:00Z')).toBe('00:00');
  });
});

describe('formatearCronometro', () => {
  it.each([
    [0, '00:00'],
    [5, '00:05'],
    [135, '02:15'],
    [3599, '59:59'],
    [3600, '1:00:00'],
    [5400.9, '1:30:00'],
    [-135, '-02:15'],
  ])('%s s → %s', (segundos, esperado) => {
    expect(formatearCronometro(segundos)).toBe(esperado);
  });
});
