// T156 · Consulta del dueño (RF-051, D-01 y D-02): el mes y la liquidación del día, solo de sus motos; lo
// ajeno responde 403 y queda en la auditoría; la preliminar, solo si `dueno.ve_preliminar`.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LiquidacionDueno, ListadoNotificaciones, ResumenDueno } from '@malibu/contratos';
import { cerrarJornada, medios, type Medios, sembrarEjemplo3 } from '../apoyo/cierre.js';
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
let sec: Sesion;
let dueno: Sesion;
let otro: Sesion;
let f: Flota;
let m: Medios;
let jornadaId: string;

beforeAll(async () => {
  e = await levantarEntorno();
  await cargarSemillas(e);
  adm = await conSesion(e, 'administrador');
  sec = await conSesion(e, 'secretaria');
  dueno = await conSesion(e, 'dueno');
  otro = await conSesion(e, 'dueno');
  f = await prepararFlota(e, 2);
  m = await medios(e);
  // La primera moto (la del ejemplo 3) es de `dueno`; la segunda, de `otro`.
  for (const [i, d] of [dueno, otro].entries()) {
    await e.db.query(`UPDATE alquiler.moto SET dueno_id = $1 WHERE id = $2`, [
      d.duenoId,
      f.motos[i]!.id,
    ]);
  }
  jornadaId = await abrirJornada(e, f);
  await sembrarEjemplo3(e, f, await planes(e), m, sec, jornadaId);
}, 180_000);

afterAll(async () => {
  await e?.cerrar();
});

const mes = fechaLocal().slice(0, 7);
const resumen = (s: Sesion, q = '') => e.http().get(`/api/v1/dueno/resumen${q}`).set(s.auth);
const dia = (s: Sesion, q = '', id = jornadaId) =>
  e.http().get(`/api/v1/dueno/liquidaciones/${id}${q}`).set(s.auth);
const accesosDenegados = async (s: Sesion) => {
  const { rows } = await e.db.query<{ n: string }>(
    `SELECT count(*) AS n FROM auditoria.evento_seguridad
      WHERE tipo = 'acceso_denegado' AND usuario_id = $1`,
    [s.id],
  );
  return Number(rows[0]!.n);
};
const verPreliminar = (valor: boolean) =>
  e.db.query(
    `UPDATE alquiler.jornada SET parametros_snapshot =
       jsonb_set(parametros_snapshot, '{parametros,dueno.ve_preliminar}', $1::jsonb) WHERE id = $2`,
    [JSON.stringify(valor), jornadaId],
  );

describe('jornada abierta', () => {
  it('sin `dueno.ve_preliminar` no ve la preliminar', async () => {
    await verPreliminar(false);
    const r = await dia(dueno);
    expect(r.status).toBe(403);
    expect(r.body.codigo).toBe('PRELIMINAR_NO_VISIBLE');
    expect(ResumenDueno.parse((await resumen(dueno)).body).dias).toEqual([]);
  });

  it('con el parámetro en verdadero la ve, marcada y sin sumar al mes', async () => {
    await verPreliminar(true);
    const l = LiquidacionDueno.parse((await dia(dueno)).body);
    expect(l).toMatchObject({ tipo: 'preliminar', total: '270080.00', transferencia: null });
    expect(l.pdf).toBeNull();
    const r = ResumenDueno.parse((await resumen(dueno)).body);
    expect(r.dias).toHaveLength(1);
    expect(r.dias[0]).toMatchObject({ tipo: 'preliminar', ingreso_dueno: '270080.00' });
    expect(r.kpis.ingreso_dueno).toBe('0.00');
    await verPreliminar(false);
  });
});

describe('jornada cerrada', () => {
  beforeAll(() => cerrarJornada(e, jornadaId, m, { jefe: f.jefe, sec, adm }), 60_000);

  it('ve la liquidación definitiva de sus motos y nada de las demás', async () => {
    const r = await dia(dueno);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const l = LiquidacionDueno.parse(r.body);
    expect(l.tipo).toBe('definitiva');
    expect(l.por_moto.map((x) => x.moto.id)).toEqual([f.motos[0]!.id]);
    expect(l.total).toBe('270080.00');
    expect(l.servicios).toHaveLength(3);
    expect(l.servicios.reduce((t, s) => t + Number(s.valor_total), 0)).toBe(672_000);
    expect(l.transferencia).toMatchObject({ estado: 'pendiente', valor: '270080.00' });
    expect(l.saldo_fondo).toBe('6752.00');
    expect(JSON.stringify(r.body)).not.toContain(f.motos[1]!.nombre);
    // La parte de cada motorista no es asunto del dueño.
    expect(r.body.por_moto[0].por_motorista).toBeUndefined();
    const pdf = await e.http().get(`/api/v1${l.pdf}`).set(dueno.auth);
    expect(pdf.status).toBe(200);
  });

  it('RF-051: una moto ajena responde 403 y queda en la auditoría', async () => {
    const antes = await accesosDenegados(dueno);
    const ajena = `?moto_id=${f.motos[1]!.id}`;
    for (const r of [await dia(dueno, ajena), await resumen(dueno, ajena)]) {
      expect(r.status).toBe(403);
      expect(r.body.codigo).toBe('FUERA_DE_ALCANCE');
    }
    expect((await accesosDenegados(dueno)) - antes).toBe(2);
    const tercero = await conSesion(e, 'dueno');
    expect((await dia(tercero)).status).toBe(403);
    expect(await accesosDenegados(tercero)).toBe(1);
    expect((await dia(dueno, '', randomUUID())).status).toBe(404);
  });

  it('solo el dueño usa estos endpoints', async () => {
    for (const s of [adm, sec, f.jefe, f.motoristas[0]!]) {
      expect((await resumen(s)).status).toBe(403);
      expect((await dia(s)).status).toBe(403);
    }
  });

  it('los indicadores del mes siguen la transferencia, y el dueño recibe el aviso', async () => {
    const antes = ResumenDueno.parse((await resumen(dueno, `?mes=${mes}`)).body);
    expect(antes.kpis).toEqual({
      ventas: '672000.00',
      ingreso_dueno: '270080.00',
      transferido: '0.00',
      pendiente: '270080.00',
    });
    const linea = await e.db.query<{ id: string }>(
      `SELECT id FROM alquiler.liquidacion_beneficiario
        WHERE jornada_id = $1 AND dueno_id = $2 AND vigente`,
      [jornadaId, dueno.duenoId],
    );
    const t = await e
      .http()
      .post(`/api/v1/beneficiarios/${linea.rows[0]!.id}/transferencia`)
      .set(sec.auth)
      .send({ referencia: 'TRF-001', transferido_en: new Date().toISOString() });
    expect(t.status, JSON.stringify(t.body)).toBe(200);
    const r = ResumenDueno.parse((await resumen(dueno, `?moto_id=${f.motos[0]!.id}`)).body);
    expect(r.kpis).toMatchObject({ transferido: '270080.00', pendiente: '0.00' });
    expect(r.dias[0]!.transferencia).toBe('transferido');

    const campana = async (s: Sesion) =>
      ListadoNotificaciones.parse((await e.http().get('/api/v1/notificaciones').set(s.auth)).body);
    const n = await campana(dueno);
    expect(n.datos.map((x) => x.tipo)).toEqual(['transferencia', 'liquidacion_dueno']);
    expect(n.no_leidas).toBe(2);
    expect(n.datos[0]!.enlace).toBe(`/dueno/liquidaciones/${jornadaId}`);
    expect((await campana(otro)).datos.map((x) => x.tipo)).toEqual(['liquidacion_dueno']);
  });

  it('un mes sin movimiento sale en cero, y el mes debe ser válido', async () => {
    const r = ResumenDueno.parse((await resumen(dueno, '?mes=2025-01')).body);
    expect(r.dias).toEqual([]);
    expect(r.kpis.ventas).toBe('0.00');
    expect((await resumen(dueno, '?mes=2025-13')).status).toBe(400);
  });
});
