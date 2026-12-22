// T084 · Apertura de la jornada y reasignaciones (RF-006, RF-007, RF-003).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { EstadoJornadaActual, JornadaRespuesta, MotoJornada } from '@malibu/contratos';
import {
  cargarSemillas,
  conSesion,
  type Entorno,
  fechaLocal,
  levantarEntorno,
} from '../apoyo/entorno.js';
import {
  apertura,
  type Flota,
  jornadaDirecta,
  planes,
  prepararFlota,
  type Sesion,
} from '../apoyo/operacion.js';

let e: Entorno;
let adm: Sesion;
let f: Flota;
let jornadaId: string;

beforeAll(async () => {
  e = await levantarEntorno();
  await cargarSemillas(e);
  adm = await conSesion(e, 'administrador');
  f = await prepararFlota(e, 3);
}, 180_000);

afterAll(async () => {
  await e?.cerrar();
});

const abrir = (s: Sesion, cuerpo: object) =>
  e.http().post('/api/v1/jornadas').set(s.auth).send(cuerpo);

describe('apertura (RF-006)', () => {
  it('sin jornada de hoy, GET /jornadas/actual responde 404', async () => {
    const r = await e.http().get('/api/v1/jornadas/actual').set(f.jefe.auth);
    expect(r.status).toBe(404);
    expect(r.body.codigo).toBe('SIN_JORNADA');
  });

  it('valida motos, gasolina, motoristas y planillera', async () => {
    const vacia = await abrir(f.jefe, { motos: [], planillero_id: f.planillero.empleadoId });
    expect(vacia.status).toBe(400);
    const gasolina = await abrir(f.jefe, {
      ...apertura(f),
      motos: [
        {
          moto_id: f.motos[0]!.id,
          gasolina_inicial_pct: 101,
          motorista_id: f.motoristas[0]!.empleadoId,
        },
      ],
    });
    expect(gasolina.status).toBe(400);
    // La planillera no es motorista, ni el motorista planillera.
    const cargos = await abrir(f.jefe, apertura(f, { planillero_id: f.motoristas[0]!.empleadoId }));
    expect(cargos.status).toBe(422);
    expect(cargos.body.codigo).toBe('PLANILLERO_INVALIDO');
    const motorista = await abrir(f.jefe, {
      ...apertura(f),
      motos: [
        {
          moto_id: f.motos[0]!.id,
          gasolina_inicial_pct: 50,
          motorista_id: f.planillero.empleadoId,
        },
      ],
    });
    expect(motorista.body.codigo).toBe('MOTORISTA_INVALIDO');
  });

  it('con la jornada anterior sin cerrar, el jefe de playa no abre y el administrador fuerza con motivo', async () => {
    await jornadaDirecta(e, -1, 'abierta', adm.id);
    // Un cambio de porcentaje que rige desde mañana no entra al snapshot de hoy.
    const param = await e
      .http()
      .post('/api/v1/parametros')
      .set(adm.auth)
      .send({ clave: 'empresa.porcentaje', valor: '25', vigente_desde: fechaLocal(1) });
    expect(param.status).toBe(201);

    const jp = await abrir(f.jefe, apertura(f));
    expect(jp.status).toBe(409);
    expect(jp.body.codigo).toBe('JORNADA_ANTERIOR_ABIERTA');
    const jpForzando = await abrir(
      f.jefe,
      apertura(f, { forzar_motivo: 'La de ayer quedó abierta por un corte de luz' }),
    );
    expect(jpForzando.status).toBe(403);

    const r = await abrir(
      adm,
      apertura(f, { forzar_motivo: 'La de ayer quedó abierta por un corte de luz' }),
    );
    expect(r.status).toBe(201);
    const jornada = JornadaRespuesta.parse(r.body);
    expect(jornada).toMatchObject({ fecha: fechaLocal(), estado: 'abierta', version: 1 });
    expect(jornada.apertura_forzada_motivo).toMatch(/corte de luz/);
    jornadaId = jornada.id;

    const { rows } = await e.db.query(
      `SELECT tipo FROM alquiler.notificacion WHERE rol_destino = 'administrador' AND tipo = 'apertura_forzada'`,
    );
    expect(rows).toHaveLength(1);
  });

  it('deja las motos «disponible» y congela el snapshot vigente hoy', async () => {
    const r = await e.http().get('/api/v1/jornadas/actual/estado').set(f.jefe.auth);
    expect(r.status).toBe(200);
    const estado = EstadoJornadaActual.parse(r.body);
    expect(estado.jornada.id).toBe(jornadaId);
    expect(estado.motos.map((m) => m.estado)).toEqual(['disponible', 'disponible', 'disponible']);
    expect(estado.motos[0]).toMatchObject({ gasolina_inicial_pct: 80, servicio_actual_id: null });
    expect(estado.snapshot.parametros['empresa.porcentaje']).toBe('20');
    expect(estado.snapshot.planes.map((p) => p.minutos)).toEqual([15, 60]);
    expect(estado.medios_pago.map((m) => m.nombre)).toContain('Nequi');
    // SEG-04: la planillera (M01 L tarifas) no recibe parámetros financieros internos.
    const rPla = await e.http().get('/api/v1/jornadas/actual/estado').set(f.planillero.auth);
    expect(rPla.status).toBe(200);
    const estadoPla = EstadoJornadaActual.parse(rPla.body);
    expect(estadoPla.snapshot.parametros['empresa.porcentaje']).toBeUndefined();
    expect(estadoPla.snapshot.tramos_planillera).toEqual([]);
  });

  it('un segundo intento lleva a la jornada existente', async () => {
    const r = await abrir(f.jefe, apertura(f));
    expect(r.status).toBe(409);
    expect(r.body.codigo).toBe('JORNADA_EXISTENTE');
    expect(r.body.detalles).toEqual([{ campo: 'jornada_id', mensaje: jornadaId }]);
  });

  it('el dueño no ve la jornada y la secretaria consulta el historial', async () => {
    const dueno = await conSesion(e, 'dueno');
    expect((await e.http().get('/api/v1/jornadas/actual').set(dueno.auth)).status).toBe(403);
    const sec = await conSesion(e, 'secretaria');
    const r = await e.http().get('/api/v1/jornadas').set(sec.auth);
    expect(r.status).toBe(200);
    expect(r.body.total).toBe(2);
    expect(r.body.datos[0].fecha).toBe(fechaLocal());
  });
});

describe('reasignaciones (RF-007, RF-003)', () => {
  const cambiarMoto = (s: Sesion, motoId: string, cuerpo: object) =>
    e.http().patch(`/api/v1/jornadas/${jornadaId}/motos/${motoId}`).set(s.auth).send(cuerpo);

  it('mantenimiento exige observación; la moto deja de estar disponible', async () => {
    const sin = await cambiarMoto(f.jefe, f.motos[2]!.id, { estado: 'mantenimiento' });
    expect(sin.status).toBe(400);
    const r = await cambiarMoto(f.jefe, f.motos[2]!.id, {
      estado: 'mantenimiento',
      observacion: 'Falla en la bomba de agua',
    });
    expect(r.status).toBe(200);
    expect(MotoJornada.parse(r.body)).toMatchObject({
      estado: 'mantenimiento',
      observacion: 'Falla en la bomba de agua',
    });
  });

  it('el motorista reasignado toma los servicios siguientes; los anteriores conservan el suyo', async () => {
    const { de60 } = await planes(e);
    const moto = f.motos[0]!;
    const vender = () =>
      e
        .http()
        .post('/api/v1/servicios')
        .set(f.jefe.auth)
        .send({ id: randomUUID(), moto_id: moto.id, plan_tarifa_id: de60 });
    const antes = await vender();
    expect(antes.status).toBe(201);
    expect(antes.body.motorista.id).toBe(f.motoristas[0]!.empleadoId);

    const r = await cambiarMoto(f.jefe, moto.id, { motorista_id: f.motoristas[1]!.empleadoId });
    expect(r.status).toBe(200);
    const despues = await vender();
    expect(despues.body.motorista.id).toBe(f.motoristas[1]!.empleadoId);
    const primero = await e.http().get(`/api/v1/servicios/${antes.body.id}`).set(f.jefe.auth);
    expect(primero.body.motorista.id).toBe(f.motoristas[0]!.empleadoId);
  });

  it('cambia la planillera de la jornada; el vendedor no puede', async () => {
    const otra = await conSesion(e, 'planillero');
    const ven = await conSesion(e, 'vendedor');
    const negado = await e
      .http()
      .patch(`/api/v1/jornadas/${jornadaId}/planillera`)
      .set(ven.auth)
      .send({ planillero_id: otra.empleadoId });
    expect(negado.status).toBe(403);
    const r = await e
      .http()
      .patch(`/api/v1/jornadas/${jornadaId}/planillera`)
      .set(f.jefe.auth)
      .send({ planillero_id: otra.empleadoId });
    expect(r.status).toBe(200);
    expect(r.body.planillero.id).toBe(otra.empleadoId);
  });
});
