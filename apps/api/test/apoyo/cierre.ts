// Datos de las pruebas de la historia 5 (caja y cierre): la jornada del ejemplo 3 del SRS (5.8):
// ESCORPION II con tres servicios (60; 15; 15 + 4 de exceso), 8 galones aprobados, otros $10.000 y
// almuerzo $15.000 en efectivo, dron de $300.000 en efectivo y precio real de $16.500. Pagos: el
// servicio 1 con $250.000 en efectivo y $150.000 por Nequi; el 2 por datáfono; el 3 en efectivo.
import { randomUUID } from 'node:crypto';
import type { Response } from 'supertest';
import { expect } from 'vitest';
import { CLAVE_PRUEBA, type Entorno } from './entorno.js';
import { type Flota, medio, type Planes, type Sesion, subirArchivo } from './operacion.js';

export interface Medios {
  efectivo: number;
  nequi: number;
  datafono: number;
}

export async function medios(e: Entorno): Promise<Medios> {
  return {
    efectivo: await medio(e, 'efectivo'),
    nequi: await medio(e, 'nequi'),
    datafono: await medio(e, 'datafono'),
  };
}

const MIN = 60_000;

/** Vende, cobra con los pagos dados, sale y llega. Con `exceso`, 4 minutos de exceso en efectivo. */
export async function servicio(
  e: Entorno,
  f: Flota,
  m: Medios,
  plan: number,
  pagos: [number, string][],
  exceso = false,
): Promise<string> {
  const http = () => e.http();
  const v = await http()
    .post('/api/v1/servicios')
    .set(f.jefe.auth)
    .send({ id: randomUUID(), moto_id: f.motos[0]!.id, plan_tarifa_id: plan });
  expect(v.status, JSON.stringify(v.body)).toBe(201);
  const pagar = (medioId: number, valor: string, concepto = 'plan') =>
    http()
      .post('/api/v1/pagos')
      .set(f.jefe.auth)
      .send({
        id: randomUUID(),
        servicio_id: v.body.id,
        concepto,
        medio_pago_id: medioId,
        valor,
        ...(medioId === m.efectivo ? {} : { referencia: `REF-${randomUUID().slice(0, 8)}` }),
      });
  for (const [medioId, valor] of pagos) {
    const r = await pagar(medioId, valor);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
  }
  const { version } = (await http().get(`/api/v1/servicios/${v.body.id}`).set(f.jefe.auth)).body;
  const llegada = new Date(Date.now() - 5_000).toISOString();
  const salidaEn = new Date(Date.parse(llegada) - (18 * MIN + 5_000)).toISOString();
  const sal = await http()
    .post(`/api/v1/servicios/${v.body.id}/salida`)
    .set(f.jefe.auth)
    .send(exceso ? { version, salida_en: salidaEn, hora_origen: 'dispositivo' } : { version });
  expect(sal.status).toBe(200);
  const lle = await http()
    .post(`/api/v1/servicios/${v.body.id}/llegada`)
    .set(f.jefe.auth)
    .send(
      exceso
        ? { version: sal.body.version, llegada_en: llegada, hora_origen: 'dispositivo' }
        : { version: sal.body.version },
    );
  expect(lle.status).toBe(200);
  if (exceso) {
    expect(lle.body.minutos_exceso).toBe(4);
    expect((await pagar(m.efectivo, lle.body.saldo, 'exceso')).status).toBe(201);
  }
  return v.body.id as string;
}

export async function tanqueo(e: Entorno, f: Flota, galones: string): Promise<string> {
  const t = await e
    .http()
    .post('/api/v1/tanqueos')
    .set(f.planillero.auth)
    .send({ id: randomUUID(), moto_id: f.motos[0]!.id, galones });
  expect(t.status).toBe(201);
  const a = await e.http().post(`/api/v1/tanqueos/${t.body.id}/aprobar`).set(f.jefe.auth);
  expect(a.status).toBe(200);
  return t.body.id as string;
}

/** Siembra el ejemplo 3 en la jornada abierta. */
export async function sembrarEjemplo3(
  e: Entorno,
  f: Flota,
  p: Planes,
  m: Medios,
  sec: Sesion,
  jornadaId: string,
): Promise<{ tanqueoId: string }> {
  // El de exceso primero: sus horas de dispositivo quedan antes de las salidas con hora del servidor.
  await servicio(e, f, m, p.de15, [[m.efectivo, '120000']], true);
  await servicio(e, f, m, p.de60, [
    [m.efectivo, '250000'],
    [m.nequi, '150000'],
  ]);
  await servicio(e, f, m, p.de15, [[m.datafono, '120000']]);
  const tanqueoId = await tanqueo(e, f, '8');
  const tipos = await e.db.query<{ id: number; codigo: string }>(
    `SELECT id, codigo FROM alquiler.tipo_gasto`,
  );
  const tipo = (c: string) => tipos.rows.find((t) => t.codigo === c)!.id;
  for (const [codigo, valor] of [
    ['otros_playa', '10000'],
    ['almuerzo', '15000'],
  ] as const) {
    const r = await e
      .http()
      .post('/api/v1/gastos')
      .set(f.planillero.auth)
      .send({
        id: randomUUID(),
        tipo_gasto_id: tipo(codigo),
        moto_id: f.motos[0]!.id,
        valor,
        descripcion: `Gasto ${codigo}`,
        medio_pago_id: m.efectivo,
      });
    expect(r.status).toBe(201);
  }
  const dron = await e
    .http()
    .post('/api/v1/registros-dron')
    .set(sec.auth)
    .send({
      id: randomUUID(),
      operador_nombre: 'Operador de prueba',
      valor_producido: '300000',
      pagos: [{ id: randomUUID(), medio_pago_id: m.efectivo, valor: '300000' }],
    });
  expect(dron.status, JSON.stringify(dron.body)).toBe(201);
  const pr = await e
    .http()
    .put(`/api/v1/jornadas/${jornadaId}/precio-real-galon`)
    .set(sec.auth)
    .send({ precio: '16500' });
  expect(pr.status).toBe(200);
  return { tanqueoId };
}

/** Arqueo con lo contado por medio; el datáfono con su soporte. */
export async function arqueo(
  e: Entorno,
  sec: Sesion,
  jornadaId: string,
  m: Medios,
  contado: { efectivo: string; nequi: string; datafono: string },
): Promise<Response> {
  const soporte = await subirArchivo(e, sec, 'soporte_caja');
  return e
    .http()
    .put(`/api/v1/jornadas/${jornadaId}/caja/arqueo`)
    .set(sec.auth)
    .send({
      medios: [
        { medio_pago_id: m.efectivo, valor_contado: contado.efectivo },
        { medio_pago_id: m.nequi, valor_contado: contado.nequi },
        { medio_pago_id: m.datafono, valor_contado: contado.datafono, soporte_id: soporte },
      ],
    });
}

/** Cierra la jornada con la caja cuadrada: arqueo, firmas del jefe y la secretaria, y aprobación. */
export async function cerrarJornada(
  e: Entorno,
  jornadaId: string,
  m: Medios,
  s: { jefe: Sesion; sec: Sesion; adm: Sesion },
): Promise<void> {
  const ruta = (r: string) => `/api/v1/jornadas/${jornadaId}${r}`;
  const ok = (r: Response) => expect(r.status, JSON.stringify(r.body)).toBe(200);
  const v = async (quien: Sesion) =>
    (await e.http().get(ruta('/cierre/verificacion')).set(quien.auth)).body as {
      hash_resumen: string;
      jornada: { version: number };
    };
  const { version } = (await v(s.sec)).jornada;
  ok(await e.http().post(ruta('/cierre/iniciar')).set(s.sec.auth).send({ version }));
  const caja = (await e.http().get(ruta('/caja')).set(s.sec.auth)).body as {
    medios: { medio_pago: { id: number }; esperado: string }[];
  };
  const esperado = (id: number) =>
    caja.medios.find((x) => x.medio_pago.id === id)?.esperado ?? '0.00';
  ok(
    await arqueo(e, s.sec, jornadaId, m, {
      efectivo: esperado(m.efectivo),
      nequi: esperado(m.nequi),
      datafono: esperado(m.datafono),
    }),
  );
  for (const [quien, etapa] of [
    [s.jefe, 'revision_jefe'],
    [s.sec, 'conciliacion'],
  ] as const) {
    const { hash_resumen } = await v(quien);
    ok(
      await e
        .http()
        .post(ruta('/cierre/firmas'))
        .set(quien.auth)
        .send({ etapa, credencial: { contrasena: CLAVE_PRUEBA }, hash_resumen }),
    );
  }
  const { hash_resumen } = await v(s.adm);
  ok(
    await e
      .http()
      .post(ruta('/cierre/aprobar'))
      .set(s.adm.auth)
      .send({ contrasena: CLAVE_PRUEBA, hash_resumen }),
  );
}

/** Recibe un archivo (PDF o Excel) como bytes: `.buffer(true).parse(binario)`. */
export const binario = (res: Response, cb: (err: Error | null, body: unknown) => void) => {
  const flujo = res as unknown as NodeJS.ReadableStream;
  const partes: Buffer[] = [];
  flujo.on('data', (c: Buffer) => partes.push(c));
  flujo.on('end', () => cb(null, Buffer.concat(partes)));
};
