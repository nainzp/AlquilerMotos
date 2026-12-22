// T025 · Serialización JSON canónica (RFC 8785) y huella SHA-256 en hexadecimal (D-5).
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { Decimal as DecimalBase } from 'decimal.js';
import { aTexto } from './decimal.js';

/**
 * JSON canónico según RFC 8785: claves ordenadas por unidades de código UTF-16, sin espacios, cadenas y
 * números serializados como ECMAScript. Los Decimal se escriben como texto con dos decimales (montos).
 * Las propiedades con valor `undefined` se omiten, igual que en JSON.
 */
export function canonico(valor: unknown): string {
  if (valor === null) return 'null';
  if (DecimalBase.isDecimal(valor)) return JSON.stringify(aTexto(valor));
  if (valor instanceof Date) {
    if (Number.isNaN(valor.getTime())) throw new TypeError('JSON canónico: fecha inválida');
    return JSON.stringify(valor.toISOString());
  }
  switch (typeof valor) {
    case 'boolean':
      return valor ? 'true' : 'false';
    case 'string':
      return JSON.stringify(valor);
    case 'number':
      if (!Number.isFinite(valor)) throw new TypeError('JSON canónico: número no finito');
      return JSON.stringify(valor);
    case 'object': {
      if (Array.isArray(valor)) return `[${valor.map(canonico).join(',')}]`;
      const objeto = valor as Record<string, unknown>;
      const pares = Object.keys(objeto)
        .filter((clave) => objeto[clave] !== undefined)
        .sort()
        .map((clave) => `${JSON.stringify(clave)}:${canonico(objeto[clave])}`);
      return `{${pares.join(',')}}`;
    }
    default:
      throw new TypeError(`JSON canónico: tipo no representable (${typeof valor})`);
  }
}

/** SHA-256 en hexadecimal (64 caracteres) del JSON canónico del valor. */
export function huella(valor: unknown): string {
  return bytesToHex(sha256(utf8ToBytes(canonico(valor))));
}
