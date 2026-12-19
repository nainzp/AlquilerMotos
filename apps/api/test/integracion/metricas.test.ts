// T174 · `GET /metricas` (RNF-19): protegido con su token, con latencia y errores por plantilla de ruta.
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Entorno, levantarEntorno, TOKEN_METRICAS } from '../apoyo/entorno.js';

let e: Entorno;

beforeAll(async () => {
  e = await levantarEntorno();
}, 180_000);

afterAll(async () => {
  await e?.cerrar();
});

const metricas = (token?: string) => {
  const peticion = e.http().get('/api/v1/metricas');
  return token ? peticion.set('Authorization', `Bearer ${token}`) : peticion;
};

describe('métricas', () => {
  it('exige el token del recolector', async () => {
    expect((await metricas()).status).toBe(401);
    expect((await metricas('otro-token-cualquiera-de-prueba')).status).toBe(401);
  });

  it('mide la latencia por plantilla de ruta, no por URL', async () => {
    await e.http().get('/api/v1/salud');
    await e.http().get('/api/v1/motos/00000000-0000-4000-8000-000000000000');
    await e.http().get('/api/v1/no-existe');
    const r = await metricas(TOKEN_METRICAS);
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toContain('text/plain');
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.text).toMatch(
      /malibu_http_peticiones_duracion_segundos_count\{metodo="GET",ruta="\/api\/v1\/salud",codigo="200"\} \d+/,
    );
    expect(r.text).toContain('ruta="/api/v1/motos/:id",codigo="401"');
    expect(r.text).toContain('ruta="sin_ruta",codigo="404"');
    expect(r.text).not.toContain('00000000-0000-4000-8000-000000000000');
    expect(r.text).toContain('malibu_http_peticiones_errores_total');
    expect(r.text).toContain('malibu_process_cpu_seconds_total');
  });

  it('sin token configurado, el endpoint no existe', async () => {
    const otra = await e.otraApp({ METRICAS_TOKEN: '' });
    const r = await request(otra.getHttpServer())
      .get('/api/v1/metricas')
      .set('Authorization', 'Bearer x');
    expect(r.status).toBe(404);
  });
});
