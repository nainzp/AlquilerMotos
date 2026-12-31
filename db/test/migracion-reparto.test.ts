// Migración 20261231000200 sobre una base con datos: medias horas y reparto como en la planilla desde el primer día
// sin jornada; deshacerla devuelve la regla anterior.
import { readFile } from 'node:fs/promises';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type BaseDePrueba, levantarBase, seccionUp } from './contenedor.js';
import { crearEscenario } from './datos.js';

const ARCHIVO = new URL('../migraciones/20261231000200_reparto_como_planilla.sql', import.meta.url);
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

const redondeo = async () =>
  (
    await c.query(
      `SELECT valor, vigente_desde::text AS desde, vigente_hasta::text AS hasta
         FROM alquiler.parametro WHERE clave = 'planillera.redondeo_hora' ORDER BY vigente_desde`,
    )
  ).rows;

describe('reparto como en la planilla', () => {
  it('rige desde el día siguiente a la última jornada; lo programado también cambia', async () => {
    await c.query(baja);
    const esc = await crearEscenario(c);
    await c.query(`
      INSERT INTO alquiler.parametro (clave, valor, vigente_desde, vigente_hasta) VALUES
        ('planillera.redondeo_hora', '"arriba"', '2026-12-07', '2026-12-30'),
        ('planillera.redondeo_hora', '"proporcional"', '2026-12-30', NULL)`);
    const { rows } = await c.query<{ d: string }>(
      `SELECT greatest((fecha + 1), (now() AT TIME ZONE 'America/Bogota')::date)::text AS d
         FROM alquiler.jornada WHERE id = $1`,
      [esc.jornadaId],
    );
    const d = rows[0]!.d;
    await c.query(sube);
    // El primer renglón nunca cambia; el vigente se corta en el primer día sin jornada.
    const filas = await redondeo();
    expect(filas[0]).toEqual({ valor: 'arriba', desde: '2026-12-07', hasta: '2026-12-30' });
    expect(filas.at(-1)).toEqual({ valor: 'media_hora', desde: d, hasta: null });
    const { rows: nuevos } = await c.query(
      `SELECT clave, valor FROM alquiler.parametro WHERE vigente_desde = $1
          AND clave <> 'planillera.redondeo_hora' ORDER BY clave`,
      [d],
    );
    expect(nuevos).toEqual([
      { clave: 'almuerzo.reparto', valor: 'uno_por_moto' },
      { clave: 'planillera.reparto', valor: 'iguales_por_moto' },
      { clave: 'planillera.reparto_multiplo', valor: 5000 },
    ]);

    await c.query(baja);
    expect((await redondeo()).at(-1)).toMatchObject({ valor: 'proporcional', hasta: null });
    await c.query(sube);

    // El reparto a mano va en pesos enteros, y con él la migración ya no se deshace.
    await c.query(
      `INSERT INTO alquiler.jornada_moto (jornada_id, moto_id, gasolina_inicial_pct)
       VALUES ($1, $2, 80) ON CONFLICT DO NOTHING`,
      [esc.jornadaId, esc.motoId],
    );
    const ajustar = (v: string) =>
      c.query(`UPDATE alquiler.jornada_moto SET planillera_ajuste = $1 WHERE jornada_id = $2`, [
        v,
        esc.jornadaId,
      ]);
    await expect(ajustar('10.5')).rejects.toThrow(/ck_jornada_moto_ajuste/);
    await ajustar('15000');
    await expect(c.query(baja)).rejects.toThrow(/repartos ajustados a mano/);
  });
});
