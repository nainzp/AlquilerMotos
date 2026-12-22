// T104 · Gastos de playa y novedades con foto (RF-026, RF-028, RF-029, RN-04, RN-18, 3.4-1).
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GastoRespuesta, NovedadRespuesta, Paginado } from '@malibu/contratos';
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
const tipos: Record<string, number> = {};

beforeAll(async () => {
  e = await levantarEntorno();
  await cargarSemillas(e);
  adm = await conSesion(e, 'administrador');
  sec = await conSesion(e, 'secretaria');
  f = await prepararFlota(e, 3);
  efectivo = await medio(e, 'efectivo');
  jornadaId = await abrirJornada(e, f);
  const g = await e.db.query<{ id: number; codigo: string }>(
    `SELECT id, codigo FROM alquiler.tipo_gasto UNION ALL
     SELECT id, 'nov_' || codigo FROM alquiler.tipo_novedad`,
  );
  for (const t of g.rows) tipos[t.codigo] = t.id;
}, 180_000);

afterAll(async () => {
  await e?.cerrar();
});

const gasto = (s: Sesion, cuerpo: Record<string, unknown>) =>
  e
    .http()
    .post('/api/v1/gastos')
    .set(s.auth)
    .send({ id: randomUUID(), ...cuerpo });

const novedad = (s: Sesion, cuerpo: Record<string, unknown>) =>
  e
    .http()
    .post('/api/v1/novedades')
    .set(s.auth)
    .send({ id: randomUUID(), ...cuerpo });

const resolver = (s: Sesion, id: string, decision: 'aprobar' | 'rechazar') =>
  e
    .http()
    .post(`/api/v1/novedades/${id}/resolver`)
    .set(s.auth)
    .send({ decision, comentario: 'Revisado con el equipo de playa' });

/** Vende (y opcionalmente paga) un servicio de 60 minutos. */
async function servicio60(moto: number, pagar: boolean): Promise<{ id: string }> {
  const { de60 } = await planes(e);
  const v = await e
    .http()
    .post('/api/v1/servicios')
    .set(f.jefe.auth)
    .send({ id: randomUUID(), moto_id: f.motos[moto]!.id, plan_tarifa_id: de60 });
  expect(v.status).toBe(201);
  if (pagar) {
    await e.http().post('/api/v1/pagos').set(f.jefe.auth).send({
      id: randomUUID(),
      servicio_id: v.body.id,
      concepto: 'plan',
      medio_pago_id: efectivo,
      valor: v.body.valor_total,
    });
  }
  return v.body;
}

const verServicio = async (id: string) =>
  (await e.http().get(`/api/v1/servicios/${id}`).set(adm.auth)).body;

describe('gastos de playa (RF-026)', () => {
  let almuerzo: GastoRespuesta;

  it('un almuerzo de $15.000 de la moto, en efectivo, baja el esperado y queda en la moto', async () => {
    const antes = await esperado(e, jornadaId, efectivo);
    const soporte = await subirArchivo(e, f.planillero, 'soporte_gasto');
    const r = await gasto(f.planillero, {
      tipo_gasto_id: tipos.almuerzo,
      moto_id: f.motos[0]!.id,
      valor: '15000',
      descripcion: 'Almuerzo del motorista',
      medio_pago_id: efectivo,
      soporte_id: soporte,
    });
    expect(r.status).toBe(201);
    almuerzo = GastoRespuesta.parse(r.body);
    expect(almuerzo.tipo.columna_liquidacion).toBe('almuerzo');
    expect(almuerzo.moto?.id).toBe(f.motos[0]!.id);
    expect(await esperado(e, jornadaId, efectivo)).toBe(antes - 15_000);

    // Lo que la liquidación de la moto leerá en la columna «Almuerzo».
    const lista = await e
      .http()
      .get(`/api/v1/gastos?jornada_id=${jornadaId}&moto_id=${f.motos[0]!.id}`)
      .set(sec.auth);
    const gastos = Paginado(GastoRespuesta).parse(lista.body).datos;
    expect(gastos.filter((g) => g.tipo.columna_liquidacion === 'almuerzo')).toHaveLength(1);
  });

  it('el almuerzo exige la moto; los insumos no', async () => {
    const sinMoto = await gasto(f.planillero, {
      tipo_gasto_id: tipos.almuerzo,
      valor: '15000',
      descripcion: 'Almuerzo',
    });
    expect(sinMoto.status).toBe(422);
    expect(sinMoto.body.codigo).toBe('GASTO_REQUIERE_MOTO');
    const insumos = await gasto(sec, {
      tipo_gasto_id: tipos.insumos,
      valor: '8000',
      descripcion: 'Bolsas de basura',
    });
    expect(insumos.status).toBe(201);
    expect(insumos.body.moto).toBeNull();
  });

  it('descripción de 3 a 200 caracteres y valor mayor que 0', async () => {
    expect(
      (await gasto(sec, { tipo_gasto_id: tipos.insumos, valor: '0', descripcion: 'Hielo' })).status,
    ).toBe(400);
    expect(
      (await gasto(sec, { tipo_gasto_id: tipos.insumos, valor: '5000', descripcion: 'x' })).status,
    ).toBe(400);
  });

  it('anulación (RN-18): el JP no anula lo propio; el ADM sí y el esperado vuelve', async () => {
    const propio = await gasto(f.jefe, {
      tipo_gasto_id: tipos.otros_playa,
      moto_id: f.motos[1]!.id,
      valor: '10000',
      descripcion: 'Parqueadero',
      medio_pago_id: efectivo,
    });
    const motivo = { motivo: 'Gasto registrado por error' };
    const r = await e
      .http()
      .post(`/api/v1/gastos/${propio.body.id}/anular`)
      .set(f.jefe.auth)
      .send(motivo);
    expect(r.status).toBe(403);
    const deOtro = await e
      .http()
      .post(`/api/v1/gastos/${almuerzo.id}/anular`)
      .set(f.jefe.auth)
      .send(motivo);
    expect(deOtro.status).toBe(200);

    const antes = await esperado(e, jornadaId, efectivo);
    const ok = await e
      .http()
      .post(`/api/v1/gastos/${propio.body.id}/anular`)
      .set(adm.auth)
      .send(motivo);
    expect(ok.status).toBe(200);
    expect(ok.body.anulado).toBe(true);
    expect(await esperado(e, jornadaId, efectivo)).toBe(antes + 10_000);
  });
});

describe('novedades (RF-028, RF-029, RN-04)', () => {
  it('un daño sin foto exige al menos una (FOTO_REQUERIDA)', async () => {
    const motorista = f.motoristas[1]!;
    const r = await novedad(motorista, {
      tipo_novedad_id: tipos.nov_dano,
      moto_id: f.motos[1]!.id,
      descripcion: 'Golpe en el casco de MELISSA I',
    });
    expect(r.status).toBe(422);
    expect(r.body.codigo).toBe('FOTO_REQUERIDA');
  });

  it('con foto queda «reportada», notifica al jefe de playa y nadie más que otro la resuelve', async () => {
    const foto = await subirArchivo(e, f.planillero, 'foto_novedad');
    const r = await novedad(f.planillero, {
      tipo_novedad_id: tipos.nov_dano,
      moto_id: f.motos[1]!.id,
      descripcion: 'Golpe en el casco de MELISSA I',
      archivos: [foto],
    });
    expect(r.status).toBe(201);
    const n = NovedadRespuesta.parse(r.body);
    expect(n.estado).toBe('reportada');
    expect(n.archivos).toEqual([foto]);
    const { rows } = await e.db.query<{ n: string }>(
      `SELECT count(*) AS n FROM alquiler.notificacion
       WHERE rol_destino = 'jefe_playa' AND datos->>'novedad_id' = $1`,
      [n.id],
    );
    expect(Number(rows[0]!.n)).toBe(1);

    const propia = await novedad(f.jefe, {
      tipo_novedad_id: tipos.nov_otro,
      descripcion: 'Faltan dos chalecos salvavidas',
    });
    const mismo = await resolver(f.jefe, propia.body.id, 'aprobar');
    expect(mismo.status).toBe(422);
    expect(mismo.body.codigo).toBe('MISMO_USUARIO');

    const ok = await resolver(f.jefe, n.id, 'aprobar');
    expect(ok.status).toBe(200);
    expect(ok.body.estado).toBe('aprobada');
    const otraVez = await resolver(adm, n.id, 'rechazar');
    expect(otraVez.body.codigo).toBe('NOVEDAD_RESUELTA');

    // La foto: el motorista no la ve (no es suya); quien la reportó sí.
    const url = await e.http().get(`/api/v1/archivos/${foto}/url`).set(f.motoristas[0]!.auth);
    expect(url.status).toBe(403);
  });

  it('el ajuste solo en tipos que lo admiten y sin dejar el servicio por debajo de $0', async () => {
    const s = await servicio60(0, false);
    const otro = await novedad(f.planillero, {
      tipo_novedad_id: tipos.nov_otro,
      servicio_id: s.id,
      descripcion: 'Cortesía para el cliente frecuente',
      valor_ajuste: '-16000',
    });
    expect(otro.body.codigo).toBe('AJUSTE_NO_PERMITIDO');
    const negativo = await novedad(f.planillero, {
      tipo_novedad_id: tipos.nov_exceso,
      servicio_id: s.id,
      descripcion: 'Descuento mayor que el servicio',
      valor_ajuste: '-500000',
    });
    expect(negativo.body.codigo).toBe('AJUSTE_NEGATIVO');
    const sinServicio = await novedad(f.planillero, {
      tipo_novedad_id: tipos.nov_exceso,
      moto_id: f.motos[0]!.id,
      descripcion: 'Exceso de tiempo sin servicio',
      valor_ajuste: '-16000',
    });
    expect(sinServicio.body.codigo).toBe('AJUSTE_REQUIERE_SERVICIO');
  });

  it('el JP no aprueba ajustes; el ADM aprueba −$16.000 y el valor del servicio baja', async () => {
    const s = await servicio60(2, false);
    const r = await novedad(f.planillero, {
      tipo_novedad_id: tipos.nov_exceso,
      servicio_id: s.id,
      descripcion: 'Cortesía por exceso de dos minutos',
      valor_ajuste: '-16000',
    });
    expect(r.status).toBe(201);
    expect(r.body.moto.id).toBe(f.motos[2]!.id);
    const jefe = await resolver(f.jefe, r.body.id, 'aprobar');
    expect(jefe.status).toBe(403);
    expect(jefe.body.codigo).toBe('AJUSTE_SOLO_ADMINISTRADOR');

    const ok = await resolver(adm, r.body.id, 'aprobar');
    expect(ok.status).toBe(200);
    const despues = await verServicio(s.id);
    expect(despues.valor_ajuste).toBe('-16000.00');
    expect(despues.valor_total).toBe('384000.00');
    expect(despues.saldo).toBe('384000.00');
    expect(despues.con_novedad).toBe(true);
  });

  it('un ajuste negativo sobre un servicio pagado deja saldo a favor y abre la devolución', async () => {
    const s = await servicio60(1, true);
    const r = await novedad(f.planillero, {
      tipo_novedad_id: tipos.nov_exceso,
      servicio_id: s.id,
      descripcion: 'Cortesía después de cobrar',
      valor_ajuste: '-16000',
    });
    const ok = await resolver(adm, r.body.id, 'aprobar');
    expect(ok.status).toBe(200);
    const despues = await verServicio(s.id);
    expect(despues.saldo).toBe('-16000.00');
    expect(despues.estado).toBe('pagado');
    const { rows } = await e.db.query<{ n: string }>(
      `SELECT count(*) AS n FROM alquiler.novedad n JOIN alquiler.tipo_novedad t ON t.id = n.tipo_novedad_id
       WHERE n.servicio_id = $1 AND t.codigo = 'devolucion'`,
      [s.id],
    );
    expect(Number(rows[0]!.n)).toBe(1);
  });

  it('un ajuste positivo aprobado sobre un servicio pagado lo devuelve a «vendido»', async () => {
    const { rows } = await e.db.query<{ id: string }>(
      `SELECT id FROM alquiler.servicio WHERE moto_id = $1 AND estado = 'pagado' LIMIT 1`,
      [f.motos[1]!.id],
    );
    const id = rows[0]!.id;
    const r = await novedad(f.planillero, {
      tipo_novedad_id: tipos.nov_exceso,
      servicio_id: id,
      descripcion: 'Cobro adicional por exceso no registrado',
      valor_ajuste: '40000',
    });
    await resolver(adm, r.body.id, 'aprobar');
    const despues = await verServicio(id);
    expect(despues.estado).toBe('vendido');
    expect(despues.saldo).toBe('24000.00');
  });

  it('el listado muestra por defecto las reportadas; el motorista solo ve lo suyo', async () => {
    const lista = Paginado(NovedadRespuesta).parse(
      (await e.http().get(`/api/v1/novedades?jornada_id=${jornadaId}`).set(adm.auth)).body,
    ).datos;
    expect(lista.length).toBeGreaterThan(0);
    expect(lista.every((n) => n.estado === 'reportada')).toBe(true);
    const todas = await e
      .http()
      .get(`/api/v1/novedades?jornada_id=${jornadaId}&estado=todas`)
      .set(adm.auth);
    expect(todas.body.total).toBeGreaterThan(lista.length);

    // El motorista ve la novedad de los servicios que atendió, no el daño de la moto 1.
    const motorista = f.motoristas[2]!;
    await e.db.query(
      `UPDATE alquiler.servicio SET motorista_id = $1 WHERE jornada_id = $2 AND moto_id = $3`,
      [motorista.empleadoId, jornadaId, f.motos[2]!.id],
    );
    const suyas = await e.http().get('/api/v1/novedades?estado=todas').set(motorista.auth);
    expect(suyas.status).toBe(200);
    const motos = (suyas.body.datos as NovedadRespuesta[]).map((n) => n.moto?.id);
    expect(motos.length).toBeGreaterThan(0);
    expect(motos.every((m) => m === f.motos[2]!.id)).toBe(true);
  });
});
