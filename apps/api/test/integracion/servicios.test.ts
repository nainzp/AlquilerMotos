// T085 · Venta, cobro, anulación, cambios, salida, llegada y corrección de horas (RF-010 a RF-022,
// CP-08).
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ListadoServicios,
  ResultadoPago,
  ServicioDetalle,
  ServicioRespuesta,
} from '@malibu/contratos';
import { AlertasPlanificador } from '../../src/planificador/alertas.planificador.js';
import { cargarSemillas, conSesion, type Entorno, levantarEntorno } from '../apoyo/entorno.js';
import {
  abrirJornada,
  type Flota,
  medio,
  type Planes,
  planes,
  prepararFlota,
  type Sesion,
} from '../apoyo/operacion.js';

let e: Entorno;
let adm: Sesion;
let ven: Sesion;
let f: Flota;
let p: Planes;
let efectivo: number;
let nequi: number;
let jornadaId: string;

beforeAll(async () => {
  e = await levantarEntorno();
  await cargarSemillas(e);
  adm = await conSesion(e, 'administrador');
  ven = await conSesion(e, 'vendedor');
  f = await prepararFlota(e, 4);
  p = await planes(e);
  efectivo = await medio(e, 'efectivo');
  nequi = await medio(e, 'nequi');
  jornadaId = await abrirJornada(e, f);
}, 180_000);

afterAll(async () => {
  await e?.cerrar();
});

const api = (s: Sesion) => ({
  vender: (cuerpo: Record<string, unknown>) =>
    e
      .http()
      .post('/api/v1/servicios')
      .set(s.auth)
      .send({ id: randomUUID(), ...cuerpo }),
  pagar: (cuerpo: Record<string, unknown>) =>
    e
      .http()
      .post('/api/v1/pagos')
      .set(s.auth)
      .send({ id: randomUUID(), concepto: 'plan', ...cuerpo }),
  salida: (id: string, cuerpo: Record<string, unknown>) =>
    e.http().post(`/api/v1/servicios/${id}/salida`).set(s.auth).send(cuerpo),
  llegada: (id: string, cuerpo: Record<string, unknown>) =>
    e.http().post(`/api/v1/servicios/${id}/llegada`).set(s.auth).send(cuerpo),
  ver: (id: string) => e.http().get(`/api/v1/servicios/${id}`).set(s.auth),
});

/** Instante ISO de hace `ms` milisegundos. */
const hace = (ms: number) => new Date(Date.now() - ms).toISOString();
const MIN = 60_000;

/** Vende y paga en efectivo un servicio; devuelve el servicio pagado. */
async function pagado(moto: number, plan: number, s: Sesion = f.jefe): Promise<ServicioRespuesta> {
  const v = await api(s).vender({ moto_id: f.motos[moto]!.id, plan_tarifa_id: plan });
  expect(v.status).toBe(201);
  const pg = await api(s).pagar({
    servicio_id: v.body.id,
    medio_pago_id: efectivo,
    valor: v.body.valor_total,
  });
  expect(pg.status).toBe(201);
  return ServicioRespuesta.parse((await api(s).ver(v.body.id)).body);
}

describe('venta (RF-010, RF-011)', () => {
  it('60 minutos queda «vendido» por $400.000; el vendedor es quien vende', async () => {
    const r = await api(ven).vender({
      moto_id: f.motos[0]!.id,
      plan_tarifa_id: p.de60,
      cliente_telefono: '3001234567',
    });
    expect(r.status).toBe(201);
    const s = ServicioRespuesta.parse(r.body);
    expect(s).toMatchObject({
      estado: 'vendido',
      valor_plan: '400000.00',
      valor_total: '400000.00',
      saldo: '400000.00',
      minutos_contratados: 60,
      version: 1,
    });
    expect(s.vendedor?.id).toBe(ven.empleadoId);
    // La venta no asigna motorista: se define en la salida.
    expect(s.motorista).toBeNull();
  });

  it('90 minutos = bloque de 60 + 30 × $8.000 = $640.000', async () => {
    const r = await api(f.jefe).vender({
      moto_id: f.motos[1]!.id,
      plan_tarifa_id: p.de60,
      minutos_adicionales: 30,
    });
    expect(r.body).toMatchObject({
      minutos_contratados: 90,
      valor_adicional: '240000.00',
      valor_total: '640000.00',
    });
  });

  it('repetir el envío no duplica el servicio', async () => {
    const cuerpo = { id: randomUUID(), moto_id: f.motos[1]!.id, plan_tarifa_id: p.de15 };
    const uno = await e.http().post('/api/v1/servicios').set(f.jefe.auth).send(cuerpo);
    const dos = await e.http().post('/api/v1/servicios').set(f.jefe.auth).send(cuerpo);
    expect(uno.status).toBe(201);
    expect(dos.status).toBe(200);
    expect(dos.body.id).toBe(uno.body.id);
  });

  it('una moto en mantenimiento no se puede vender', async () => {
    await e
      .http()
      .patch(`/api/v1/jornadas/${jornadaId}/motos/${f.motos[3]!.id}`)
      .set(f.jefe.auth)
      .send({ estado: 'mantenimiento', observacion: 'Cambio de bujías' });
    const r = await api(f.jefe).vender({ moto_id: f.motos[3]!.id, plan_tarifa_id: p.de15 });
    expect(r.status).toBe(409);
    expect(r.body.codigo).toBe('MOTO_NO_DISPONIBLE');
    await e
      .http()
      .patch(`/api/v1/jornadas/${jornadaId}/motos/${f.motos[3]!.id}`)
      .set(f.jefe.auth)
      .send({ estado: 'disponible', observacion: null });
  });

  it('el motorista no vende', async () => {
    const r = await api(f.motoristas[0]!).vender({
      moto_id: f.motos[0]!.id,
      plan_tarifa_id: p.de15,
    });
    expect(r.status).toBe(403);
  });
});

describe('cobro (RF-012, CP-08)', () => {
  it('pago mixto $250.000 en efectivo + $150.000 por Nequi «M123456» deja el servicio «pagado»', async () => {
    const v = await api(f.jefe).vender({ moto_id: f.motos[2]!.id, plan_tarifa_id: p.de60 });
    const uno = await api(f.jefe).pagar({
      servicio_id: v.body.id,
      medio_pago_id: efectivo,
      valor: '250000',
    });
    expect(uno.status).toBe(201);
    expect(ResultadoPago.parse(uno.body)).toMatchObject({ saldo: '150000.00', cambio: null });

    const sinRef = await api(f.jefe).pagar({
      servicio_id: v.body.id,
      medio_pago_id: nequi,
      valor: '150000',
    });
    expect(sinRef.status).toBe(422);
    expect(sinRef.body.codigo).toBe('REFERENCIA_REQUERIDA');
    const excede = await api(f.jefe).pagar({
      servicio_id: v.body.id,
      medio_pago_id: nequi,
      valor: '150001',
      referencia: 'M999999',
    });
    expect(excede.body.codigo).toBe('PAGO_EXCEDE_SALDO');

    const dos = await api(f.jefe).pagar({
      servicio_id: v.body.id,
      medio_pago_id: nequi,
      valor: '150000',
      referencia: 'M123456',
    });
    expect(dos.status).toBe(201);
    expect(dos.body.saldo).toBe('0.00');
    const s = await api(f.jefe).ver(v.body.id);
    expect(s.body).toMatchObject({ estado: 'pagado', pagado: '400000.00', saldo: '0.00' });
    expect(ServicioDetalle.parse(s.body).pagos).toHaveLength(2);
  });

  it('una referencia repetida en el mismo medio se rechaza', async () => {
    const v = await api(f.jefe).vender({ moto_id: f.motos[2]!.id, plan_tarifa_id: p.de15 });
    const r = await api(f.jefe).pagar({
      servicio_id: v.body.id,
      medio_pago_id: nequi,
      valor: '120000',
      referencia: 'M123456',
    });
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({
      codigo: 'REFERENCIA_DUPLICADA',
      mensaje: 'Referencia ya registrada',
    });
  });

  it('efectivo de $400.000 con $500.000 recibidos devuelve $100.000 de cambio', async () => {
    const v = await api(f.jefe).vender({ moto_id: f.motos[2]!.id, plan_tarifa_id: p.de60 });
    const r = await api(f.jefe).pagar({
      servicio_id: v.body.id,
      medio_pago_id: efectivo,
      valor: '400000',
      recibido: '500000',
    });
    expect(r.body).toMatchObject({ cambio: '100000.00', saldo: '0.00' });
    expect(r.body.pago.valor).toBe('400000.00');
    const corto = await api(f.jefe).vender({ moto_id: f.motos[2]!.id, plan_tarifa_id: p.de15 });
    const insuficiente = await api(f.jefe).pagar({
      servicio_id: corto.body.id,
      medio_pago_id: efectivo,
      valor: '120000',
      recibido: '100000',
    });
    expect(insuficiente.body.codigo).toBe('RECIBIDO_INSUFICIENTE');
  });
});

describe('cambios antes de la salida (RF-016)', () => {
  it('pasar de 15 a 60 minutos vuelve a «vendido» con saldo de $280.000', async () => {
    const s = await pagado(1, p.de15);
    expect(s.estado).toBe('pagado');
    const r = await e
      .http()
      .patch(`/api/v1/servicios/${s.id}`)
      .set(f.jefe.auth)
      .send({ version: s.version, plan_tarifa_id: p.de60 });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      estado: 'vendido',
      valor_total: '400000.00',
      saldo: '280000.00',
      version: s.version + 1,
    });
    const viejo = await e
      .http()
      .patch(`/api/v1/servicios/${s.id}`)
      .set(f.jefe.auth)
      .send({ version: s.version, minutos_adicionales: 5 });
    expect(viejo.status).toBe(409);
    expect(viejo.body.codigo).toBe('VERSION_DESACTUALIZADA');
  });
});

describe('salida y llegada (RF-017, RF-020, RF-021)', () => {
  it('con saldo pendiente no sale: «Saldo pendiente: $80.000»', async () => {
    const v = await api(f.jefe).vender({ moto_id: f.motos[3]!.id, plan_tarifa_id: p.de60 });
    await api(f.jefe).pagar({ servicio_id: v.body.id, medio_pago_id: efectivo, valor: '320000' });
    const r = await api(f.planillero).salida(v.body.id, { version: 2 });
    expect(r.status).toBe(422);
    expect(r.body).toMatchObject({
      codigo: 'SALDO_PENDIENTE',
      mensaje: 'Saldo pendiente: $80.000',
    });
  });

  it('el motorista toma un alquiler libre y queda a su nombre; no marca los de otro', async () => {
    const s = await pagado(0, p.de15);
    // Fuera de la lista del día no toma nada.
    const fuera = await conSesion(e, 'motorista');
    expect((await api(fuera).salida(s.id, { version: s.version })).status).toBe(403);
    // Lo ve antes de salir, y no puede ponerlo a nombre de otro.
    expect((await api(f.motoristas[0]!).ver(s.id)).status).toBe(200);
    const propio = await api(f.motoristas[0]!).salida(s.id, { version: s.version });
    expect(propio.status, JSON.stringify(propio.body)).toBe(200);
    expect(propio.body).toMatchObject({
      estado: 'en_agua',
      salida_origen: 'servidor',
      motorista: { id: f.motoristas[0]!.empleadoId },
    });
    const ajeno = await api(f.motoristas[1]!).llegada(s.id, { version: propio.body.version });
    expect(ajeno.status).toBe(403);
    expect(ajeno.body.codigo).toBe('FUERA_DE_ALCANCE');
    const estado = await e.http().get('/api/v1/jornadas/actual/estado').set(f.jefe.auth);
    const moto = estado.body.motos.find((m: { moto_id: string }) => m.moto_id === f.motos[0]!.id);
    expect(moto).toMatchObject({ estado: 'en_agua', servicio_actual_id: s.id });
    // Llegada con hora del servidor: la moto vuelve a estar disponible.
    const l = await api(f.motoristas[0]!).llegada(s.id, { version: propio.body.version });
    expect(l.body).toMatchObject({ estado: 'finalizado', minutos_exceso: 0 });
  });

  it('la planillera elige quién atiende o lo deja por definir; después lo corrige el jefe de playa', async () => {
    const corregir = (s: Sesion, id: string, cuerpo: Record<string, unknown>) =>
      e.http().patch(`/api/v1/servicios/${id}/motorista`).set(s.auth).send(cuerpo);
    const [m0, m1] = f.motoristas.map((m) => m.empleadoId!);
    const s = await pagado(0, p.de15);
    const fuera = await conSesion(e, 'motorista');
    const noEsta = await api(f.planillero).salida(s.id, {
      version: s.version,
      motorista_id: fuera.empleadoId,
    });
    expect(noEsta.status).toBe(422);
    expect(noEsta.body.codigo).toBe('MOTORISTA_FUERA_DE_TURNO');

    const sal = await api(f.planillero).salida(s.id, { version: s.version, motorista_id: null });
    expect(sal.status, JSON.stringify(sal.body)).toBe(200);
    expect(sal.body.motorista).toBeNull();
    const v = sal.body.version as number;
    expect((await corregir(f.planillero, s.id, { version: v, motorista_id: m0 })).status).toBe(403);
    expect((await corregir(f.motoristas[0]!, s.id, { version: v, motorista_id: m0 })).status).toBe(
      403,
    );
    const def = await corregir(f.jefe, s.id, { version: v, motorista_id: m0 });
    expect(def.status, JSON.stringify(def.body)).toBe(200);
    expect(def.body.motorista.id).toBe(m0);
    expect((await corregir(f.jefe, s.id, { version: v, motorista_id: m1 })).status).toBe(409);
    const otro = await corregir(f.jefe, s.id, {
      version: def.body.version,
      motorista_id: fuera.empleadoId,
    });
    expect(otro.body.codigo).toBe('MOTORISTA_FUERA_DE_TURNO');

    // Quien ya atendió no sale de la lista del día.
    const estado = await e.http().get('/api/v1/jornadas/actual/estado').set(f.jefe.auth);
    const quitar = await e
      .http()
      .put(`/api/v1/jornadas/${jornadaId}/motoristas`)
      .set(f.jefe.auth)
      .send({ version: estado.body.version, motoristas: [m1] });
    expect(quitar.status).toBe(422);
    expect(quitar.body.codigo).toBe('MOTORISTA_CON_SERVICIOS');
    const lle = await api(f.planillero).llegada(s.id, { version: def.body.version });
    expect(lle.body).toMatchObject({ estado: 'finalizado', motorista: { id: m0 } });
  });

  it('un motorista puede tener dos motos en el agua', async () => {
    const motorista_id = f.motoristas[1]!.empleadoId;
    for (const moto of [0, 1]) {
      const s = await pagado(moto, p.de15);
      const r = await api(f.planillero).salida(s.id, { version: s.version, motorista_id });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body.motorista.id).toBe(motorista_id);
    }
    const { rows } = await e.db.query<{ id: string; version: number }>(
      `SELECT id, version FROM alquiler.servicio WHERE estado = 'en_agua' AND motorista_id = $1`,
      [motorista_id],
    );
    expect(rows).toHaveLength(2);
    for (const s of rows) await api(f.planillero).llegada(s.id, { version: s.version });
  });

  it('llegada a los 58:40 de 60 minutos: 59 minutos reales y sin exceso', async () => {
    const s = await pagado(1, p.de60);
    const llegada = hace(5_000);
    const salida = new Date(Date.parse(llegada) - (58 * MIN + 40_000)).toISOString();
    const sal = await api(f.planillero).salida(s.id, {
      version: s.version,
      salida_en: salida,
      hora_origen: 'dispositivo',
    });
    expect(sal.status).toBe(200);
    // Más de 2 minutos de diferencia con el servidor: queda para revisión del jefe de playa (D-9).
    expect(sal.body.salida_origen).toBe('revision');
    const r = await api(f.planillero).llegada(s.id, {
      version: sal.body.version,
      llegada_en: llegada,
      hora_origen: 'dispositivo',
    });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      estado: 'finalizado',
      minutos_reales: 59,
      minutos_exceso: 0,
      saldo: '0.00',
      llegada_origen: 'dispositivo',
    });
  });

  let conExceso: ServicioRespuesta;
  it('llegada a los 62:05: 63 minutos, 3 de exceso y saldo de $24.000, que se cobra', async () => {
    const s = await pagado(2, p.de60);
    const llegada = hace(5_000);
    const salida = new Date(Date.parse(llegada) - (62 * MIN + 5_000)).toISOString();
    const sal = await api(f.jefe).salida(s.id, {
      version: s.version,
      salida_en: salida,
      hora_origen: 'dispositivo',
    });
    const r = await api(f.jefe).llegada(s.id, {
      version: sal.body.version,
      llegada_en: llegada,
      hora_origen: 'dispositivo',
    });
    conExceso = ServicioRespuesta.parse(r.body);
    expect(conExceso).toMatchObject({
      minutos_reales: 63,
      minutos_exceso: 3,
      valor_exceso: '24000.00',
      saldo: '24000.00',
      estado: 'finalizado',
    });

    const cobro = await api(f.jefe).pagar({
      servicio_id: s.id,
      concepto: 'exceso',
      medio_pago_id: efectivo,
      valor: '24000',
    });
    expect(cobro.status).toBe(201);
    expect(cobro.body.saldo).toBe('0.00');
    expect((await api(f.jefe).ver(s.id)).body.estado).toBe('finalizado');
  });

  it('un servicio de más de 4 horas pide confirmación al llegar', async () => {
    const s = await pagado(3, p.de15);
    const sal = await api(f.jefe).salida(s.id, {
      version: s.version,
      salida_en: hace(241 * MIN),
      hora_origen: 'dispositivo',
    });
    const sinConfirmar = await api(f.jefe).llegada(s.id, { version: sal.body.version });
    expect(sinConfirmar.status).toBe(422);
    expect(sinConfirmar.body.codigo).toBe('CONFIRMAR_DURACION');
    const ok = await api(f.jefe).llegada(s.id, {
      version: sal.body.version,
      confirmar_larga: true,
    });
    expect(ok.status).toBe(200);
    expect(ok.body.minutos_exceso).toBeGreaterThan(220);
  });

  it('corregir la llegada con motivo recalcula el exceso y queda en la auditoría (RF-022)', async () => {
    const corregir = (s: Sesion, cuerpo: Record<string, unknown>) =>
      e.http().patch(`/api/v1/servicios/${conExceso.id}/horas`).set(s.auth).send(cuerpo);
    const llegadaReal = new Date(
      Date.parse(conExceso.salida_en!) + 60 * MIN + 30_000,
    ).toISOString();
    const negado = await corregir(f.planillero, {
      version: conExceso.version + 0,
      llegada_en: llegadaReal,
      motivo: 'La llegada se marcó tarde',
    });
    expect(negado.status).toBe(403);
    const corto = await corregir(f.jefe, {
      version: conExceso.version,
      llegada_en: llegadaReal,
      motivo: 'tarde',
    });
    expect(corto.status).toBe(400);
    const actual = (await api(f.jefe).ver(conExceso.id)).body as ServicioRespuesta;
    const futura = await corregir(f.jefe, {
      version: actual.version,
      llegada_en: new Date(Date.now() + 10 * MIN).toISOString(),
      motivo: 'La llegada se marcó tarde por error',
    });
    expect(futura.body.codigo).toBe('HORA_INVALIDA');

    const r = await corregir(f.jefe, {
      version: actual.version,
      llegada_en: llegadaReal,
      motivo: 'La llegada se marcó tarde por error',
    });
    expect(r.status).toBe(200);
    // 60:30 → 61 minutos reales, 1 de exceso ($8.000); ya se habían pagado $24.000.
    expect(r.body).toMatchObject({
      minutos_reales: 61,
      minutos_exceso: 1,
      valor_exceso: '8000.00',
      saldo: '-16000.00',
    });
    const { rows } = await e.db.query(
      `SELECT motivo, antes->>'llegada_en' AS antes, despues->>'llegada_en' AS despues
       FROM auditoria.registro WHERE tabla = 'servicio' AND registro_id = $1 AND motivo IS NOT NULL`,
      [conExceso.id],
    );
    expect(rows.at(-1)).toMatchObject({ motivo: 'La llegada se marcó tarde por error' });
    expect(rows.at(-1).antes).not.toBe(rows.at(-1).despues);
  });
});

describe('anulación (RF-014)', () => {
  it('el planillero necesita la autorización de un administrador', async () => {
    const s = await pagado(3, p.de15);
    const anular = (cuerpo: Record<string, unknown>) =>
      e
        .http()
        .post(`/api/v1/servicios/${s.id}/anular`)
        .set(f.planillero.auth)
        .send({ version: s.version, motivo: 'Cliente desistió antes de salir', ...cuerpo });
    const sin = await anular({});
    expect(sin.status).toBe(403);
    expect(sin.body.codigo).toBe('AUTORIZACION_REQUERIDA');
    const mala = await anular({
      autorizacion: { usuario: adm.usuario, contrasena: 'no-es-la-clave' },
    });
    expect(mala.status).toBe(403);
    expect(mala.body.codigo).toBe('AUTORIZACION_INVALIDA');
    const deOtro = await anular({
      autorizacion: { usuario: f.jefe.usuario, contrasena: f.jefe.clave },
    });
    expect(deOtro.body.codigo).toBe('AUTORIZACION_INVALIDA');
    const ok = await anular({ autorizacion: { usuario: adm.usuario, contrasena: adm.clave } });
    expect(ok.status).toBe(200);
    const { rows } = await e.db.query(
      `SELECT autorizado_por, anulado_por FROM alquiler.servicio WHERE id = $1`,
      [s.id],
    );
    expect(rows[0]).toEqual({ autorizado_por: adm.id, anulado_por: f.planillero.id });
  });

  it('el administrador anula un servicio pagado: pagos en cascada y novedad de devolución', async () => {
    const s = await pagado(3, p.de15);
    const r = await e.http().post(`/api/v1/servicios/${s.id}/anular`).set(adm.auth).send({
      version: s.version,
      motivo: 'Cliente desistió antes de salir, se devolvió efectivo',
    });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ estado: 'anulado', pagado: '0.00' });
    const detalle = ServicioDetalle.parse((await api(adm).ver(s.id)).body);
    expect(detalle.pagos.every((pg) => pg.anulado)).toBe(true);
    expect(detalle.novedades).toHaveLength(1);
    expect(detalle.novedades[0]!.tipo).toBe('Devolución al cliente');
    expect(detalle.linea_tiempo.map((h) => h.tipo)).toEqual([
      'venta',
      'pago',
      'pago_anulado',
      'anulacion',
    ]);
    const otraVez = await api(f.jefe).pagar({
      servicio_id: s.id,
      medio_pago_id: efectivo,
      valor: '1000',
    });
    expect(otraVez.body.codigo).toBe('SERVICIO_ANULADO');
  });

  it('no se anula un servicio en el agua', async () => {
    const s = await pagado(3, p.de15);
    const sal = await api(f.jefe).salida(s.id, { version: s.version });
    const r = await e
      .http()
      .post(`/api/v1/servicios/${s.id}/anular`)
      .set(adm.auth)
      .send({ version: sal.body.version, motivo: 'Cliente desistió antes de salir' });
    expect(r.status).toBe(409);
    expect(r.body.codigo).toBe('SERVICIO_EN_AGUA');
    await api(f.jefe).llegada(s.id, { version: sal.body.version });
  });

  it('anular un pago con autorización devuelve el servicio a «vendido»', async () => {
    const s = await pagado(3, p.de15);
    const detalle = ServicioDetalle.parse((await api(f.jefe).ver(s.id)).body);
    const pagoId = detalle.pagos[0]!.id;
    const sin = await e
      .http()
      .post(`/api/v1/pagos/${pagoId}/anular`)
      .set(f.jefe.auth)
      .send({ motivo: 'Se registró en el medio equivocado' });
    expect(sin.body.codigo).toBe('AUTORIZACION_REQUERIDA');
    const sec = await conSesion(e, 'secretaria');
    const r = await e
      .http()
      .post(`/api/v1/pagos/${pagoId}/anular`)
      .set(sec.auth)
      .send({
        motivo: 'Se registró en el medio equivocado',
        autorizacion: { usuario: adm.usuario, contrasena: adm.clave },
      });
    expect(r.status).toBe(200);
    expect(r.body.anulado).toBe(true);
    expect((await api(f.jefe).ver(s.id)).body).toMatchObject({
      estado: 'vendido',
      saldo: '120000.00',
    });
  });
});

describe('consulta (RF-015)', () => {
  it('filtra por estado y por saldo, con KPIs', async () => {
    const r = await e
      .http()
      .get('/api/v1/servicios')
      .query({ jornada_id: jornadaId, estado: 'finalizado' })
      .set(adm.auth);
    expect(r.status).toBe(200);
    const l = ListadoServicios.parse(r.body);
    expect(l.datos.every((s) => s.estado === 'finalizado')).toBe(true);
    expect(l.kpis.servicios).toBe(l.total);
    const saldo = await e
      .http()
      .get('/api/v1/servicios')
      .query({ jornada_id: jornadaId, con_saldo: 'true' })
      .set(adm.auth);
    expect(saldo.body.datos.every((s: ServicioRespuesta) => s.saldo !== '0.00')).toBe(true);
  });

  it('el rango de la pantalla es de máximo 31 días', async () => {
    const r = await e
      .http()
      .get('/api/v1/servicios')
      .query({ desde: '2026-01-01', hasta: '2026-03-01' })
      .set(adm.auth);
    expect(r.status).toBe(422);
    expect(r.body.codigo).toBe('RANGO_EXCEDIDO');
  });

  it('el vendedor solo ve lo suyo y el motorista los que atendió y los que esperan motorista', async () => {
    const delVendedor = await e
      .http()
      .get('/api/v1/servicios')
      .query({ jornada_id: jornadaId })
      .set(ven.auth);
    expect(delVendedor.body.datos.length).toBeGreaterThan(0);
    expect(
      delVendedor.body.datos.every((s: ServicioRespuesta) => s.vendedor?.id === ven.empleadoId),
    ).toBe(true);
    const mot = f.motoristas[1]!;
    const delMotorista = await e
      .http()
      .get('/api/v1/servicios')
      .query({ jornada_id: jornadaId })
      .set(mot.auth);
    expect(
      delMotorista.body.datos.every(
        (s: ServicioRespuesta) => s.motorista === null || s.motorista.id === mot.empleadoId,
      ),
    ).toBe(true);
    const deTodos = await e
      .http()
      .get('/api/v1/servicios')
      .query({ jornada_id: jornadaId })
      .set(adm.auth);
    expect(delMotorista.body.total).toBeLessThan(deTodos.body.total);
  });

  it('exporta el listado del día a Excel', async () => {
    const r = await e
      .http()
      .get('/api/v1/servicios')
      .query({ jornada_id: jornadaId, formato: 'xlsx' })
      .set(adm.auth);
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toMatch(/spreadsheetml/);
  });

  it('no exporta sin jornada ni rango de fechas (RNF-07)', async () => {
    const r = await e.http().get('/api/v1/servicios').query({ formato: 'xlsx' }).set(adm.auth);
    expect(r.status).toBe(422);
    expect(r.body.codigo).toBe('RANGO_REQUERIDO');
  });
});

describe('alertas del cronómetro (RF-019)', () => {
  it('por vencer una vez, vencido con notificación al jefe de playa y repetido cada minuto', async () => {
    const planificador = e.app.get(AlertasPlanificador);
    const s = await pagado(1, p.de15);
    // Salió hace 13 minutos: faltan 2 (alerta a los 3 minutos previos).
    const sal = await api(f.jefe).salida(s.id, {
      version: s.version,
      salida_en: hace(13 * MIN),
      hora_origen: 'dispositivo',
    });
    expect(sal.status).toBe(200);
    const ahora = Date.now();
    const deEste = (lista: { servicio_id: string; tipo: string }[]) =>
      lista.filter((a) => a.servicio_id === s.id).map((a) => a.tipo);

    expect(deEste(await planificador.revisar(ahora))).toEqual(['por_vencer']);
    expect(deEste(await planificador.revisar(ahora + 15_000))).toEqual([]);
    expect(deEste(await planificador.revisar(ahora + 3 * MIN))).toEqual(['vencido']);
    expect(deEste(await planificador.revisar(ahora + 3 * MIN + 30_000))).toEqual([]);
    expect(deEste(await planificador.revisar(ahora + 4 * MIN + 1_000))).toEqual(['vencido']);

    const { rows } = await e.db.query(
      `SELECT rol_destino FROM alquiler.notificacion WHERE tipo = 'vencido' AND datos->>'servicio_id' = $1 ORDER BY id`,
      [s.id],
    );
    expect(rows).toEqual([{ rol_destino: 'jefe_playa' }, { rol_destino: 'administrador' }]);
    const estado = await e.http().get('/api/v1/jornadas/actual/estado').set(f.jefe.auth);
    expect(
      estado.body.alertas.find((a: { servicio_id: string }) => a.servicio_id === s.id),
    ).toMatchObject({
      tipo: 'por_vencer',
      minutos_restantes: 2,
    });
    await api(f.jefe).llegada(s.id, { version: sal.body.version });
  });
});
