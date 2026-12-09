// Endpoints registrados en la aplicación, leídos de los metadatos de Nest (pruebas de contrato y de
// permisos).
import type { INestApplication } from '@nestjs/common';
import { RequestMethod } from '@nestjs/common';
import { ModulesContainer } from '@nestjs/core';

/** Controlador o método de controlador (destino de los metadatos de Nest). */
export type Destino = object;

export interface Ruta {
  /** «VERBO /ruta» sin el prefijo /api/v1, por ejemplo «GET /motos/:id». */
  clave: string;
  verbo: string;
  ruta: string;
  controlador: Destino;
  manejador: Destino;
}

export function rutasRegistradas(app: INestApplication): Ruta[] {
  const rutas: Ruta[] = [];
  for (const modulo of app.get(ModulesContainer).values()) {
    for (const envoltura of modulo.controllers.values()) {
      const controlador = envoltura.metatype as Destino & { prototype: Record<string, unknown> };
      const base = String(Reflect.getMetadata('path', controlador) ?? '');
      const proto = controlador.prototype;
      for (const nombre of Object.getOwnPropertyNames(proto)) {
        const manejador = proto[nombre];
        if (nombre === 'constructor' || typeof manejador !== 'function') continue;
        const verbo = Reflect.getMetadata('method', manejador) as RequestMethod | undefined;
        if (verbo === undefined) continue;
        const sub = String(Reflect.getMetadata('path', manejador) ?? '');
        const ruta = `/${[base, sub].filter((p) => p && p !== '/').join('/')}`.replace(/\/+/g, '/');
        rutas.push({
          clave: `${RequestMethod[verbo]} ${ruta}`,
          verbo: RequestMethod[verbo],
          ruta,
          controlador,
          manejador,
        });
      }
    }
  }
  return rutas;
}
