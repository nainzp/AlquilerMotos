// T046 · Política de contraseñas (RNF-13): largo mínimo y lista de comunes (bloque local + SecLists).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ContrasenasService } from '../../src/modulos/auth/contrasenas.service.js';

const servicio = new ContrasenasService();
const codigo = (clave: string) => {
  try {
    servicio.validarNueva(clave);
    return 'ok';
  } catch (error) {
    return (error as { codigo?: string }).codigo;
  }
};

describe('política de contraseñas', () => {
  it('la lista incluye las 10.000 de SecLists y el bloque local', () => {
    const lista = readFileSync(
      new URL('../../src/modulos/auth/contrasenas-comunes.txt', import.meta.url),
      'utf8',
    )
      .split(/\r?\n/)
      .filter((l) => l && !l.startsWith('#'));
    expect(lista.length).toBeGreaterThan(10_000);
    expect(new Set(lista).size).toBe(lista.length);
  });

  it('rechaza las comunes de 10 o más caracteres, sin distinguir mayúsculas', () => {
    // De SecLists.
    expect(codigo('basketball')).toBe('CONTRASENA_DEBIL');
    expect(codigo('QwertyUiop')).toBe('CONTRASENA_DEBIL');
    // Del bloque local: el negocio, la flota y los roles.
    expect(codigo('MalibuSky2026')).toBe('CONTRASENA_DEBIL');
    expect(codigo('MissNataly2')).toBe('CONTRASENA_DEBIL');
    expect(codigo('Secretaria123')).toBe('CONTRASENA_DEBIL');
    expect(codigo('Contraseña123')).toBe('CONTRASENA_DEBIL');
  });

  it('rechaza las cortas y acepta una contraseña larga que no está en la lista', () => {
    expect(codigo('Abc12345!')).toBe('CONTRASENA_DEBIL');
    expect(codigo('Playa-Escorpion-Atardecer-7')).toBe('ok');
  });
});
