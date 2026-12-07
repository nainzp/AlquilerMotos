// T046 · Contraseñas y PIN con Argon2id (RNF-13): m = 19 MiB, t = 2, p = 1. Rechaza contraseñas de
// menos de 10 caracteres o presentes en la lista de comunes.
import { readFileSync } from 'node:fs';
import { Injectable } from '@nestjs/common';
import argon2 from 'argon2';
import { ErrorNegocio } from '../../comun/errores.js';

export const OPCIONES_ARGON2 = {
  type: argon2.argon2id,
  memoryCost: 19 * 1024,
  timeCost: 2,
  parallelism: 1,
} as const;

export const LARGO_MINIMO = 10;

function leerComunes(): ReadonlySet<string> {
  const texto = readFileSync(new URL('./contrasenas-comunes.txt', import.meta.url), 'utf8');
  return new Set(
    texto
      .split(/\r?\n/)
      .map((l) => l.trim().toLowerCase())
      .filter((l) => l && !l.startsWith('#')),
  );
}

@Injectable()
export class ContrasenasService {
  private readonly comunes = leerComunes();
  /** Hash de referencia para igualar el tiempo de respuesta cuando el usuario no existe. */
  private readonly hashFicticio = argon2.hash(
    'contraseña-ficticia-para-igualar-tiempos',
    OPCIONES_ARGON2,
  );

  hash(clave: string): Promise<string> {
    return argon2.hash(clave, OPCIONES_ARGON2);
  }

  /** Verifica la clave; sin hash (usuario inexistente) verifica contra uno ficticio y devuelve false. */
  async verificar(hash: string | null | undefined, clave: string): Promise<boolean> {
    if (!hash) {
      await argon2.verify(await this.hashFicticio, clave).catch(() => false);
      return false;
    }
    return argon2.verify(hash, clave).catch(() => false);
  }

  /** Lanza 422 `CONTRASENA_DEBIL` si la contraseña nueva no cumple la política. */
  validarNueva(clave: string): void {
    if (clave.length < LARGO_MINIMO) {
      throw new ErrorNegocio(
        422,
        'CONTRASENA_DEBIL',
        `La contraseña debe tener al menos ${LARGO_MINIMO} caracteres`,
      );
    }
    if (this.comunes.has(clave.toLowerCase())) {
      throw new ErrorNegocio(
        422,
        'CONTRASENA_DEBIL',
        'La contraseña es demasiado común; elija otra',
      );
    }
  }
}
