// Migración 20261230000100 sobre una base con datos: la regla nueva de la planillera empieza el primer día sin
// jornada, lo anterior queda en el historial y deshacerla lo devuelve.
import { readFile } from 'node:fs/promises';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type BaseDePrueba, levantarBase, seccionUp } from './contenedor.js';
import { crearEscenario } from './datos.js';

const ARCHIVO = new URL(
  '../migraciones/20261230000100_cambio_moto_exceso_planillera.sql',
  import.meta.url,
);
let base: BaseDePrueba;
let c: pg.Client;
let sube: string;
let baja: string;

beforeAll(async () => {
  base = await levantarBase();
  c = await base.conectar();
  const sql = await readFile(ARCHIVO, 'utf8');
  sube = seccionUp(sql);
  baja = sql.slice(sql.indexOf('-- migrate:down'));
}, 180_000);

afterAll(async () => {
  await c?.end();
  await base?.detener();
});

const vigencias = async () => {
  const parametros = await c.query(
    `SELECT clave, valor, vigente_desde::text AS desde, vigente_hasta::text AS hasta
       FROM alquiler.parametro WHERE clave LIKE 'planillera.%' ORDER BY clave, vigente_desde`,
  );
  const tramos = await c.query(
    `SELECT minutos_hasta AS hasta_min, valor::int AS valor, vigente_desde::text AS desde, vigente_hasta::text AS hasta
       FROM alquiler.tramo_pago_planillera ORDER BY vigente_desde, minutos_desde`,
  );
  return { parametros: parametros.rows, tramos: tramos.rows };
};

const ANTES = {
  parametros: [
    { clave: 'planillera.redondeo_hora', valor: 'arriba', desde: '2026-12-07', hasta: null },
  ],
  tramos: [
    { hasta_min: 180, valor: 35000, desde: '2026-12-07', hasta: null },
    { hasta_min: 240, valor: 50000, desde: '2026-12-07', hasta: null },
  ],
};
const despues = (dia: string) => ({
  parametros: [
    { clave: 'planillera.base', valor: 'jornada', desde: dia, hasta: null },
    { clave: 'planillera.redondeo_hora', valor: 'arriba', desde: '2026-12-07', hasta: dia },
    { clave: 'planillera.redondeo_hora', valor: 'proporcional', desde: dia, hasta: null },
  ],
  tramos: [
    { hasta_min: 180, valor: 35000, desde: '2026-12-07', hasta: dia },
    { hasta_min: 240, valor: 50000, desde: '2026-12-07', hasta: dia },
    { hasta_min: 180, valor: 35000, desde: dia, hasta: null },
  ],
});

describe('regla de la planillera en una base con datos', () => {
  it('rige desde hoy, o desde el día siguiente a la última jornada, y se puede deshacer', async () => {
    await c.query(baja);
    await c.query(`
      INSERT INTO alquiler.parametro (clave, valor, vigente_desde)
        VALUES ('planillera.redondeo_hora', '"arriba"', '2026-12-07');
      INSERT INTO alquiler.tramo_pago_planillera (minutos_desde, minutos_hasta, valor, vigente_desde)
        VALUES (1, 180, 35000, '2026-12-07'), (181, 240, 50000, '2026-12-07');`);
    expect(await vigencias()).toEqual(ANTES);

    const { rows: hoy } = await c.query<{ d: string }>(
      `SELECT (now() AT TIME ZONE 'America/Bogota')::date::text AS d`,
    );
    await c.query(sube);
    expect(await vigencias()).toEqual(despues(hoy[0]!.d));
    const motivos = await c.query(
      `SELECT nombre, a_mantenimiento FROM alquiler.motivo_cambio_moto ORDER BY id`,
    );
    expect(motivos.rows).toEqual([
      { nombre: 'FALLA MECÁNICA', a_mantenimiento: true },
      { nombre: 'OTRA', a_mantenimiento: false },
    ]);

    await c.query(baja);
    expect(await vigencias()).toEqual(ANTES);

    const esc = await crearEscenario(c);
    const { rows: siguiente } = await c.query<{ d: string }>(
      `SELECT (fecha + 1)::text AS d FROM alquiler.jornada WHERE id = $1`,
      [esc.jornadaId],
    );
    await c.query(sube);
    expect(await vigencias()).toEqual(despues(siguiente[0]!.d));
  });
});
