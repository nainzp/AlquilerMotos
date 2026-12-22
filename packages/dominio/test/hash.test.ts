// T025 · JSON canónico (RFC 8785) y huella SHA-256 (D-5).
import { describe, expect, it } from 'vitest';
import { Decimal, canonico, huella } from '../src/index.js';

describe('JSON canónico RFC 8785', () => {
  it('ordena las claves, quita espacios y omite los indefinidos', () => {
    expect(canonico({ b: 1, a: [true, null, 'x'], c: undefined })).toBe(
      '{"a":[true,null,"x"],"b":1}',
    );
  });

  it('ordena por unidades de código UTF-16 y escapa como JSON', () => {
    expect(canonico({ é: 1, z: 2, A: 'comilla " y \n' })).toBe(
      '{"A":"comilla \\" y \\n","z":2,"é":1}',
    );
  });

  it('serializa los Decimal como texto con dos decimales (montos)', () => {
    expect(canonico({ valor: new Decimal('46000') })).toBe('{"valor":"46000.00"}');
  });

  it('serializa Date como ISO-8601 y rechaza Date inválida', () => {
    expect(canonico({ en: new Date('2026-12-19T10:30:00.000Z') })).toBe(
      '{"en":"2026-12-19T10:30:00.000Z"}',
    );
    expect(() => canonico(new Date('invalida'))).toThrow(TypeError);
  });

  it('serializa los números como ECMAScript', () => {
    expect(canonico([1, 1.5, -0, 1e21])).toBe('[1,1.5,0,1e+21]');
  });

  it('rechaza valores que JSON no representa', () => {
    expect(() => canonico(Number.NaN)).toThrow(TypeError);
    expect(() => canonico(() => 1)).toThrow(TypeError);
    expect(() => canonico(10n)).toThrow(TypeError);
    expect(() => canonico(undefined)).toThrow(TypeError);
  });
});

describe('huella SHA-256', () => {
  it('es determinista e independiente del orden de las claves', () => {
    const a = huella({
      moto: 'ESC2',
      valores: { venta: new Decimal('672000'), empresa: new Decimal('134400') },
    });
    const b = huella({
      valores: { empresa: new Decimal('134400'), venta: new Decimal('672000') },
      moto: 'ESC2',
    });
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(huella({ moto: 'ESC2' })).not.toBe(a);
  });

  it('coincide con el SHA-256 conocido de un texto', () => {
    // sha256('"abc"') — la huella se calcula sobre el JSON canónico.
    expect(huella('abc')).toBe('6cc43f858fbb763301637b5af970e2a46b46f461f27e5a0f41e009c59b827b25');
  });
});
