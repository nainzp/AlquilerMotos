// T128 · Caja (RF-039 a RF-041, RN-13 a RN-15, CP-06, CP-07): esperado por medio del ejemplo 3,
// arqueo con soportes, cuadre exacto, descuadre con su novedad aprobada por el administrador y control
// del resumen final.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CajaJornada } from '@malibu/contratos';
import { cargarSemillas, conSesion, type Entorno, levantarEntorno } from '../apoyo/entorno.js';
import { arqueo, medios, type Medios, sembrarEjemplo3 } from '../apoyo/cierre.js';
import {
  abrirJornada,
  type Flota,
  planes,
  prepararFlota,
  type Sesion,
} from '../apoyo/operacion.js';

let e: Entorno;
let adm: Sesion;
let sec: Sesion;
let f: Flota;
let m: Medios;
let jornadaId: string;
let descuadre: number;

beforeAll(async () => {
  e = await levantarEntorno();
  await cargarSemillas(e);
  adm = await conSesion(e, 'administrador');
  sec = await conSesion(e, 'secretaria');
  f = await prepararFlota(e, 1);
  m = await medios(e);
  jornadaId = await abrirJornada(e, f);
  await sembrarEjemplo3(e, f, await planes(e), m, sec, jornadaId);
  const t = await e.db.query<{ id: number }>(
    `SELECT id FROM alquiler.tipo_novedad WHERE codigo = 'descuadre'`,
  );
  descuadre = t.rows[0]!.id;
}, 180_000);

afterAll(async () => {
  await e?.cerrar();
});

const caja = async (s: Sesion = sec) => {
  const r = await e.http().get(`/api/v1/jornadas/${jornadaId}/caja`).set(s.auth);
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return CajaJornada.parse(r.body);
};
const fila = (c: CajaJornada, id: number) => c.medios.find((x) => x.medio_pago.id === id)!;

describe('esperado por medio de pago (RN-13)', () => {
  it('el ejemplo 3 da efectivo $677.000, Nequi $150.000 y datáfono $129.600 (con el 8 % de recargo)', async () => {
    const c = await caja();
    expect(c.estado).toBe('sin_arqueo');
    expect(fila(c, m.efectivo)).toMatchObject({
      ingresos: '702000.00',
      egresos: '25000.00',
      esperado: '677000.00',
      contado: null,
      con_movimiento: true,
    });
    expect(fila(c, m.nequi).esperado).toBe('150000.00');
    expect(fila(c, m.datafono)).toMatchObject({
      recargos: '9600.00',
      esperado: '129600.00',
      falta_soporte: true,
    });
    expect(c.totales).toMatchObject({
      ingresos: '981600.00',
      egresos: '25000.00',
      esperado: '956600.00',
    });
    expect(c.control).toBeNull();
  });

  it('el jefe de playa consulta la caja pero no hace el arqueo (matriz M14)', async () => {
    await caja(f.jefe);
    const r = await e
      .http()
      .put(`/api/v1/jornadas/${jornadaId}/caja/arqueo`)
      .set(f.jefe.auth)
      .send({ medios: [{ medio_pago_id: m.efectivo, valor_contado: '677000' }] });
    expect(r.status).toBe(403);
    const motorista = await e
      .http()
      .get(`/api/v1/jornadas/${jornadaId}/caja`)
      .set(f.motoristas[0]!.auth);
    expect(motorista.status).toBe(403);
  });
});

describe('arqueo (RF-040)', () => {
  it('exige lo contado de cada medio con movimiento', async () => {
    const r = await e
      .http()
      .put(`/api/v1/jornadas/${jornadaId}/caja/arqueo`)
      .set(sec.auth)
      .send({ medios: [{ medio_pago_id: m.efectivo, valor_contado: '677000' }] });
    expect(r.status).toBe(422);
    expect(r.body.codigo).toBe('ARQUEO_INCOMPLETO');
  });

  it('exige el soporte del datáfono', async () => {
    const r = await e
      .http()
      .put(`/api/v1/jornadas/${jornadaId}/caja/arqueo`)
      .set(sec.auth)
      .send({
        medios: [
          { medio_pago_id: m.efectivo, valor_contado: '677000' },
          { medio_pago_id: m.nequi, valor_contado: '150000' },
          { medio_pago_id: m.datafono, valor_contado: '129600' },
        ],
      });
    expect(r.status).toBe(422);
    expect(r.body.codigo).toBe('SOPORTE_REQUERIDO');
  });

  it('no acepta valores negativos', async () => {
    const r = await e
      .http()
      .put(`/api/v1/jornadas/${jornadaId}/caja/arqueo`)
      .set(sec.auth)
      .send({ medios: [{ medio_pago_id: m.efectivo, valor_contado: '-5' }] });
    expect(r.status).toBe(400);
  });
});

describe('cuadre exacto (CP-06)', () => {
  it('con lo contado igual a lo esperado la caja queda «cuadrada» y el control cumple RN-15', async () => {
    const r = await arqueo(e, sec, jornadaId, m, {
      efectivo: '677000',
      nequi: '150000',
      datafono: '129600',
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const c = CajaJornada.parse(r.body);
    expect(c.estado).toBe('cuadrada');
    expect(c.totales).toMatchObject({ contado: '956600.00', diferencia: '0.00' });
    expect(c.medios.every((x) => !x.descuadre)).toBe(true);
    expect(c.control).toMatchObject({
      total_vendido: '672000.00',
      dron_en_caja: '300000.00',
      egresos: '25000.00',
      descuadre: '0.00',
      total_recaudado: '956600.00',
      cuadra: true,
    });
    expect(c.preparado_por?.id).toBe(sec.id);
  });

  it('la liquidación preliminar trae el descuadre y el control de caja en el resumen final', async () => {
    const r = await e.http().get(`/api/v1/jornadas/${jornadaId}/liquidacion`).set(sec.auth);
    expect(r.status).toBe(200);
    expect(r.body.resumen_final).toMatchObject({
      descuadre_caja: '0.00',
      total_recaudado: '956600.00',
      control_caja: true,
    });
  });
});

describe('descuadre (CP-07, RF-041, RN-14)', () => {
  let novedadId: string;

  it('$5.000 menos en efectivo es un descuadre sin novedad', async () => {
    const r = await arqueo(e, sec, jornadaId, m, {
      efectivo: '672000',
      nequi: '150000',
      datafono: '129600',
    });
    expect(r.status).toBe(200);
    const c = CajaJornada.parse(r.body);
    expect(c.estado).toBe('descuadre_sin_novedad');
    expect(fila(c, m.efectivo)).toMatchObject({ diferencia: '-5000.00', descuadre: true });
    expect(c.control).toMatchObject({
      descuadre: '-5000.00',
      total_recaudado: '951600.00',
      cuadra: true,
    });
  });

  it('la novedad de descuadre exige el medio y el responsable', async () => {
    const r = await e.http().post('/api/v1/novedades').set(sec.auth).send({
      id: randomUUID(),
      tipo_novedad_id: descuadre,
      descripcion: 'Faltan cinco mil pesos',
    });
    expect(r.status).toBe(422);
    expect(r.body.codigo).toBe('DESCUADRE_INCOMPLETO');
  });

  it('con la novedad queda «novedad por aprobar», vinculada al medio', async () => {
    novedadId = randomUUID();
    const r = await e.http().post('/api/v1/novedades').set(sec.auth).send({
      id: novedadId,
      tipo_novedad_id: descuadre,
      medio_pago_id: m.efectivo,
      responsable: f.jefe.empleadoId,
      descripcion: 'Faltan $5.000 en el efectivo del cierre',
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const c = await caja();
    expect(c.estado).toBe('novedad_por_aprobar');
    expect(fila(c, m.efectivo).novedad).toMatchObject({
      id: novedadId,
      estado: 'reportada',
      responsable: { id: f.jefe.empleadoId },
    });
    const v = await e.db.query(
      `SELECT novedad_id FROM alquiler.cierre_caja_medio WHERE jornada_id = $1 AND medio_pago_id = $2`,
      [jornadaId, m.efectivo],
    );
    expect(v.rows[0]!.novedad_id).toBe(novedadId);
  });

  it('solo el administrador aprueba el descuadre; con él la caja queda «conciliada con novedades»', async () => {
    const jefe = await e
      .http()
      .post(`/api/v1/novedades/${novedadId}/resolver`)
      .set(f.jefe.auth)
      .send({ decision: 'aprobar', comentario: 'Revisado' });
    expect(jefe.status).toBe(403);
    const r = await e
      .http()
      .post(`/api/v1/novedades/${novedadId}/resolver`)
      .set(adm.auth)
      .send({ decision: 'aprobar', comentario: 'Se descuenta al responsable' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect((await caja()).estado).toBe('conciliada_con_novedades');
  });
});
