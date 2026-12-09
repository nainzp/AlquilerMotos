// T103 · Tanqueos a precio fijo, compras y precio real del galón (RF-023 a RF-025, RN-12, RN-18, CP-24).
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CompraGasolinaRespuesta,
  GasolinaJornada,
  MotoJornada,
  Paginado,
  TanqueoRespuesta,
} from '@malibu/contratos';
import { cargarSemillas, conSesion, type Entorno, levantarEntorno } from '../apoyo/entorno.js';
import {
  abrirJornada,
  esperado,
  type Flota,
  medio,
  planes,
  prepararFlota,
  type Sesion,
  subirArchivo,
} from '../apoyo/operacion.js';

let e: Entorno;
let adm: Sesion;
let sec: Sesion;
let f: Flota;
let efectivo: number;
let jornadaId: string;

beforeAll(async () => {
  e = await levantarEntorno();
  await cargarSemillas(e);
  adm = await conSesion(e, 'administrador');
  sec = await conSesion(e, 'secretaria');
  f = await prepararFlota(e, 4);
  efectivo = await medio(e, 'efectivo');
  // DEREK: tanque de 18,5 galones (RF-023).
  await e.db.query(`UPDATE alquiler.moto SET capacidad_tanque_gal = 18.5 WHERE id = $1`, [
    f.motos[0]!.id,
  ]);
  jornadaId = await abrirJornada(e, f);
}, 180_000);

afterAll(async () => {
  await e?.cerrar();
});

const tanquear = (s: Sesion, moto: number, galones: string, extra: Record<string, unknown> = {}) =>
  e
    .http()
    .post('/api/v1/tanqueos')
    .set(s.auth)
    .send({ id: randomUUID(), moto_id: f.motos[moto]!.id, galones, ...extra });

const gasolina = (s: Sesion) => e.http().get(`/api/v1/jornadas/${jornadaId}/gasolina`).set(s.auth);

const precio = (s: Sesion, cuerpo: Record<string, unknown>) =>
  e.http().put(`/api/v1/jornadas/${jornadaId}/precio-real-galon`).set(s.auth).send(cuerpo);

const estadoMoto = async (moto: number) => {
  const { rows } = await e.db.query<{ estado: string }>(
    `SELECT estado FROM alquiler.jornada_moto WHERE jornada_id = $1 AND moto_id = $2`,
    [jornadaId, f.motos[moto]!.id],
  );
  return rows[0]!.estado;
};

describe('tanqueos (RF-023)', () => {
  it('rechaza 20 galones en una moto con tanque de 18,5 (CAPACIDAD_TANQUE)', async () => {
    const r = await tanquear(f.planillero, 0, '20');
    expect(r.status).toBe(422);
    expect(r.body.codigo).toBe('CAPACIDAD_TANQUE');
  });

  it('6 galones valen $105.000 al precio fijo, y el precio no se puede enviar', async () => {
    const conPrecio = await tanquear(f.planillero, 0, '6', { precio_galon: '15000' });
    expect(conPrecio.status).toBe(400);

    const recibo = await subirArchivo(e, f.planillero, 'recibo_tanqueo');
    const r = await tanquear(f.planillero, 0, '6', { recibo_id: recibo });
    expect(r.status).toBe(201);
    const t = TanqueoRespuesta.parse(r.body);
    expect(t.precio_galon).toBe('17500.00');
    expect(t.valor).toBe('105000.00');
    expect(t.estado).toBe('pendiente');
    expect(t.recibo_id).toBe(recibo);

    // Reenvío idempotente: mismo id, 200 y sin duplicar.
    const otra = await e
      .http()
      .post('/api/v1/tanqueos')
      .set(f.planillero.auth)
      .send({ id: t.id, moto_id: f.motos[0]!.id, galones: '6' });
    expect(otra.status).toBe(200);
    expect(otra.body.id).toBe(t.id);
  });

  it('no tanquea una moto en el agua', async () => {
    const { de15 } = await planes(e);
    const v = await e
      .http()
      .post('/api/v1/servicios')
      .set(f.jefe.auth)
      .send({ id: randomUUID(), moto_id: f.motos[1]!.id, plan_tarifa_id: de15 });
    await e.http().post('/api/v1/pagos').set(f.jefe.auth).send({
      id: randomUUID(),
      servicio_id: v.body.id,
      concepto: 'plan',
      medio_pago_id: efectivo,
      valor: v.body.valor_total,
    });
    const s = await e.http().get(`/api/v1/servicios/${v.body.id}`).set(f.jefe.auth);
    const salida = await e
      .http()
      .post(`/api/v1/servicios/${v.body.id}/salida`)
      .set(f.jefe.auth)
      .send({ version: s.body.version });
    expect(salida.status).toBe(200);

    const r = await tanquear(f.planillero, 1, '3');
    expect(r.status).toBe(409);
    expect(r.body.codigo).toBe('MOTO_EN_AGUA');
    const marca = await e
      .http()
      .patch(`/api/v1/tanqueos/motos/${f.motos[1]!.id}`)
      .set(f.planillero.auth)
      .send({ tanqueando: true });
    expect(marca.body.codigo).toBe('MOTO_EN_AGUA');
  });

  it('la moto queda «tanqueando» con el formulario abierto y vuelve a «disponible» al guardar', async () => {
    const marca = await e
      .http()
      .patch(`/api/v1/tanqueos/motos/${f.motos[2]!.id}`)
      .set(f.planillero.auth)
      .send({ tanqueando: true });
    expect(marca.status).toBe(200);
    expect(MotoJornada.parse(marca.body).estado).toBe('tanqueando');

    // Mientras tanto no se vende.
    const { de15 } = await planes(e);
    const venta = await e
      .http()
      .post('/api/v1/servicios')
      .set(f.jefe.auth)
      .send({ id: randomUUID(), moto_id: f.motos[2]!.id, plan_tarifa_id: de15 });
    expect(venta.body.codigo).toBe('MOTO_NO_DISPONIBLE');

    // Registrado por el jefe de playa: queda pendiente de aprobación por otro usuario.
    const r = await tanquear(f.jefe, 2, '10');
    expect(r.status).toBe(201);
    expect(await estadoMoto(2)).toBe('disponible');
  });

  it('cerrar el formulario sin guardar libera la moto', async () => {
    const ruta = `/api/v1/tanqueos/motos/${f.motos[3]!.id}`;
    await e.http().patch(ruta).set(f.planillero.auth).send({ tanqueando: true });
    expect(await estadoMoto(3)).toBe('tanqueando');
    const r = await e.http().patch(ruta).set(f.planillero.auth).send({ tanqueando: false });
    expect(r.status).toBe(200);
    expect(await estadoMoto(3)).toBe('disponible');
  });

  it('la secretaria no registra tanqueos (el contrato los da a PLA, JP y ADM)', async () => {
    const r = await tanquear(sec, 3, '2');
    expect(r.status).toBe(403);
  });

  it('solo otro usuario aprueba (3.4-1); la planillera no aprueba', async () => {
    const lista = await e
      .http()
      .get(`/api/v1/tanqueos?jornada_id=${jornadaId}&estado=pendiente`)
      .set(f.jefe.auth);
    const pendientes = Paginado(TanqueoRespuesta).parse(lista.body).datos;
    const delJefe = pendientes.find((t) => t.registrado_por.id === f.jefe.id)!;
    const dePlanillera = pendientes.find((t) => t.registrado_por.id === f.planillero.id)!;

    const propio = await e.http().post(`/api/v1/tanqueos/${delJefe.id}/aprobar`).set(f.jefe.auth);
    expect(propio.status).toBe(422);
    expect(propio.body.codigo).toBe('MISMO_USUARIO');

    const planillera = await e
      .http()
      .post(`/api/v1/tanqueos/${dePlanillera.id}/aprobar`)
      .set(f.planillero.auth);
    expect(planillera.status).toBe(403);

    const jefe = await e
      .http()
      .post(`/api/v1/tanqueos/${dePlanillera.id}/aprobar`)
      .set(f.jefe.auth);
    expect(jefe.status).toBe(200);
    expect(jefe.body.estado).toBe('aprobado');
    expect(jefe.body.aprobado_por.id).toBe(f.jefe.id);

    const administrador = await e
      .http()
      .post(`/api/v1/tanqueos/${delJefe.id}/aprobar`)
      .set(adm.auth);
    expect(administrador.status).toBe(200);
    const otraVez = await e.http().post(`/api/v1/tanqueos/${delJefe.id}/aprobar`).set(adm.auth);
    expect(otraVez.body.codigo).toBe('YA_APROBADO');
  });

  it('anulación (RN-18): el JP anula lo de otro del día, no lo propio', async () => {
    const t = (await tanquear(f.planillero, 3, '12')).body as TanqueoRespuesta;
    const extra = (await tanquear(f.planillero, 3, '2')).body as TanqueoRespuesta;
    const propio = (await tanquear(f.jefe, 3, '1')).body as TanqueoRespuesta;
    const motivo = { motivo: 'Galones digitados dos veces' };

    const corto = await e
      .http()
      .post(`/api/v1/tanqueos/${extra.id}/anular`)
      .set(f.jefe.auth)
      .send({ motivo: 'error' });
    expect(corto.status).toBe(400);

    const delJefe = await e
      .http()
      .post(`/api/v1/tanqueos/${propio.id}/anular`)
      .set(f.jefe.auth)
      .send(motivo);
    expect(delJefe.status).toBe(403);

    const planillera = await e
      .http()
      .post(`/api/v1/tanqueos/${extra.id}/anular`)
      .set(f.planillero.auth)
      .send(motivo);
    expect(planillera.status).toBe(403);

    const ok = await e
      .http()
      .post(`/api/v1/tanqueos/${extra.id}/anular`)
      .set(f.jefe.auth)
      .send(motivo);
    expect(ok.status).toBe(200);
    expect(ok.body.estado).toBe('anulado');
    const adminAnula = await e
      .http()
      .post(`/api/v1/tanqueos/${propio.id}/anular`)
      .set(adm.auth)
      .send(motivo);
    expect(adminAnula.status).toBe(200);
    expect(t.galones).toBe('12.00');
  });
});

describe('compras, precio real y diferencia de gasolina (RF-024, RF-025, CP-24)', () => {
  let compra: CompraGasolinaRespuesta;

  it('la planillera no registra compras', async () => {
    const r = await e
      .http()
      .post('/api/v1/compras-gasolina')
      .set(f.planillero.auth)
      .send({ galones: '30', valor: '495000' });
    expect(r.status).toBe(403);
  });

  it('una compra en efectivo baja el esperado de efectivo en $495.000', async () => {
    const antes = await esperado(e, jornadaId, efectivo);
    const r = await e.http().post('/api/v1/compras-gasolina').set(sec.auth).send({
      galones: '30',
      valor: '495000',
      proveedor: 'Estación El Rodadero',
      medio_pago_id: efectivo,
    });
    expect(r.status).toBe(201);
    compra = CompraGasolinaRespuesta.parse(r.body);
    expect(compra.precio_galon).toBe('16500.00');
    expect(await esperado(e, jornadaId, efectivo)).toBe(antes - 495_000);
  });

  it('el resumen suma 28 galones a precio fijo ($490.000) y sugiere $16.500', async () => {
    const r = await gasolina(sec);
    expect(r.status).toBe(200);
    const g = GasolinaJornada.parse(r.body);
    expect(g.galones).toBe('28.00');
    expect(g.valor_precio_fijo).toBe('490000.00');
    expect(g.precio_fijo_galon).toBe('17500.00');
    expect(g.precio_sugerido).toBe('16500.00');
    expect(g.precio_real).toBeNull();
    expect(g.diferencia).toBeNull();
    expect(g.compras).toEqual({ cantidad: 1, galones: '30.00', valor: '495000.00' });
    expect(g.tanqueos_pendientes).toBe(1);
    const derek = g.por_moto.find((m) => m.moto.id === f.motos[0]!.id)!;
    expect(derek.galones).toBe('6.00');
    expect(derek.valor_precio_fijo).toBe('105000.00');
  });

  it('solo SEC y ADM fijan el precio real', async () => {
    const r = await precio(f.jefe, { precio: '16500' });
    expect(r.status).toBe(403);
  });

  it('confirmar el sugerido no pide motivo: costo real $462.000, diferencia $28.000', async () => {
    const r = await precio(sec, { precio: '16500' });
    expect(r.status).toBe(200);
    const g = GasolinaJornada.parse(r.body);
    expect(g.precio_real).toBe('16500.00');
    expect(g.costo_real).toBe('462000.00');
    expect(g.diferencia).toBe('28000.00');
    expect(g.diferencia_mes).toBe('28000.00');
    expect(g.precio_real_motivo).toBeNull();
  });

  it('corregir a $18.000 exige un motivo de 15 caracteres; la diferencia queda en −$14.000', async () => {
    const sinMotivo = await precio(sec, { precio: '18000' });
    expect(sinMotivo.status).toBe(422);
    expect(sinMotivo.body.codigo).toBe('MOTIVO_REQUERIDO');
    const corto = await precio(sec, { precio: '18000', motivo: 'subió' });
    expect(corto.status).toBe(400);

    const motivo = 'La estación subió el precio en la tarde';
    const r = await precio(sec, { precio: '18000', motivo });
    expect(r.status).toBe(200);
    const g = GasolinaJornada.parse(r.body);
    expect(g.diferencia).toBe('-14000.00');
    expect(g.precio_real_motivo).toBe(motivo);
    const { rows } = await e.db.query<{ motivo: string }>(
      `SELECT motivo FROM auditoria.registro WHERE tabla = 'jornada' AND registro_id = $1
       ORDER BY id DESC LIMIT 1`,
      [jornadaId],
    );
    expect(rows[0]!.motivo).toBe(motivo);
  });

  it('el dueño solo ve sus motos y nada de la diferencia', async () => {
    const dueno = await conSesion(e, 'dueno');
    await e.db.query(`UPDATE alquiler.moto SET dueno_id = $1 WHERE id = $2`, [
      dueno.duenoId,
      f.motos[0]!.id,
    ]);
    const g = GasolinaJornada.parse((await gasolina(dueno)).body);
    expect(g.por_moto.map((m) => m.moto.id)).toEqual([f.motos[0]!.id]);
    expect(g.diferencia).toBeNull();
    expect(g.precio_sugerido).toBeNull();
    const lista = await e.http().get('/api/v1/tanqueos').set(dueno.auth);
    expect(lista.body.datos.every((t: TanqueoRespuesta) => t.moto.id === f.motos[0]!.id)).toBe(
      true,
    );
  });

  it('anular la compra devuelve el esperado de efectivo', async () => {
    const antes = await esperado(e, jornadaId, efectivo);
    const r = await e
      .http()
      .post(`/api/v1/compras-gasolina/${compra.id}/anular`)
      .set(adm.auth)
      .send({ motivo: 'La compra se registró en otra jornada' });
    expect(r.status).toBe(200);
    expect(r.body.anulado).toBe(true);
    expect(await esperado(e, jornadaId, efectivo)).toBe(antes + 495_000);
  });
});
