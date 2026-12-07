// T053 · Prueba de contrato: recorre los endpoints registrados, exige que cada uno declare su esquema
// de respuesta (@Respuesta) y su regla de acceso, llama a cada uno con un rol permitido y valida la
// respuesta real contra el esquema. Un endpoint nuevo sin ejemplo aquí hace fallar la prueba: se vuelve
// a correr al cerrar cada historia (plan.md, apps/api/test/contrato/).
import { createHash } from 'node:crypto';
import { RequestMethod } from '@nestjs/common';
import { ModulesContainer } from '@nestjs/core';
import type { Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { SinContenido } from '@malibu/contratos';
import {
  METADATO_PERMISO,
  METADATO_PUBLICO,
  METADATO_SOLO_SESION,
} from '../../src/comun/permisos.js';
import { ESQUEMA_RESPUESTA } from '../../src/comun/respuesta.decorator.js';
import { crearUsuario, type Entorno, ingresar, levantarEntorno } from '../apoyo/entorno.js';

/** Controlador o método de controlador (destino de los metadatos de Nest). */
type Destino = object;

interface Ruta {
  clave: string;
  controlador: Destino;
  manejador: Destino;
}

/** Endpoints registrados en la aplicación, como «VERBO /ruta» sin el prefijo /api/v1. */
function rutasRegistradas(entorno: Entorno): Ruta[] {
  const rutas: Ruta[] = [];
  for (const modulo of entorno.app.get(ModulesContainer).values()) {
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
        rutas.push({ clave: `${RequestMethod[verbo]} ${ruta}`, controlador, manejador });
      }
    }
  }
  return rutas;
}

let e: Entorno;
const JPEG = new Uint8Array([
  0xff,
  0xd8,
  0xff,
  0xe0,
  0x00,
  0x10,
  0x4a,
  0x46,
  0x49,
  0x46,
  0x00,
  0x01,
  ...Array(64).fill(3),
]);

/** Llamada de ejemplo de cada endpoint con un rol permitido. */
const EJEMPLOS: Record<string, () => Promise<Response>> = {
  'GET /salud': () => e.http().get('/api/v1/salud'),
  'POST /auth/ingresar': async () => {
    const u = await crearUsuario(e.db, 'secretaria');
    return e.http().post('/api/v1/auth/ingresar').send({ usuario: u.usuario, contrasena: u.clave });
  },
  'POST /auth/renovar': async () => {
    const { cookie } = await ingresar(e, await crearUsuario(e.db, 'jefe_playa'));
    return e.http().post('/api/v1/auth/renovar').set('Cookie', cookie);
  },
  'POST /auth/salir': async () => {
    const { token } = await ingresar(e, await crearUsuario(e.db, 'vendedor'));
    return e.http().post('/api/v1/auth/salir').set('Authorization', `Bearer ${token}`);
  },
  'POST /auth/cambiar-clave': async () => {
    const u = await crearUsuario(e.db, 'planillero');
    const { token } = await ingresar(e, u);
    return e
      .http()
      .post('/api/v1/auth/cambiar-clave')
      .set('Authorization', `Bearer ${token}`)
      .send({ actual: u.clave, nueva: 'Otra-clave-segura-9' });
  },
  'GET /auth/yo': async () => {
    const { token } = await ingresar(e, await crearUsuario(e.db, 'dueno'));
    return e.http().get('/api/v1/auth/yo').set('Authorization', `Bearer ${token}`);
  },
  'POST /archivos/solicitud': async () => (await archivoSolicitado()).respuesta,
  'POST /archivos/:id/confirmar': async () => {
    const { auth, respuesta } = await archivoSolicitado();
    e.almacen.subir(respuesta.body.url_put, JPEG);
    return e.http().post(`/api/v1/archivos/${respuesta.body.archivo_id}/confirmar`).set(auth);
  },
  'GET /archivos/:id/url': async () => {
    const { auth, respuesta } = await archivoSolicitado();
    e.almacen.subir(respuesta.body.url_put, JPEG);
    await e.http().post(`/api/v1/archivos/${respuesta.body.archivo_id}/confirmar`).set(auth);
    return e.http().get(`/api/v1/archivos/${respuesta.body.archivo_id}/url`).set(auth);
  },
};

async function archivoSolicitado() {
  const { token } = await ingresar(e, await crearUsuario(e.db, 'jefe_playa'));
  const auth = { Authorization: `Bearer ${token}` };
  const respuesta = await e
    .http()
    .post('/api/v1/archivos/solicitud')
    .set(auth)
    .send({
      tipo: 'recibo_tanqueo',
      mime: 'image/jpeg',
      tamano_bytes: JPEG.byteLength,
      sha256: createHash('sha256').update(JPEG).digest('hex'),
    });
  return { auth, respuesta };
}

beforeAll(async () => {
  e = await levantarEntorno();
}, 180_000);

afterAll(async () => {
  await e?.cerrar();
});

describe('contrato de los endpoints', () => {
  it('cada endpoint declara su esquema de respuesta y su regla de acceso', () => {
    const rutas = rutasRegistradas(e);
    expect(rutas.length).toBeGreaterThan(0);
    const sinEsquema = rutas
      .filter((r) => !Reflect.getMetadata(ESQUEMA_RESPUESTA, r.manejador))
      .map((r) => r.clave);
    expect(sinEsquema, 'Endpoints sin @Respuesta').toEqual([]);
    const sinAcceso = rutas
      .filter((r) =>
        [METADATO_PUBLICO, METADATO_SOLO_SESION, METADATO_PERMISO].every(
          (m) => !Reflect.getMetadata(m, r.manejador) && !Reflect.getMetadata(m, r.controlador),
        ),
      )
      .map((r) => r.clave);
    expect(sinAcceso, 'Endpoints sin @Publico, @SoloSesion ni @Permiso').toEqual([]);
  });

  it('cada endpoint tiene una llamada de ejemplo en esta prueba', () => {
    const faltan = rutasRegistradas(e)
      .map((r) => r.clave)
      .filter((c) => !EJEMPLOS[c]);
    expect(faltan, 'Agregue un ejemplo en EJEMPLOS').toEqual([]);
  });

  it('la respuesta real de cada endpoint cumple su esquema', async () => {
    for (const ruta of rutasRegistradas(e)) {
      const respuesta = await EJEMPLOS[ruta.clave]!();
      const esquema = Reflect.getMetadata(ESQUEMA_RESPUESTA, ruta.manejador) as z.ZodType;
      expect(respuesta.status, `${ruta.clave}: ${JSON.stringify(respuesta.body)}`).toBeLessThan(
        300,
      );
      expect(respuesta.headers['x-servidor-en'], ruta.clave).toBeDefined();
      if (esquema === SinContenido) {
        expect(respuesta.status, ruta.clave).toBe(204);
        expect(respuesta.text, ruta.clave).toBe('');
        continue;
      }
      const resultado = esquema.safeParse(respuesta.body);
      expect(resultado.success, `${ruta.clave}: ${JSON.stringify(resultado.error?.issues)}`).toBe(
        true,
      );
    }
  });
});
