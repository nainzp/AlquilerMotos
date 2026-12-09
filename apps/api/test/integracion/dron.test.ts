// T105 · Producción del dron con sus pagos (RF-030, RN-10, RN-18, CP-20).
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ListadoDron, RegistroDronRespuesta } from '@malibu/contratos';
import { cargarSemillas, conSesion, type Entorno, levantarEntorno } from '../apoyo/entorno.js';
import {
  abrirJornada,
  esperado,
  type Flota,
  medio,
  prepararFlota,
  type Sesion,
} from '../apoyo/operacion.js';

let e: Entorno;
let adm: Sesion;
let sec: Sesion;
let f: Flota;
let efectivo: number;
let nequi: number;
let jornadaId: string;

beforeAll(async () => {
  e = await levantarEntorno();
  await cargarSemillas(e);
  adm = await conSesion(e, 'administrador');
  sec = await conSesion(e, 'secretaria');
  f = await prepararFlota(e, 1);
  efectivo = await medio(e, 'efectivo');
  nequi = await medio(e, 'nequi');
  jornadaId = await abrirJornada(e, f);
}, 180_000);

afterAll(async () => {
  await e?.cerrar();
});

const registrar = (s: Sesion, cuerpo: Record<string, unknown>) =>
  e.http().post('/api/v1/registros-dron').set(s.auth).send(cuerpo);

const pago = (medioId: number, valor: string, extra: Record<string, unknown> = {}) => ({
  id: randomUUID(),
  medio_pago_id: medioId,
  valor,
  ...extra,
});

describe('registro del dron (RF-030, CP-20)', () => {
  let registro: RegistroDronRespuesta;

  it('$300.000 en efectivo: empresa $60.000, operador $240.000 y esperado +$300.000', async () => {
    const antes = await esperado(e, jornadaId, efectivo);
    const r = await registrar(sec, {
      operador_nombre: 'Andrés Operador',
      descripcion: 'Video de tres grupos',
      valor_producido: '300000',
      pagos: [pago(efectivo, '300000')],
    });
    expect(r.status).toBe(201);
    registro = RegistroDronRespuesta.parse(r.body);
    expect(registro.pct_empresa).toBe('20.00');
    expect(registro.valor_empresa).toBe('60000.00');
    expect(registro.valor_operador).toBe('240000.00');
    expect(registro.recaudo_en_caja).toBe(true);
    expect(registro.pagos).toHaveLength(1);
    expect(registro.pagos[0]!.concepto).toBe('dron');
    expect(await esperado(e, jornadaId, efectivo)).toBe(antes + 300_000);
  });

  it('con recaudo en caja, la suma de los pagos debe igualar lo producido', async () => {
    const r = await registrar(sec, {
      operador_nombre: 'Andrés Operador',
      valor_producido: '200000',
      pagos: [pago(efectivo, '100000')],
    });
    expect(r.status).toBe(422);
    expect(r.body.codigo).toBe('PAGOS_NO_CUADRAN');
  });

  it('pagos mixtos: Nequi exige la referencia', async () => {
    const sinReferencia = await registrar(f.jefe, {
      operador_nombre: 'Andrés Operador',
      valor_producido: '150000',
      pagos: [pago(efectivo, '50000'), pago(nequi, '100000')],
    });
    expect(sinReferencia.body.codigo).toBe('REFERENCIA_REQUERIDA');
    const r = await registrar(f.jefe, {
      operador_nombre: 'Andrés Operador',
      valor_producido: '150000',
      pagos: [pago(efectivo, '50000'), pago(nequi, '100000', { referencia: 'NQ-77812' })],
    });
    expect(r.status).toBe(201);
    expect(r.body.valor_empresa).toBe('30000.00');
  });

  it('la planillera consulta pero no registra', async () => {
    const r = await registrar(f.planillero, {
      operador_nombre: 'Andrés Operador',
      valor_producido: '100000',
      pagos: [pago(efectivo, '100000')],
    });
    expect(r.status).toBe(403);
    const lista = await e.http().get('/api/v1/registros-dron').set(f.planillero.auth);
    expect(lista.status).toBe(200);
  });

  it('el listado trae los KPIs del día: producido y empresa', async () => {
    const r = await e.http().get(`/api/v1/registros-dron?jornada_id=${jornadaId}`).set(sec.auth);
    const l = ListadoDron.parse(r.body);
    expect(l.total).toBe(2);
    expect(l.kpis).toEqual({ producido: '450000.00', empresa: '90000.00', operador: '360000.00' });
  });

  it('sin recaudo en caja, solo se cobra lo de la empresa', async () => {
    await e.db.query(
      `UPDATE alquiler.jornada SET parametros_snapshot =
         jsonb_set(parametros_snapshot, '{parametros,dron.recaudo_en_caja}', 'false') WHERE id = $1`,
      [jornadaId],
    );
    try {
      const mal = await registrar(sec, {
        operador_nombre: 'Andrés Operador',
        valor_producido: '100000',
        pagos: [pago(efectivo, '100000')],
      });
      expect(mal.body.codigo).toBe('PAGOS_NO_CUADRAN');
      const r = await registrar(sec, {
        operador_nombre: 'Andrés Operador',
        valor_producido: '100000',
        pagos: [pago(efectivo, '20000')],
      });
      expect(r.status).toBe(201);
      expect(r.body.recaudo_en_caja).toBe(false);
    } finally {
      await e.db.query(
        `UPDATE alquiler.jornada SET parametros_snapshot =
           jsonb_set(parametros_snapshot, '{parametros,dron.recaudo_en_caja}', 'true') WHERE id = $1`,
        [jornadaId],
      );
    }
  });

  it('un cobro de dron no se registra suelto por POST /pagos', async () => {
    const r = await e.http().post('/api/v1/pagos').set(sec.auth).send({
      id: randomUUID(),
      registro_dron_id: registro.id,
      concepto: 'dron',
      medio_pago_id: efectivo,
      valor: '1000',
    });
    expect(r.body.codigo).toBe('PAGO_DRON_EN_REGISTRO');
  });

  it('anular (RN-18): la secretaria no; el ADM sí, con sus pagos, y el esperado vuelve', async () => {
    const motivo = { motivo: 'El operador registró el video dos veces' };
    const noSec = await e
      .http()
      .post(`/api/v1/registros-dron/${registro.id}/anular`)
      .set(sec.auth)
      .send(motivo);
    expect(noSec.status).toBe(403);

    const antes = await esperado(e, jornadaId, efectivo);
    const r = await e
      .http()
      .post(`/api/v1/registros-dron/${registro.id}/anular`)
      .set(adm.auth)
      .send(motivo);
    expect(r.status).toBe(200);
    expect(r.body.anulado).toBe(true);
    expect(r.body.pagos.every((p: { anulado: boolean }) => p.anulado)).toBe(true);
    expect(await esperado(e, jornadaId, efectivo)).toBe(antes - 300_000);
  });
});
