// T048 · Archivos contra un servidor S3 real (SeaweedFS, el mismo de infra/docker-compose.yml):
// la URL firmada sirve para subir desde el navegador, la confirmación verifica el objeto real y el
// bucket no admite acceso anónimo. El resto de los casos de archivos usa el almacén en memoria.
import { createHash } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { GenericContainer, type StartedTestContainer, Wait } from 'testcontainers';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SolicitudArchivoRespuesta, UrlArchivoRespuesta } from '@malibu/contratos';
import { leerConfiguracion } from '../../src/config.js';
import { AlmacenS3 } from '../../src/infra/almacen.js';
import { crearUsuario, type Entorno, ingresar, levantarEntorno } from '../apoyo/entorno.js';

const ORIGEN = 'http://localhost:5173';
const S3 = {
  S3_ACCESO: 'acceso-prueba',
  S3_SECRETO: 'secreto-de-prueba-s3',
  S3_BUCKET: 'archivos',
};

// Mismo arranque que el servicio seaweedfs de infra/docker-compose.yml.
const ARRANQUE = `printf '{"identities":[{"name":"api","credentials":[{"accessKey":"%s","secretKey":"%s"}],"actions":["Admin","Read","Write","List","Tagging"]}]}' "$S3_ACCESO" "$S3_SECRETO" > /tmp/s3.json && exec weed mini -dir=/data -s3.config=/tmp/s3.json -bucket="$S3_BUCKET" -s3.allowedOrigins="$ORIGEN_APP" -master.telemetry=false -webdav=false -admin.ui=false -s3.port.iceberg=0 -s3.port.lance=0`;

let e: Entorno;
let s3: StartedTestContainer;
let app: INestApplication;
let endpoint: string;
let auth: Record<string, string>;

beforeAll(async () => {
  [e, s3] = await Promise.all([
    levantarEntorno(),
    new GenericContainer('chrislusf/seaweedfs:4.56')
      .withEntrypoint(['/bin/sh', '-c'])
      .withCommand([ARRANQUE])
      .withEnvironment({ ...S3, ORIGEN_APP: ORIGEN })
      .withExposedPorts(8333)
      .withWaitStrategy(Wait.forHttp('/healthz', 8333))
      .start(),
  ]);
  endpoint = `http://${s3.getHost()}:${s3.getMappedPort(8333)}`;
  app = await e.otraApp({ ...S3, S3_ENDPOINT: endpoint, ORIGEN_APP: ORIGEN }, {});
  const u = await crearUsuario(e.db, 'jefe_playa');
  // Cada aplicación firma con su propia clave JWT: se ingresa en la que usa SeaweedFS.
  const { token } = await ingresar({ http: () => request(app.getHttpServer()) }, u);
  auth = { Authorization: `Bearer ${token}` };
}, 240_000);

afterAll(async () => {
  await e?.cerrar();
  await s3?.stop();
});

const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
const JPEG = new Uint8Array(512);
JPEG.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);

async function solicitar(contenido: Uint8Array) {
  const r = await request(app.getHttpServer())
    .post('/api/v1/archivos/solicitud')
    .set(auth)
    .send({
      tipo: 'foto_novedad',
      mime: 'image/jpeg',
      tamano_bytes: contenido.byteLength,
      sha256: sha(contenido),
    });
  expect(r.status).toBe(201);
  return SolicitudArchivoRespuesta.parse(r.body);
}

/** PUT como lo hace la PWA: con las cabeceras firmadas y el origen de la aplicación. */
function subir(s: SolicitudArchivoRespuesta, contenido: Uint8Array) {
  return fetch(s.url_put, {
    method: 'PUT',
    body: contenido,
    headers: { ...s.cabeceras, Origin: ORIGEN },
  });
}

describe('archivos con S3 real (SeaweedFS)', () => {
  it('sube con la URL firmada, confirma contra el objeto real y lo lee con la URL de lectura', async () => {
    const s = await solicitar(JPEG);
    const put = await subir(s, JPEG);
    expect(put.status).toBe(200);
    expect(put.headers.get('access-control-allow-origin')).toBe(ORIGEN);

    const c = await request(app.getHttpServer())
      .post(`/api/v1/archivos/${s.archivo_id}/confirmar`)
      .set(auth);
    expect(c.status).toBe(200);

    const l = await request(app.getHttpServer())
      .get(`/api/v1/archivos/${s.archivo_id}/url`)
      .set(auth);
    const get = await fetch(UrlArchivoRespuesta.parse(l.body).url_get);
    expect(get.status).toBe(200);
    expect(sha(new Uint8Array(await get.arrayBuffer()))).toBe(sha(JPEG));
  });

  it('la URL firmada no admite otro Content-Type ni sirve sin firma', async () => {
    const s = await solicitar(JPEG);
    const otroTipo = await fetch(s.url_put, {
      method: 'PUT',
      body: JPEG,
      headers: { 'Content-Type': 'image/png' },
    });
    expect(otroTipo.status).toBe(403);
    const sinFirma = s.url_put.split('?')[0]!;
    expect((await fetch(sinFirma, { method: 'PUT', body: JPEG })).status).toBe(403);
    expect((await fetch(sinFirma)).status).toBe(403);
    expect((await fetch(`${endpoint}/${S3.S3_BUCKET}`)).status).toBe(403);
  });

  it('CORS solo para el origen de la aplicación', async () => {
    const s = await solicitar(JPEG);
    const preflight = (origen: string) =>
      fetch(s.url_put, {
        method: 'OPTIONS',
        headers: {
          Origin: origen,
          'Access-Control-Request-Method': 'PUT',
          'Access-Control-Request-Headers': 'content-type',
        },
      });
    expect((await preflight(ORIGEN)).headers.get('access-control-allow-origin')).toBe(ORIGEN);
    const ajeno = await preflight('https://intruso.example');
    expect(ajeno.headers.get('access-control-allow-origin')).not.toBe('https://intruso.example');
  });

  it('borra del bucket el objeto que no es lo que se declaró', async () => {
    const texto = new TextEncoder().encode('esto no es una imagen '.repeat(20));
    const s = await solicitar(texto);
    expect((await subir(s, texto)).status).toBe(200);
    const c = await request(app.getHttpServer())
      .post(`/api/v1/archivos/${s.archivo_id}/confirmar`)
      .set(auth);
    expect(c.status).toBe(422);
    expect(c.body.codigo).toBe('ARCHIVO_INVALIDO');

    const directo = AlmacenS3.desdeConfiguracion(
      leerConfiguracion({
        DATABASE_URL: 'postgres://x',
        JWT_CLAVE: 'k'.repeat(32),
        ...S3,
        S3_ENDPOINT: endpoint,
      }),
    );
    const clave = new URL(s.url_put).pathname.replace(`/${S3.S3_BUCKET}/`, '');
    expect(await directo.leer(clave)).toBeNull();
  });
});
