// T084 · Apertura de la jornada y reasignaciones (RF-006, RF-007, RF-003).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  EstadoJornadaActual,
  JornadaRespuesta,
  MotoJornada,
  MotoristasJornada,
} from '@malibu/contratos';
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
        },
      ],
    });
    expect(gasolina.status).toBe(400);
    // La planillera no es motorista, ni el motorista planillera.
    const cargos = await abrir(f.jefe, apertura(f, { planillero_id: f.motoristas[0]!.empleadoId }));
    expect(cargos.status).toBe(422);
    expect(cargos.body.codigo).toBe('PLANILLERO_INVALIDO');
    const motorista = await abrir(
      f.jefe,
      apertura(f, { motoristas: [f.motoristas[0]!.empleadoId, f.planillero.empleadoId] }),
    );
    expect(motorista.body.codigo).toBe('MOTORISTA_INVALIDO');
    expect((await abrir(f.jefe, apertura(f, { motoristas: [] }))).status).toBe(400);
    const repetido = f.motoristas[0]!.empleadoId;
    expect((await abrir(f.jefe, apertura(f, { motoristas: [repetido, repetido] }))).status).toBe(
      400,
    );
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

  it('la lista de motoristas del día se cambia con la versión vigente, no la cambia la planillera', async () => {
    const estado = async () =>
      EstadoJornadaActual.parse(
        (await e.http().get('/api/v1/jornadas/actual/estado').set(f.jefe.auth)).body,
      );
    const cambiar = (s: Sesion, version: number, motoristas: (string | null)[]) =>
      e
        .http()
        .put(`/api/v1/jornadas/${jornadaId}/motoristas`)
        .set(s.auth)
        .send({ version, motoristas });
    const [m0, m1] = f.motoristas.map((m) => m.empleadoId);
    const nuevo = await conSesion(e, 'motorista');
    const antes = await estado();
    expect(antes.motoristas.map((m) => m.id).sort()).toEqual(
      f.motoristas.map((m) => m.empleadoId).sort(),
    );
    expect((await cambiar(f.planillero, antes.version, [m0!])).status).toBe(403);
    expect((await cambiar(f.jefe, antes.version, [])).status).toBe(400);
    const cargo = await cambiar(f.jefe, antes.version, [m0!, f.planillero.empleadoId]);
    expect(cargo.body.codigo).toBe('MOTORISTA_INVALIDO');

    const r = await cambiar(f.jefe, antes.version, [m0!, nuevo.empleadoId]);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(
      MotoristasJornada.parse(r.body)
        .motoristas.map((m) => m.id)
        .sort(),
    ).toEqual([m0, nuevo.empleadoId].sort());
    const vieja = await cambiar(f.jefe, antes.version, [m0!, m1!]);
    expect(vieja.status).toBe(409);
    expect(vieja.body.codigo).toBe('VERSION_DESACTUALIZADA');
    // Queda la lista completa para las demás pruebas, y el rastro de ambos cambios.
    const otra = await cambiar(
      f.jefe,
      (await estado()).version,
      f.motoristas.map((m) => m.empleadoId),
    );
    expect(otra.status).toBe(200);
    const { rows } = await e.db.query(
      `SELECT en_turno FROM alquiler.jornada_motorista WHERE jornada_id = $1 AND empleado_id = $2`,
      [jornadaId, nuevo.empleadoId],
    );
    expect(rows).toEqual([{ en_turno: false }]);
    const { rows: rastro } = await e.db.query<{ n: string }>(
      `SELECT count(*) AS n FROM auditoria.registro WHERE tabla LIKE '%jornada_motorista'`,
    );
    expect(Number(rastro[0]!.n)).toBeGreaterThan(0);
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
