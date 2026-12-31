// T050, T051 · Cola pg-boss sobre la base (esquema pgboss) y snapshot vigente de la configuración.
import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { UnidadDeTrabajo } from '../../src/bd/unidad-trabajo.js';
import { SnapshotService } from '../../src/modulos/configuracion/snapshot.service.js';
import { TrabajosService } from '../../src/trabajos/trabajos.service.js';
import { type Entorno, levantarEntorno } from '../apoyo/entorno.js';

let e: Entorno;

beforeAll(async () => {
  e = await levantarEntorno();
  await e.db.query(
    await readFile(new URL('../../../../db/semillas/01_catalogos.sql', import.meta.url), 'utf8'),
  );
}, 180_000);

afterAll(async () => {
  await e?.cerrar();
});

describe('trabajos', () => {
  it('sin cola, ejecuta el trabajo en el mismo proceso', async () => {
    const trabajos = new TrabajosService(e.config);
    const recibidos: object[] = [];
    trabajos.registrar('prueba', async (d: { n: number }) => void recibidos.push(d));
    await trabajos.onApplicationBootstrap();
    expect(trabajos.activa).toBe(false);
    expect(await trabajos.encolar('prueba', { n: 1 })).toBeNull();
    expect(recibidos).toEqual([{ n: 1 }]);
    await expect(trabajos.encolar('otra', {})).rejects.toThrow(/No hay manejador/);
    expect(() => trabajos.registrar('prueba', async () => undefined)).toThrow(/ya tiene manejador/);
  });

  it('con pg-boss, encola y procesa como app_runtime en el esquema pgboss', async () => {
    const trabajos = new TrabajosService({ ...e.config, TRABAJOS_DESACTIVADOS: 'false' });
    let resolver: (d: unknown) => void = () => undefined;
    const procesado = new Promise((r) => (resolver = r));
    trabajos.registrar('pdf-cierre', async (d) => resolver(d));
    await trabajos.onApplicationBootstrap();
    try {
      expect(trabajos.activa).toBe(true);
      const id = await trabajos.encolar('pdf-cierre', { jornada_id: 'j-1' });
      expect(id).toEqual(expect.any(String));
      await expect(procesado).resolves.toEqual({ jornada_id: 'j-1' });
    } finally {
      await trabajos.onModuleDestroy();
    }
  }, 60_000);
});

describe('snapshot vigente', () => {
  it('arma el snapshot con parámetros, planes, tramos y el porcentaje de cada moto activa', async () => {
    const { rows: d } = await e.db.query<{ id: string }>(
      `INSERT INTO alquiler.dueno (nombre_completo, tipo_documento, numero_documento) VALUES ('Dueño Snapshot', 'CC', '91111111') RETURNING id`,
    );
    const { rows: m } = await e.db.query<{ id: string }>(
      `INSERT INTO alquiler.moto (nombre, codigo, dueno_id, capacidad_tanque_gal, porcentaje_empresa)
       VALUES ('MOTO A', 'MA', $1, 16, 25), ('MOTO B', 'MB', $1, 16, NULL) RETURNING id`,
      [d[0]!.id],
    );
    const snapshot = await e.app.get(SnapshotService).vigente('2026-12-08');
    expect(snapshot.parametros).toMatchObject({
      'empresa.porcentaje': '20',
      'tarifa.valor_minuto': '8000',
      'tarifa.repite_bloque_60': true,
      'motorista.retiene_ahorro': true,
      'exceso.redondeo': 'arriba',
      'planillera.base': 'jornada',
      'planillera.redondeo_hora': 'media_hora',
      'planillera.reparto': 'iguales_por_moto',
      'planillera.reparto_multiplo': '5000',
      'almuerzo.reparto': 'uno_por_moto',
      'alerta.minutos_previos': 3,
    });
    expect(snapshot.planes.map((p) => [p.minutos, p.valor])).toEqual([
      [15, '120000.00'],
      [60, '400000.00'],
    ]);
    expect(snapshot.tramos_planillera).toEqual([{ desde: 1, hasta: 180, valor: '35000.00' }]);
    expect(snapshot.porcentaje_empresa_por_moto[m[0]!.id]).toBe('25.00');
    expect(snapshot.porcentaje_empresa_por_moto[m[1]!.id]).toBe('20');
  });

  it('una fecha sin configuración vigente responde 422 CONFIGURACION_INCOMPLETA', async () => {
    const unidad = e.app.get(UnidadDeTrabajo);
    await expect(
      unidad.ejecutar({}, () => e.app.get(SnapshotService).vigente('2020-01-01')),
    ).rejects.toMatchObject({ estado: 422, codigo: 'CONFIGURACION_INCOMPLETA' });
  });
});
