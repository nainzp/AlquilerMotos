// RF-074 y RF-029 (31-dic-2026): devolución de lo que el cliente pagó de más, enlaces del cierre a cada caso,
// aviso a quien puede aprobar una novedad y aprobación con sus credenciales en el equipo de otra persona.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  AvisoNovedad,
  CajaJornada,
  EstadoJornadaActual,
  NovedadRespuesta,
  ServicioDetalle,
  VerificacionCierre,
} from '@malibu/contratos';
import {
  cargarSemillas,
  conSesion,
  type Entorno,
  fechaLocal,
  levantarEntorno,
} from '../apoyo/entorno.js';
import {
  abrirJornada,
  esperado,
  type Flota,
  medio,
  planes,
  prepararFlota,
  type Sesion,
} from '../apoyo/operacion.js';

let e: Entorno;
let f: Flota;
let adm: Sesion;
let sec: Sesion;
let efectivo: number;
let nequi: number;
let datafono: number;
let de15: number;
let jornadaId: string;
let tipos: Record<string, number>;

const http = () => e.http();
const credenciales = (s: Sesion) => ({ usuario: s.usuario, contrasena: s.clave });

beforeAll(async () => {
  e = await levantarEntorno();
  await cargarSemillas(e);
  adm = await conSesion(e, 'administrador');
  sec = await conSesion(e, 'secretaria');
  f = await prepararFlota(e, 6);
  efectivo = await medio(e, 'efectivo');
  nequi = await medio(e, 'nequi');
  datafono = await medio(e, 'datafono');
  de15 = (await planes(e)).de15;
  jornadaId = await abrirJornada(e, f);
  const { rows } = await e.db.query<{ codigo: string; id: number }>(
    `SELECT codigo, id FROM alquiler.tipo_novedad`,
  );
  tipos = Object.fromEntries(rows.map((t) => [t.codigo, t.id]));
}, 180_000);

afterAll(async () => {
  await e?.cerrar();
});

const ver = async (id: string) =>
  ServicioDetalle.parse(
    (await http().get(`/api/v1/servicios/${id}`).set(sec.auth).expect(200)).body,
  );
const pagar = (servicioId: string, valor: string, medioId = efectivo) =>
  http()
    .post('/api/v1/pagos')
    .set(sec.auth)
    .send({
      id: randomUUID(),
      servicio_id: servicioId,
      concepto: 'plan',
      medio_pago_id: medioId,
      valor,
      ...(medioId === efectivo ? {} : { referencia: 'REF12345' }),
    })
    .expect(201);

/** Pagó 15 + 10 minutos ($200.000) y el plan bajó a 15 ($120.000): $80.000 a favor, cambiado por `quien`. */
async function pagoDeMas(quien: Sesion = adm, medioId = efectivo): Promise<ServicioDetalle> {
  const id = randomUUID();
  const venta = await http()
    .post('/api/v1/servicios')
    .set(sec.auth)
    .send({ id, plan_tarifa_id: de15, minutos_adicionales: 10, cliente_nombre: 'Cliente Prueba' });
  expect(venta.status, JSON.stringify(venta.body)).toBe(201);
  await pagar(id, '200000', medioId);
  const antes = await ver(id);
  const cambio = await http()
    .patch(`/api/v1/servicios/${id}`)
    .set(quien.auth)
    .send({ version: antes.version, minutos_adicionales: 0 });
  expect(cambio.status, JSON.stringify(cambio.body)).toBe(200);
  return ver(id);
}
const devolver = (
  id: string,
  quien: Sesion,
  extra: Record<string, unknown> = {},
  valor = '80000.00',
) =>
  http()
    .post(`/api/v1/servicios/${id}/devolucion`)
    .set(quien.auth)
    .send({
      id: randomUUID(),
      valor,
      medio_pago_id: efectivo,
      nota: 'Se bajó el tiempo',
      ...extra,
    });
const novedadesDe = async (servicioId: string) => {
  const r = await http()
    .get(`/api/v1/novedades?servicio_id=${servicioId}&estado=todas`)
    .set(sec.auth)
    .expect(200);
  return (r.body.datos as unknown[]).map((n) => NovedadRespuesta.parse(n));
};
const resolver = (id: string, quien: Sesion, decision = 'aprobar') =>
  http()
    .post(`/api/v1/novedades/${id}/resolver`)
    .set(quien.auth)
    .send({ decision, comentario: 'Revisado' });
const reportar = async (quien: Sesion, extra: Record<string, unknown> = {}) => {
  const r = await http()
    .post('/api/v1/novedades')
    .set(quien.auth)
    .send({
      id: randomUUID(),
      tipo_novedad_id: tipos.otro,
      descripcion: 'Faltan dos chalecos salvavidas',
      ...extra,
    });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return NovedadRespuesta.parse(r.body);
};

describe('registrar la devolución', () => {
  it('el administrador la registra solo, aunque él originó la novedad', async () => {
    const s = await pagoDeMas(adm);
    expect(s.saldo).toBe('-80000.00');
    const [n] = await novedadesDe(s.id);
    expect(n).toMatchObject({ estado: 'reportada', devolucion_pendiente: '80000.00' });
    // Le llega al administrador con el enlace al caso.
    const { rows } = await e.db.query(
      `SELECT enlace FROM alquiler.notificacion WHERE tipo = 'devolucion' AND datos->>'novedad_id' = $1`,
      [n!.id],
    );
    expect(rows).toEqual([
      { enlace: `/admin/gastos-novedades?fecha=${fechaLocal()}&novedad=${n!.id}` },
    ]);
    // Aprobar sin devolver dejaría el saldo mal: se pide registrar la devolución.
    const sinDinero = await resolver(n!.id, f.jefe);
    expect(sinDinero.status).toBe(409);
    expect(sinDinero.body.codigo).toBe('DEVOLUCION_SIN_REGISTRAR');

    const antes = await esperado(e, jornadaId, efectivo);
    const antesNequi = await esperado(e, jornadaId, nequi);
    const r = await devolver(s.id, adm, { medio_pago_id: nequi });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ saldo: '0.00', pagado: '120000.00', estado: 'pagado' });
    // Sale del medio por el que se devolvió, no del que pagó.
    expect(await esperado(e, jornadaId, nequi)).toBe(antesNequi - 80_000);
    expect(await esperado(e, jornadaId, efectivo)).toBe(antes);
    const [hecha] = await novedadesDe(s.id);
    expect(hecha).toMatchObject({
      estado: 'aprobada',
      resuelto_por: { id: adm.id },
      devolucion_pendiente: null,
      comentario_resolucion: expect.stringContaining('Se bajó el tiempo'),
    });
    const despues = await ver(s.id);
    expect(despues.linea_tiempo.map((h) => h.tipo)).toContain('devolucion');
    expect(despues.pagos.find((p) => p.valor === '-80000.00')?.nota).toBe('Se bajó el tiempo');

    const caja = CajaJornada.parse(
      (await http().get(`/api/v1/jornadas/${jornadaId}/caja`).set(sec.auth).expect(200)).body,
    );
    expect(caja.medios.find((m) => m.medio_pago.id === nequi)).toMatchObject({
      devoluciones: '80000.00',
      ingresos: '-80000.00',
    });
  });

  it('la secretaria necesita la autorización del administrador', async () => {
    const s = await pagoDeMas(sec);
    const sin = await devolver(s.id, sec);
    expect(sin.status).toBe(403);
    expect(sin.body.codigo).toBe('AUTORIZACION_REQUERIDA');
    const delJefe = await devolver(s.id, sec, { autorizacion: credenciales(f.jefe) });
    expect(delJefe.body.codigo).toBe('AUTORIZACION_INVALIDA');
    expect((await ver(s.id)).saldo).toBe('-80000.00');
    const r = await devolver(s.id, sec, { autorizacion: credenciales(adm) });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const { rows } = await e.db.query(
      `SELECT registrado_por, autorizado_por FROM alquiler.pago WHERE servicio_id = $1 AND valor < 0`,
      [s.id],
    );
    expect(rows).toEqual([{ registrado_por: sec.id, autorizado_por: adm.id }]);
    expect((await novedadesDe(s.id))[0]!.resuelto_por?.id).toBe(adm.id);
  });

  it('no se repite, no acepta otro valor y no aplica sin saldo a favor', async () => {
    const s = await pagoDeMas();
    const otro = await devolver(s.id, adm, {}, '50000');
    expect(otro.status).toBe(409);
    expect(otro.body.codigo).toBe('DEVOLUCION_CAMBIO');
    const id = randomUUID();
    await devolver(s.id, adm, { id }).expect(200);
    await devolver(s.id, adm, { id }).expect(200);
    expect((await ver(s.id)).pagos).toHaveLength(2);
    const nueva = await devolver(s.id, adm);
    expect(nueva.body.codigo).toBe('SIN_SALDO_A_FAVOR');
    expect((await devolver(randomUUID(), adm)).status).toBe(404);
    expect((await devolver(s.id, adm, { nota: 'x' })).status).toBe(400);
  });

  it('dos personas a la vez devuelven una sola vez', async () => {
    const s = await pagoDeMas();
    const r = await Promise.all([devolver(s.id, adm), devolver(s.id, adm)]);
    expect(r.map((x) => x.status).sort()).toEqual([200, 409]);
    expect((await ver(s.id)).saldo).toBe('0.00');
  });

  it('se anula como un pago y queda otra vez por devolver', async () => {
    const s = await pagoDeMas();
    await devolver(s.id, adm).expect(200);
    const pago = (await ver(s.id)).pagos.find((p) => p.valor.startsWith('-'))!;
    await http()
      .post(`/api/v1/pagos/${pago.id}/anular`)
      .set(adm.auth)
      .send({ motivo: 'Se devolvió por otro medio de pago' })
      .expect(200);
    expect((await ver(s.id)).saldo).toBe('-80000.00');
    await devolver(s.id, adm, { medio_pago_id: nequi }).expect(200);
  });

  it('con datáfono se devuelve lo abonado, sin el recargo', async () => {
    const s = await pagoDeMas(adm, datafono);
    const antes = await esperado(e, jornadaId, datafono);
    await devolver(s.id, adm, { medio_pago_id: datafono }).expect(200);
    expect(await esperado(e, jornadaId, datafono)).toBe(antes - 80_000);
  });

  it('un alquiler anulado no tiene devolución: el administrador aprueba su novedad', async () => {
    const id = randomUUID();
    await http()
      .post('/api/v1/servicios')
      .set(sec.auth)
      .send({ id, plan_tarifa_id: de15 })
      .expect(201);
    await pagar(id, '120000');
    const s = await ver(id);
    await http()
      .post(`/api/v1/servicios/${id}/anular`)
      .set(adm.auth)
      .send({ version: s.version, motivo: 'Cliente desistió antes de salir' })
      .expect(200);
    expect((await devolver(id, adm)).status).toBe(409);
    const [n] = await novedadesDe(id);
    expect(n!.devolucion_pendiente).toBeNull();
    expect((await resolver(n!.id, adm)).status).toBe(200);
  });
});

describe('aprobar con otra persona', () => {
  it('el administrador no aprueba una novedad propia que no es devolución', async () => {
    const n = await reportar(adm);
    const r = await resolver(n.id, adm);
    expect(r.status).toBe(422);
    expect(r.body.codigo).toBe('MISMO_USUARIO');
  });

  it('avisa a quienes pueden y no repite el aviso', async () => {
    const n = await reportar(adm);
    const avisar = () => http().post(`/api/v1/novedades/${n.id}/avisar`).set(sec.auth);
    const r = await avisar();
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(AvisoNovedad.parse(r.body).avisados).toEqual([`Usuario ${f.jefe.usuario}`]);
    const campana = await http().get('/api/v1/notificaciones').set(f.jefe.auth).expect(200);
    expect(campana.body.datos[0]).toMatchObject({
      tipo: 'novedad_por_aprobar',
      enlace: `/admin/gastos-novedades?fecha=${fechaLocal()}&novedad=${n.id}`,
    });
    expect((await avisar()).body.codigo).toBe('AVISO_RECIENTE');
  });

  it('un ajuste del único administrador no tiene a quién avisar', async () => {
    const s = await pagoDeMas();
    await devolver(s.id, adm).expect(200);
    const { rows } = await e.db.query<{ id: number }>(
      `SELECT id FROM alquiler.tipo_novedad WHERE permite_ajuste_valor AND NOT requiere_foto AND activo LIMIT 1`,
    );
    const n = await reportar(adm, {
      tipo_novedad_id: rows[0]!.id,
      servicio_id: s.id,
      descripcion: 'Cortesía para un cliente frecuente',
      valor_ajuste: '-10000',
    });
    const r = await http().post(`/api/v1/novedades/${n.id}/avisar`).set(sec.auth);
    expect(r.status).toBe(409);
    expect(r.body.codigo).toBe('SIN_APROBADOR');
    // El jefe de playa tampoco la aprueba con su contraseña; sí la rechaza.
    const autorizar = (decision: string) =>
      http()
        .post(`/api/v1/novedades/${n.id}/autorizar`)
        .set(sec.auth)
        .send({ decision, comentario: 'Revisado', autorizacion: credenciales(f.jefe) });
    expect((await autorizar('aprobar')).status).toBe(403);
    expect((await autorizar('rechazar')).body.estado).toBe('rechazada');
  });

  it('la resuelve con su usuario y contraseña en el equipo de otro, a su nombre', async () => {
    const n = await reportar(adm);
    const autorizar = (autorizacion: object, quien: Sesion = adm) =>
      http()
        .post(`/api/v1/novedades/${n.id}/autorizar`)
        .set(quien.auth)
        .send({ decision: 'aprobar', comentario: 'Ya se repusieron', autorizacion });
    // Ni la misma persona, ni quien no aprueba, ni una contraseña equivocada.
    expect((await autorizar(credenciales(adm))).body.codigo).toBe('MISMO_USUARIO');
    expect((await autorizar(credenciales(sec))).body.codigo).toBe('AUTORIZACION_INVALIDA');
    const mala = await autorizar({ usuario: f.jefe.usuario, contrasena: 'no-es-la-clave' });
    expect(mala.status).toBe(403);
    // Un motorista no ve esa novedad: no la puede llevar a aprobar.
    expect((await autorizar(credenciales(f.jefe), f.motoristas[0]!)).status).toBe(404);
    const r = await autorizar(credenciales(f.jefe));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ estado: 'aprobada', resuelto_por: { id: f.jefe.id } });
    const { rows } = await e.db.query(
      `SELECT detalle->>'autorizacion_para' AS para FROM auditoria.evento_seguridad
        WHERE tipo = 'autorizacion' AND usuario_id = $1 ORDER BY id DESC LIMIT 1`,
      [f.jefe.id],
    );
    expect(rows).toEqual([{ para: adm.id }]);
  });
});

describe('enlaces del cierre', () => {
  it('cada pendiente abre su caso, en la fecha de la jornada', async () => {
    const s = await pagoDeMas();
    const estado = EstadoJornadaActual.parse(
      (await http().get('/api/v1/jornadas/actual/estado').set(f.jefe.auth)).body,
    );
    const libre = estado.motos.find((m) => m.estado === 'disponible')!;
    const sale = await http()
      .post(`/api/v1/servicios/${s.id}/salida`)
      .set(f.jefe.auth)
      .send({ version: s.version, moto_id: libre.moto_id });
    expect(sale.status, JSON.stringify(sale.body)).toBe(200);
    await http()
      .post(`/api/v1/servicios/${s.id}/llegada`)
      .set(f.jefe.auth)
      .send({ version: sale.body.version })
      .expect(200);
    const otra = await reportar(f.jefe);
    const verificar = async () =>
      VerificacionCierre.parse(
        (await http().get(`/api/v1/jornadas/${jornadaId}/cierre/verificacion`).set(sec.auth)).body,
      );
    const hoy = fechaLocal();
    const servicio = `/admin/servicios?fecha=${hoy}&servicio=${s.id}`;
    const v = await verificar();
    expect(v.bloqueantes.find((b) => b.codigo === 'SALDOS_PENDIENTES')).toMatchObject({
      enlace: `/admin/servicios?fecha=${hoy}`,
      casos: [{ texto: `${libre.nombre}: devolver $80.000 al cliente`, enlace: servicio }],
    });
    const novedades = v.bloqueantes.find((b) => b.codigo === 'NOVEDADES_REPORTADAS')!;
    // La devolución se resuelve en el servicio; las demás, en su novedad.
    expect(novedades.casos.map((c) => c.enlace)).toEqual(
      expect.arrayContaining([servicio, `/admin/gastos-novedades?fecha=${hoy}&novedad=${otra.id}`]),
    );
    await devolver(s.id, adm).expect(200);
    const codigos = (await verificar()).bloqueantes.map((b) => b.codigo);
    expect(codigos).not.toContain('SALDOS_PENDIENTES');
  });
});
