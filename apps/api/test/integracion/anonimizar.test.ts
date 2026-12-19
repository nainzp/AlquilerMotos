// T175 · RNF-17: a los 24 meses se borran nombre y teléfono del cliente, también en la auditoría, sin abrir
// ningún otro cambio en las jornadas cerradas.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  AnonimizarClientesTrabajo,
  restarMeses,
} from '../../src/trabajos/anonimizar-clientes.trabajo.js';
import { cargarSemillas, type Entorno, fechaLocal, levantarEntorno } from '../apoyo/entorno.js';
import { jornadaDirecta, planes, prepararFlota } from '../apoyo/operacion.js';

let e: Entorno;

beforeAll(async () => {
  e = await levantarEntorno();
  await cargarSemillas(e);
}, 180_000);

afterAll(async () => {
  await e?.cerrar();
});

/** Servicio con datos del cliente en una jornada de hace `dias` días, cerrada después de registrarlo. */
async function servicioCerrado(dias: number): Promise<string> {
  const f = await prepararFlota(e, 1);
  const jornada = await jornadaDirecta(e, -dias, 'abierta', f.jefe.id);
  const id = randomUUID();
  await e.db.query(
    `INSERT INTO alquiler.servicio (id, jornada_id, moto_id, plan_tarifa_id, minutos_contratados, valor_plan,
       valor_minuto, motorista_id, cliente_nombre, cliente_telefono, creado_por)
     VALUES ($1, $2, $3, $4, 15, 120000, 8000, $5, 'Ana Cliente', '3001234567', $6)`,
    [id, jornada, f.motos[0]!.id, (await planes(e)).de15, f.motoristas[0]!.empleadoId!, f.jefe.id],
  );
  await e.db.query(
    `UPDATE alquiler.jornada SET estado = 'cerrada', cerrada_en = now() WHERE id = $1`,
    [jornada],
  );
  return id;
}

const cliente = async (id: string) =>
  (
    await e.db.query<{ cliente_nombre: string | null; cliente_telefono: string | null }>(
      `SELECT cliente_nombre, cliente_telefono FROM alquiler.servicio WHERE id = $1`,
      [id],
    )
  ).rows[0]!;

describe('anonimización de clientes', () => {
  it('resta meses con fin de mes', () => {
    expect(restarMeses('2026-12-19', 24)).toBe('2024-12-19');
    expect(restarMeses('2026-03-31', 1)).toBe('2026-02-28');
    expect(restarMeses('2026-01-15', 13)).toBe('2024-12-15');
  });

  it('borra nombre y teléfono de más de 24 meses, también en la auditoría', async () => {
    const viejo = await servicioCerrado(800);
    const reciente = await servicioCerrado(300);

    const total = await e.app.get(AnonimizarClientesTrabajo).ejecutar(fechaLocal());
    expect(total).toBeGreaterThanOrEqual(1);
    expect(await cliente(viejo)).toEqual({ cliente_nombre: null, cliente_telefono: null });
    expect(await cliente(reciente)).toEqual({
      cliente_nombre: 'Ana Cliente',
      cliente_telefono: '3001234567',
    });

    const auditoria = await e.db.query<{ texto: string; motivo: string | null }>(
      `SELECT coalesce(antes::text, '') || coalesce(despues::text, '') AS texto, motivo
         FROM auditoria.registro WHERE tabla = 'servicio' AND registro_id = $1 ORDER BY id`,
      [viejo],
    );
    expect(auditoria.rows.length).toBeGreaterThanOrEqual(2);
    for (const r of auditoria.rows) {
      expect(r.texto).not.toContain('Ana Cliente');
      expect(r.texto).not.toContain('3001234567');
    }
    expect(auditoria.rows.at(-1)!.motivo).toContain('RNF-17');

    // La del servicio reciente sigue intacta.
    const intacta = await e.db.query<{ texto: string }>(
      `SELECT despues::text AS texto FROM auditoria.registro WHERE tabla = 'servicio' AND registro_id = $1`,
      [reciente],
    );
    expect(intacta.rows[0]!.texto).toContain('Ana Cliente');
  });

  it('la jornada cerrada sigue bloqueada para cualquier otro cambio', async () => {
    const id = await servicioCerrado(900);
    await expect(
      e.db.query(`UPDATE alquiler.servicio SET personas = 2 WHERE id = $1`, [id]),
    ).rejects.toThrow(/cerrada/);
    await expect(
      e.db.query(
        `UPDATE alquiler.servicio SET cliente_nombre = NULL, cliente_telefono = NULL, personas = 2
          WHERE id = $1`,
        [id],
      ),
    ).rejects.toThrow(/cerrada/);
    await expect(
      e.db.query(`UPDATE alquiler.servicio SET cliente_nombre = 'Otro' WHERE id = $1`, [id]),
    ).rejects.toThrow(/cerrada/);
  });

  it('respeta el parámetro de meses', async () => {
    const id = await servicioCerrado(400);
    const hoy = fechaLocal();
    await e.db.query(
      `UPDATE alquiler.parametro SET vigente_hasta = $1::date
        WHERE clave = 'clientes.meses_anonimizacion' AND vigente_hasta IS NULL`,
      [hoy],
    );
    await e.db.query(
      `INSERT INTO alquiler.parametro (clave, valor, vigente_desde) VALUES ('clientes.meses_anonimizacion', '12', $1)`,
      [hoy],
    );
    await e.app.get(AnonimizarClientesTrabajo).ejecutar(hoy);
    expect((await cliente(id)).cliente_nombre).toBeNull();
  });
});
