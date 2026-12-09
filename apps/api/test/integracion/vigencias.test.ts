// T119 · Vigencia de los parámetros en la liquidación (CP-19, RN-21): con `empresa.porcentaje` en 25 %
// desde mañana, la jornada de hoy se liquida al 20 % (su snapshot) y la de mañana al 25 %.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LiquidacionJornada } from '@malibu/contratos';
import { SnapshotService } from '../../src/modulos/configuracion/snapshot.service.js';
import {
  cargarSemillas,
  conSesion,
  type Entorno,
  fechaLocal,
  levantarEntorno,
} from '../apoyo/entorno.js';
import {
  abrirJornada,
  type Flota,
  planes,
  prepararFlota,
  type Sesion,
} from '../apoyo/operacion.js';

let e: Entorno;
let adm: Sesion;
let f: Flota;
let de60: number;

beforeAll(async () => {
  e = await levantarEntorno();
  await cargarSemillas(e);
  adm = await conSesion(e, 'administrador');
  f = await prepararFlota(e, 1);
  de60 = (await planes(e)).de60;
}, 180_000);

afterAll(async () => {
  await e?.cerrar();
});

/** Servicio de 60 minutos sin salida en la moto de la flota. */
async function servicio60(jornadaId: string): Promise<void> {
  await e.db.query(
    `INSERT INTO alquiler.servicio (id, jornada_id, moto_id, plan_tarifa_id, minutos_contratados,
       valor_plan, valor_minuto, motorista_id)
     VALUES ($1, $2, $3, $4, 60, 400000, 8000, $5)`,
    [randomUUID(), jornadaId, f.motos[0]!.id, de60, f.motoristas[0]!.empleadoId],
  );
}

const liquidacion = async (jornadaId: string) => {
  const r = await e.http().get(`/api/v1/jornadas/${jornadaId}/liquidacion`).set(adm.auth);
  expect(r.status).toBe(200);
  return LiquidacionJornada.parse(r.body);
};

describe('vigencias en la liquidación (CP-19)', () => {
  it('hoy se liquida al 20 % y mañana al 25 %', async () => {
    const hoy = await abrirJornada(e, f);
    const nuevo = await e
      .http()
      .post('/api/v1/parametros')
      .set(adm.auth)
      .send({ clave: 'empresa.porcentaje', valor: '25', vigente_desde: fechaLocal(1) });
    expect(nuevo.status).toBe(201);

    await servicio60(hoy);
    const deHoy = (await liquidacion(hoy)).por_moto[0]!;
    expect(deHoy).toMatchObject({
      pct_empresa: '20.00',
      valor_venta: '400000.00',
      ingreso_empresa: '80000.00',
    });

    // Mañana: la jornada congela el snapshot vigente en su fecha.
    const snapshot = await e.app.get(SnapshotService).vigente(fechaLocal(1));
    expect(snapshot.parametros['empresa.porcentaje']).toBe('25');
    const { rows } = await e.db.query<{ id: string }>(
      `INSERT INTO alquiler.jornada (fecha, parametros_snapshot, abierta_por, planillero_id)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [fechaLocal(1), JSON.stringify(snapshot), adm.id, f.planillero.empleadoId],
    );
    const manana = rows[0]!.id;
    await e.db.query(
      `INSERT INTO alquiler.jornada_moto (jornada_id, moto_id, gasolina_inicial_pct, motorista_id)
       VALUES ($1, $2, 80, $3)`,
      [manana, f.motos[0]!.id, f.motoristas[0]!.empleadoId],
    );
    await servicio60(manana);
    const deManana = (await liquidacion(manana)).por_moto[0]!;
    expect(deManana).toMatchObject({
      pct_empresa: '25.00',
      ingreso_empresa: '100000.00',
      neto: '300000.00',
    });
    // Hoy no cambia.
    expect((await liquidacion(hoy)).por_moto[0]!.ingreso_empresa).toBe('80000.00');
  });
});
