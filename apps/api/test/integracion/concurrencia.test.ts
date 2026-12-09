// T086 · Concurrencia (CP-10, RNF-06): dos salidas simultáneas de la misma moto y versiones viejas.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cargarSemillas, type Entorno, levantarEntorno } from '../apoyo/entorno.js';
import { abrirJornada, type Flota, medio, planes, prepararFlota } from '../apoyo/operacion.js';

let e: Entorno;
let f: Flota;
let efectivo: number;
let de15: number;

beforeAll(async () => {
  e = await levantarEntorno();
  await cargarSemillas(e);
  f = await prepararFlota(e, 1);
  efectivo = await medio(e, 'efectivo');
  de15 = (await planes(e)).de15;
  await abrirJornada(e, f);
}, 180_000);

afterAll(async () => {
  await e?.cerrar();
});

async function pagado(): Promise<{ id: string; version: number }> {
  const v = await e
    .http()
    .post('/api/v1/servicios')
    .set(f.jefe.auth)
    .send({ id: randomUUID(), moto_id: f.motos[0]!.id, plan_tarifa_id: de15 });
  await e.http().post('/api/v1/pagos').set(f.jefe.auth).send({
    id: randomUUID(),
    servicio_id: v.body.id,
    concepto: 'plan',
    medio_pago_id: efectivo,
    valor: '120000',
  });
  const s = await e.http().get(`/api/v1/servicios/${v.body.id}`).set(f.jefe.auth);
  return { id: s.body.id, version: s.body.version };
}

describe('concurrencia (CP-10, RNF-06)', () => {
  it('dos salidas simultáneas de la misma moto: una se aplica y la otra responde 409', async () => {
    const [a, b] = [await pagado(), await pagado()];
    const respuestas = await Promise.all([
      e
        .http()
        .post(`/api/v1/servicios/${a.id}/salida`)
        .set(f.jefe.auth)
        .send({ version: a.version }),
      e
        .http()
        .post(`/api/v1/servicios/${b.id}/salida`)
        .set(f.planillero.auth)
        .send({ version: b.version }),
    ]);
    expect(respuestas.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(respuestas.find((r) => r.status === 409)!.body.codigo).toBe('MOTO_NO_DISPONIBLE');
    const { rows } = await e.db.query(
      `SELECT count(*)::int AS n FROM alquiler.servicio WHERE estado = 'en_agua'`,
    );
    expect(rows[0].n).toBe(1);
    const enAgua = respuestas.find((r) => r.status === 200)!.body;
    await e
      .http()
      .post(`/api/v1/servicios/${enAgua.id}/llegada`)
      .set(f.jefe.auth)
      .send({ version: enAgua.version });
  });

  it('el mismo servicio marcado desde dos dispositivos con la misma versión: uno gana', async () => {
    const s = await pagado();
    const respuestas = await Promise.all([
      e
        .http()
        .post(`/api/v1/servicios/${s.id}/salida`)
        .set(f.jefe.auth)
        .send({ version: s.version }),
      e
        .http()
        .post(`/api/v1/servicios/${s.id}/salida`)
        .set(f.planillero.auth)
        .send({ version: s.version }),
    ]);
    expect(respuestas.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(respuestas.find((r) => r.status === 409)!.body.codigo).toBe('VERSION_DESACTUALIZADA');
    const enAgua = respuestas.find((r) => r.status === 200)!.body;
    await e
      .http()
      .post(`/api/v1/servicios/${enAgua.id}/llegada`)
      .set(f.jefe.auth)
      .send({ version: enAgua.version });
  });

  it('una actualización con versión vieja responde VERSION_DESACTUALIZADA', async () => {
    const s = await pagado();
    const r = await e
      .http()
      .patch(`/api/v1/servicios/${s.id}`)
      .set(f.jefe.auth)
      .send({ version: s.version - 1, minutos_adicionales: 5 });
    expect(r.status).toBe(409);
    expect(r.body.codigo).toBe('VERSION_DESACTUALIZADA');
  });
});
