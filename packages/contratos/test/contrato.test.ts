// Contrato de alquiler: firma dibujada, personas y texto editable.
import { describe, expect, it } from 'vitest';
import {
  AcompananteContrato,
  Firma,
  MAXIMO_PUNTOS_FIRMA,
  PlantillaEntrada,
  POR_DEFINIR,
  TitularContrato,
  trazosASvg,
} from '../src/index.js';

const firma = [Array.from({ length: 8 }, (_, i) => [i, i] as [number, number])];
const titular = {
  nombre: 'Laura Prueba',
  tipo_documento: 'CC',
  numero_documento: '1020304050',
  celular: '3001234567',
  firma,
};

describe('firma', () => {
  it('rechaza el toque accidental, lo que se sale del recuadro y el exceso de puntos', () => {
    expect(Firma.safeParse(firma).success).toBe(true);
    expect(Firma.safeParse([]).success).toBe(false);
    expect(Firma.safeParse([[[1, 1]]]).success).toBe(false);
    expect(Firma.safeParse([[...firma[0]!, [601, 0]]]).success).toBe(false);
    const largo = Array.from({ length: MAXIMO_PUNTOS_FIRMA }, () => [1, 1]);
    expect(Firma.safeParse([largo, [[1, 1]]]).success).toBe(false);
  });

  it('se dibuja solo con números', () => {
    expect(
      trazosASvg([
        [
          [1, 2],
          [3, 4],
        ],
        [[5, 6]],
      ]),
    ).toBe('M1 2L3 4M5 6L5 6');
  });
});

describe('personas', () => {
  it('quien contrata es mayor de edad: no usa tarjeta de identidad', () => {
    expect(TitularContrato.safeParse(titular).success).toBe(true);
    expect(TitularContrato.safeParse({ ...titular, tipo_documento: 'TI' }).success).toBe(false);
  });

  it('el acompañante menor puede ir sin firma; el adulto no', () => {
    const a = { nombre: 'Pedro Prueba', tipo_documento: 'TI', numero_documento: '12345' };
    expect(AcompananteContrato.safeParse({ ...a, edad: 17 }).success).toBe(true);
    expect(AcompananteContrato.safeParse({ ...a, edad: 18 }).success).toBe(false);
    expect(AcompananteContrato.safeParse({ ...a, edad: 18, firma }).success).toBe(true);
  });
});

describe('texto del contrato', () => {
  it('admite párrafos y reconoce lo que falta por definir', () => {
    const p = { id: 1, titulo: 'Contrato', clausulas: 'Uno.\n\nDos.', declaracion: 'Acepto.' };
    expect(PlantillaEntrada.safeParse({ ...p, instrucciones: '¿Recibió?' }).success).toBe(true);
    expect(PlantillaEntrada.safeParse({ ...p, instrucciones: ' ' }).success).toBe(false);
    expect(POR_DEFINIR.exec('Multa de [VALOR POR DEFINIR]')?.[0]).toBe('[VALOR POR DEFINIR]');
  });
});
