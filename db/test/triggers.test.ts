// T023 · Triggers de bloqueo, inmutabilidad, validación y auditoría (SRS 6.4, D-3) y permisos
// de los roles de base de datos (SRS 6.5), contra PostgreSQL 16 efímero.
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { levantarBase, type BaseDePrueba } from './contenedor.js';
import {
  cerrarJornada,
  codigoDeError,
  crearEscenario,
  crearPago,
  crearServicio,
  insertar,
  liquidacionValida,
} from './datos.js';

let base: BaseDePrueba;
let c: pg.Client;

beforeAll(async () => {
  base = await levantarBase();
  c = await base.conectar();
});

afterEach(async () => {
  // Deja la conexión como propietario y fuera de cualquier transacción abierta por una prueba.
  await c.query('ROLLBACK').catch(() => undefined);
  await c.query('RESET ROLE');
});

afterAll(async () => {
  await c?.end();
  await base?.detener();
});

/** Ejecuta la operación como el rol de la API (app_runtime) dentro de una transacción. */
async function comoRuntime<T>(fn: () => Promise<T>): Promise<T> {
  await c.query('BEGIN');
  await c.query('SET LOCAL ROLE app_runtime');
  try {
    const resultado = await fn();
    await c.query('COMMIT');
    return resultado;
  } catch (error) {
    await c.query('ROLLBACK');
    throw error;
  }
}

describe('bloqueo de la jornada cerrada y prohibición de borrado', () => {
  it('rechaza con P0001 la modificación de un pago de una jornada cerrada (CP-11)', async () => {
    const e = await crearEscenario(c);
    const servicio = await crearServicio(c, e);
    const pago = await crearPago(c, e, servicio);
    await cerrarJornada(c, e.jornadaId);

    const error = await codigoDeError(
      comoRuntime(() =>
        c.query(`UPDATE alquiler.pago SET referencia = 'ABCD1234' WHERE id = $1`, [pago]),
      ),
    );
    expect(error.code).toBe('P0001');
  });

  it('rechaza con P0001 un pago nuevo en una jornada cerrada', async () => {
    const e = await crearEscenario(c);
    const servicio = await crearServicio(c, e);
    await cerrarJornada(c, e.jornadaId);
    expect((await codigoDeError(crearPago(c, e, servicio))).code).toBe('P0001');
  });

  it('rechaza con P0002 el borrado físico de un servicio, aun con la jornada abierta', async () => {
    const e = await crearEscenario(c);
    const servicio = await crearServicio(c, e);
    const error = await codigoDeError(
      c.query('DELETE FROM alquiler.servicio WHERE id = $1', [servicio]),
    );
    expect(error.code).toBe('P0002');
  });

  it('el rol de la API ni siquiera tiene permiso de borrar servicios', async () => {
    const e = await crearEscenario(c);
    const servicio = await crearServicio(c, e);
    const error = await codigoDeError(
      comoRuntime(() => c.query('DELETE FROM alquiler.servicio WHERE id = $1', [servicio])),
    );
    expect(error.code).toBe('42501');
  });

  it('rechaza con P0001 una firma nueva en una jornada cerrada (D-3)', async () => {
    const e = await crearEscenario(c);
    await cerrarJornada(c, e.jornadaId);
    const error = await codigoDeError(
      insertar(c, 'alquiler.firma_jornada', {
        jornada_id: e.jornadaId,
        version_liquidacion: 1,
        etapa: 'aprobacion',
        usuario_id: e.usuarioId,
        hash_resumen: 'b'.repeat(64),
      }),
    );
    expect(error.code).toBe('P0001');
  });

  it('rechaza con P0001 una foto nueva en una novedad de jornada cerrada (D-3)', async () => {
    const e = await crearEscenario(c);
    const tipo = await c.query<{ id: number }>(
      `INSERT INTO alquiler.tipo_novedad (codigo, nombre) VALUES ($1, 'Daño de prueba') RETURNING id`,
      [`dano${randomUUID().slice(0, 8)}`],
    );
    const novedad = randomUUID();
    await insertar(c, 'alquiler.novedad', {
      id: novedad,
      jornada_id: e.jornadaId,
      tipo_novedad_id: tipo.rows[0]!.id,
      descripcion: 'Golpe en el casco de babor',
      reportado_por: e.usuarioId,
    });
    const archivo = async () =>
      (
        await insertar(c, 'alquiler.archivo', {
          tipo: 'foto_novedad',
          clave_objeto: `prueba/${randomUUID()}.jpg`,
          mime: 'image/jpeg',
          tamano_bytes: 1024,
          sha256: 'c'.repeat(64),
        })
      ).rows[0].id as string;

    // Con la jornada abierta se acepta; con la jornada cerrada, no.
    await insertar(c, 'alquiler.novedad_archivo', {
      novedad_id: novedad,
      archivo_id: await archivo(),
    });
    await cerrarJornada(c, e.jornadaId);
    const error = await codigoDeError(
      insertar(c, 'alquiler.novedad_archivo', { novedad_id: novedad, archivo_id: await archivo() }),
    );
    expect(error.code).toBe('P0001');
    const borrado = await codigoDeError(
      c.query('DELETE FROM alquiler.novedad_archivo WHERE novedad_id = $1', [novedad]),
    );
    expect(borrado.code).toBe('P0002');
  });
});

describe('inmutabilidad de la liquidación', () => {
  it('la liquidación por moto no cambia (P0003), salvo su marca de vigencia', async () => {
    const e = await crearEscenario(c);
    const { rows } = await insertar(c, 'alquiler.liquidacion_moto', liquidacionValida(e));
    const id = rows[0].id as string;

    const error = await codigoDeError(
      c.query('UPDATE alquiler.liquidacion_moto SET galones = 2 WHERE id = $1', [id]),
    );
    expect(error.code).toBe('P0003');

    await c.query('UPDATE alquiler.liquidacion_moto SET vigente = false WHERE id = $1', [id]);
    const despues = await c.query('SELECT vigente FROM alquiler.liquidacion_moto WHERE id = $1', [
      id,
    ]);
    expect(despues.rows[0].vigente).toBe(false);

    expect(
      (await codigoDeError(c.query('DELETE FROM alquiler.liquidacion_moto WHERE id = $1', [id])))
        .code,
    ).toBe('P0002');
  });

  it('en la línea de beneficiario solo cambian los datos de la transferencia', async () => {
    const e = await crearEscenario(c);
    const { rows } = await insertar(c, 'alquiler.liquidacion_beneficiario', {
      jornada_id: e.jornadaId,
      version: 1,
      tipo: 'dueno',
      dueno_id: e.duenoId,
      valor: 184000,
    });
    const id = rows[0].id as string;

    const error = await codigoDeError(
      c.query('UPDATE alquiler.liquidacion_beneficiario SET valor = 190000 WHERE id = $1', [id]),
    );
    expect(error.code).toBe('P0003');

    await c.query(
      `UPDATE alquiler.liquidacion_beneficiario
       SET estado_transferencia = 'transferido', referencia = 'TRF-0001', transferido_en = now()
       WHERE id = $1`,
      [id],
    );
  });
});

describe('validaciones de gastos y tanqueos', () => {
  it('rechaza con P0004 un gasto que entra en la liquidación sin moto', async () => {
    const e = await crearEscenario(c);
    const tipo = await c.query<{ id: number }>(
      `INSERT INTO alquiler.tipo_gasto (codigo, nombre, columna_liquidacion)
       VALUES ($1, 'Almuerzo de prueba', 'almuerzo') RETURNING id`,
      [`alm${randomUUID().slice(0, 8)}`],
    );
    const error = await codigoDeError(
      insertar(c, 'alquiler.gasto', {
        id: randomUUID(),
        jornada_id: e.jornadaId,
        tipo_gasto_id: tipo.rows[0]!.id,
        valor: 15000,
        descripcion: 'Almuerzo del motorista',
      }),
    );
    expect(error.code).toBe('P0004');
  });

  it('rechaza con P0005 un tanqueo que supera la capacidad del tanque', async () => {
    const e = await crearEscenario(c); // tanque de 18,5 galones
    const tanqueo = (galones: number) =>
      insertar(c, 'alquiler.tanqueo', {
        id: randomUUID(),
        jornada_id: e.jornadaId,
        moto_id: e.motoId,
        galones,
        precio_galon: 17500,
      });
    expect((await codigoDeError(tanqueo(18.6))).code).toBe('P0005');
    const { rows } = await tanqueo(18.5);
    expect(rows[0].valor).toBe('323750.00');
  });
});

describe('auditoría', () => {
  it('toda escritura deja una fila con el usuario, el dispositivo, la IP y el motivo del contexto', async () => {
    const e = await crearEscenario(c);
    const dispositivo = randomUUID();
    await c.query(`INSERT INTO alquiler.dispositivo (id, nombre) VALUES ($1, 'Celular de playa')`, [
      dispositivo,
    ]);
    const servicio = randomUUID();
    await comoRuntime(async () => {
      await c.query(
        `SELECT set_config('app.usuario_id', $1, true), set_config('app.dispositivo_id', $2, true),
                set_config('app.ip', '10.0.0.7', true), set_config('app.motivo', 'Prueba T023', true)`,
        [e.usuarioId, dispositivo],
      );
      await c.query(
        `INSERT INTO alquiler.servicio (id, jornada_id, moto_id, plan_tarifa_id, minutos_contratados,
           valor_plan, valor_minuto, motorista_id)
         VALUES ($1, $2, $3, $4, 15, 120000, 8000, $5)`,
        [servicio, e.jornadaId, e.motoId, e.planId, e.motoristaId],
      );
      await c.query(`UPDATE alquiler.servicio SET personas = 2 WHERE id = $1`, [servicio]);
    });

    const { rows } = await c.query(
      `SELECT accion, usuario_id, dispositivo_id, host(ip) AS ip, motivo, antes, despues
       FROM auditoria.registro WHERE tabla = 'servicio' AND registro_id = $1 ORDER BY id`,
      [servicio],
    );
    expect(rows.map((r) => r.accion)).toEqual(['I', 'U']);
    for (const r of rows) {
      expect(r).toMatchObject({
        usuario_id: e.usuarioId,
        dispositivo_id: dispositivo,
        ip: '10.0.0.7',
        motivo: 'Prueba T023',
      });
    }
    expect(rows[1].antes.personas).toBe(1);
    expect(rows[1].despues.personas).toBe(2);
  });

  it('no guarda los hashes de contraseña ni de PIN en la auditoría', async () => {
    const e = await crearEscenario(c);
    const { rows } = await c.query(
      `SELECT despues FROM auditoria.registro WHERE tabla = 'usuario' AND registro_id = $1`,
      [e.usuarioId],
    );
    expect(rows[0].despues).not.toHaveProperty('password_hash');
    expect(rows[0].despues).not.toHaveProperty('pin_hash');
  });

  it('el rol de la API no puede modificar ni borrar la auditoría (CP-15)', async () => {
    await crearEscenario(c);
    const actualizar = await codigoDeError(
      comoRuntime(() => c.query(`UPDATE auditoria.registro SET motivo = 'alterado'`)),
    );
    expect(actualizar.code).toBe('42501');
    const borrar = await codigoDeError(
      comoRuntime(() => c.query('DELETE FROM auditoria.registro')),
    );
    expect(borrar.code).toBe('42501');
    const vaciar = await codigoDeError(comoRuntime(() => c.query('TRUNCATE auditoria.registro')));
    expect(vaciar.code).toBe('42501');
  });

  it('impide reasignar jornada_id desde una jornada cerrada hacia una abierta (SEG-02)', async () => {
    const e1 = await crearEscenario(c);
    const e2 = await crearEscenario(c);
    const servicio = await crearServicio(c, e1);
    const pago = await crearPago(c, e1, servicio);
    await cerrarJornada(c, e1.jornadaId);

    const err = await codigoDeError(
      comoRuntime(() =>
        c.query(`UPDATE alquiler.pago SET jornada_id = $1 WHERE id = $2`, [e2.jornadaId, pago]),
      ),
    );
    expect(err.code).toBe('P0001');
  });

  it('app_reportes no puede leer password_hash, pin_hash ni alquiler.sesion (SEG-02)', async () => {
    await crearEscenario(c);
    const comoReportes = async <T>(fn: () => Promise<T>): Promise<T> => {
      await c.query('BEGIN');
      await c.query('SET LOCAL ROLE app_reportes');
      try {
        const res = await fn();
        await c.query('COMMIT');
        return res;
      } catch (error) {
        await c.query('ROLLBACK');
        throw error;
      }
    };
    const permitida = await comoReportes(() =>
      c.query(`SELECT id, usuario, nombre_completo, rol FROM alquiler.usuario LIMIT 1`),
    );
    expect(permitida.rows.length).toBeGreaterThan(0);

    const errHash = await codigoDeError(
      comoReportes(() => c.query(`SELECT password_hash FROM alquiler.usuario LIMIT 1`)),
    );
    expect(errHash.code).toBe('42501');
    const errPin = await codigoDeError(
      comoReportes(() => c.query(`SELECT pin_hash FROM alquiler.usuario LIMIT 1`)),
    );
    expect(errPin.code).toBe('42501');
    const errSesion = await codigoDeError(
      comoReportes(() => c.query(`SELECT id FROM alquiler.sesion LIMIT 1`)),
    );
    expect(errSesion.code).toBe('42501');
  });

  it('liquidacion_version es inmutable y fn_anonimizar_clientes rechaza fechas futuras (Ola 2)', async () => {
    const e = await crearEscenario(c);
    await c.query(
      `INSERT INTO alquiler.liquidacion_version (jornada_id, version, hash_calculo, resumen_final, motoristas, por_motorista_moto)
       VALUES ($1, 1, $2, '{}'::jsonb, '[]'::jsonb, '{}'::jsonb)`,
      [e.jornadaId, 'a'.repeat(64)],
    );
    const errUpd = await codigoDeError(
      c.query(`UPDATE alquiler.liquidacion_version SET hash_calculo = $1 WHERE jornada_id = $2`, [
        'b'.repeat(64),
        e.jornadaId,
      ]),
    );
    expect(errUpd.code).toBe('P0003');
    const errDel = await codigoDeError(
      c.query(`DELETE FROM alquiler.liquidacion_version WHERE jornada_id = $1`, [e.jornadaId]),
    );
    expect(errDel.code).toBe('P0002');
    const errFuturo = await codigoDeError(
      c.query(`SELECT alquiler.fn_anonimizar_clientes(current_date + 5)`),
    );
    expect(errFuturo.code).toBe('22023');
  });
});
