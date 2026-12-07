// T022 · Restricciones del esquema (SRS 6.3) contra PostgreSQL 16 efímero.
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { levantarBase, type BaseDePrueba } from './contenedor.js';
import {
  codigoDeError,
  crearEscenario,
  crearServicio,
  insertar,
  liquidacionValida,
  unico,
} from './datos.js';

let base: BaseDePrueba;
let c: pg.Client;

beforeAll(async () => {
  base = await levantarBase();
  c = await base.conectar();
});

afterAll(async () => {
  await c?.end();
  await base?.detener();
});

describe('restricciones del esquema', () => {
  it('rechaza un nombre de moto que no está en forma canónica', async () => {
    const e = await crearEscenario(c);
    for (const nombre of ['Miss Nataly II', 'MISS  NATALY II', ' MISS NATALY II']) {
      const error = await codigoDeError(
        c.query(
          `INSERT INTO alquiler.moto (nombre, codigo, dueno_id, capacidad_tanque_gal)
           VALUES ($1, $2, $3, 16)`,
          [nombre, `N${unico()}`, e.duenoId],
        ),
      );
      expect(error).toMatchObject({ code: '23514', constraint: 'ck_moto_nombre_canonico' });
    }
  });

  it('rechaza el mismo documento para dos dueños', async () => {
    const documento = `5${String(unico()).padStart(7, '0')}`;
    const insertarDueno = () =>
      c.query(
        `INSERT INTO alquiler.dueno (nombre_completo, tipo_documento, numero_documento)
         VALUES ('Dueño Repetido', 'CC', $1)`,
        [documento],
      );
    await insertarDueno();
    expect(await codigoDeError(insertarDueno())).toMatchObject({
      code: '23505',
      constraint: 'uq_dueno_documento',
    });
  });

  it('rechaza vigencias solapadas de un mismo parámetro', async () => {
    const clave = `prueba.solape_${unico()}`;
    await c.query(
      `INSERT INTO alquiler.parametro (clave, valor, vigente_desde, vigente_hasta)
       VALUES ($1, '20', '2027-01-01', '2027-06-01')`,
      [clave],
    );
    const error = await codigoDeError(
      c.query(
        `INSERT INTO alquiler.parametro (clave, valor, vigente_desde) VALUES ($1, '25', '2027-05-01')`,
        [clave],
      ),
    );
    expect(error).toMatchObject({ code: '23P01', constraint: 'ex_parametro_solape' });
    // Una vigencia que empieza justo donde termina la anterior sí se acepta (rango [desde, hasta)).
    await c.query(
      `INSERT INTO alquiler.parametro (clave, valor, vigente_desde) VALUES ($1, '25', '2027-06-01')`,
      [clave],
    );
  });

  it('rechaza dos servicios en el agua en la misma moto (CP-10)', async () => {
    const e = await crearEscenario(c);
    const salida = '2030-01-01T15:00:00Z';
    await crearServicio(c, e, { estado: 'en_agua', salidaEn: salida });
    const error = await codigoDeError(crearServicio(c, e, { estado: 'en_agua', salidaEn: salida }));
    expect(error).toMatchObject({ code: '23505', constraint: 'ux_servicio_moto_en_agua' });
  });

  it('rechaza un valor de exceso que no es minutos de exceso × valor del minuto', async () => {
    const e = await crearEscenario(c);
    const id = await crearServicio(c, e);
    const error = await codigoDeError(
      c.query(
        `UPDATE alquiler.servicio SET minutos_exceso = 3, valor_exceso = 20000 WHERE id = $1`,
        [id],
      ),
    );
    expect(error).toMatchObject({ code: '23514', constraint: 'ck_servicio_exceso' });
    // 3 × $8.000 = $24.000 sí cumple.
    await c.query(
      `UPDATE alquiler.servicio SET minutos_exceso = 3, valor_exceso = 24000 WHERE id = $1`,
      [id],
    );
  });

  it('acepta la liquidación del ejemplo del cliente y rechaza una que no cumple la identidad', async () => {
    const e = await crearEscenario(c);
    await insertar(c, 'alquiler.liquidacion_moto', liquidacionValida(e));

    // Un ingreso del dueño que no cuadra con la venta rompe la identidad RN-09.
    const otra = await crearEscenario(c);
    const error = await codigoDeError(
      insertar(c, 'alquiler.liquidacion_moto', {
        ...liquidacionValida(otra),
        ingreso_dueno: 185000,
      }),
    );
    expect(error.code).toBe('23514');
    expect(error.constraint).toMatch(/^ck_liq_/);
  });

  it('rechaza un pago sin servicio ni registro de dron', async () => {
    const e = await crearEscenario(c);
    const error = await codigoDeError(
      c.query(
        `INSERT INTO alquiler.pago (id, jornada_id, concepto, medio_pago_id, valor)
         VALUES ($1, $2, 'plan', $3, 1000)`,
        [randomUUID(), e.jornadaId, e.medioPagoId],
      ),
    );
    expect(error).toMatchObject({ code: '23514', constraint: 'ck_pago_origen' });
  });

  it('la línea de ahorro retenido exige el motorista y suma en su saldo (P-L)', async () => {
    const e = await crearEscenario(c);
    const linea = (fila: Record<string, unknown>) =>
      insertar(c, 'alquiler.liquidacion_beneficiario', {
        jornada_id: e.jornadaId,
        version: 1,
        tipo: 'ahorro_motorista',
        estado_transferencia: 'no_aplica',
        ...fila,
      });
    expect(await codigoDeError(linea({ valor: 10000 }))).toMatchObject({
      code: '23514',
      constraint: 'ck_benef_empleado',
    });
    await linea({ empleado_id: e.motoristaId, valor: 10000 });
    const { rows } = await c.query(
      'SELECT retenido_acumulado FROM alquiler.v_ahorro_motorista WHERE empleado_id = $1',
      [e.motoristaId],
    );
    expect(rows[0].retenido_acumulado).toBe('10000.00');
  });

  it('el fondo de mantenimiento es una bolsa común con el aporte de cada moto como detalle (P-K)', async () => {
    const antes = (await c.query('SELECT saldo_acumulado FROM alquiler.v_fondo_mantenimiento'))
      .rows[0].saldo_acumulado as string;
    const [a, b] = [await crearEscenario(c), await crearEscenario(c)];
    for (const [e, valor] of [
      [a, 4600],
      [b, 2000],
    ] as const) {
      await insertar(c, 'alquiler.liquidacion_beneficiario', {
        jornada_id: e.jornadaId,
        version: 1,
        tipo: 'fondo_mantenimiento',
        moto_id: e.motoId,
        estado_transferencia: 'no_aplica',
        valor,
      });
    }
    const saldo = await c.query('SELECT saldo_acumulado FROM alquiler.v_fondo_mantenimiento');
    expect(saldo.rows).toHaveLength(1);
    expect(Number(saldo.rows[0].saldo_acumulado) - Number(antes)).toBe(6600);
    const aportes = await c.query(
      'SELECT moto_id, aportado FROM alquiler.v_fondo_mantenimiento_aportes WHERE moto_id = ANY($1)',
      [[a.motoId, b.motoId]],
    );
    expect(Object.fromEntries(aportes.rows.map((r) => [r.moto_id, r.aportado]))).toEqual({
      [a.motoId]: '4600.00',
      [b.motoId]: '2000.00',
    });
  });

  it('admite claves de parámetro con dígitos después del punto (D-12)', async () => {
    await c.query(
      `INSERT INTO alquiler.parametro (clave, valor, vigente_desde)
       VALUES ('prueba.repite_bloque_60', 'false', '2027-01-01')`,
    );
    const error = await codigoDeError(
      c.query(
        `INSERT INTO alquiler.parametro (clave, valor, vigente_desde)
         VALUES ('Prueba.mayuscula', '1', '2027-01-01')`,
      ),
    );
    expect(error.code).toBe('23514');
  });
});
