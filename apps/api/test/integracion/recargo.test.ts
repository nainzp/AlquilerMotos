// Recargo del 8 % en el datáfono (pedido del cliente, 22-dic-2026): el cliente lo paga encima del valor, entra a
// la caja de ese medio y no toca el saldo ni el reparto entre empresa, dueño y motorista.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CajaJornada, LiquidacionJornada, ServicioDetalle } from '@malibu/contratos';
import { cargarSemillas, conSesion, type Entorno, levantarEntorno } from '../apoyo/entorno.js';
import {
  abrirJornada,
  esperado,
  type Flota,
  medio,
  planes,
  prepararFlota,
  type Sesion,
  subirArchivo,
} from '../apoyo/operacion.js';

let e: Entorno;
let f: Flota;
let adm: Sesion;
let sec: Sesion;
let datafono: number;
let efectivo: number;
let de15: number;
let jornadaId: string;
let referencia = 0;

beforeAll(async () => {
  e = await levantarEntorno();
  await cargarSemillas(e);
  adm = await conSesion(e, 'administrador');
  sec = await conSesion(e, 'secretaria');
  f = await prepararFlota(e, 3);
  datafono = await medio(e, 'datafono');
  efectivo = await medio(e, 'efectivo');
  de15 = (await planes(e)).de15;
  jornadaId = await abrirJornada(e, f);
}, 180_000);

afterAll(async () => {
  await e?.cerrar();
});

async function vender(moto: number): Promise<string> {
  const id = randomUUID();
  const r = await e
    .http()
    .post('/api/v1/servicios')
    .set(f.jefe.auth)
    .send({ id, moto_id: f.motos[moto]!.id, plan_tarifa_id: de15 });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return id;
}
async function pagar(servicioId: string, medioId: number, valor: string) {
  const r = await e
    .http()
    .post('/api/v1/pagos')
    .set(f.jefe.auth)
    .send({
      id: randomUUID(),
      servicio_id: servicioId,
      concepto: 'plan',
      medio_pago_id: medioId,
      valor,
      ...(medioId === datafono
        ? {
            referencia: String(++referencia).padStart(6, '0'),
            comprobante_id: await subirArchivo(e, f.jefe, 'comprobante_pago'),
          }
        : {}),
    });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body as { id: string };
}
const ver = async (id: string) =>
  ServicioDetalle.parse((await e.http().get(`/api/v1/servicios/${id}`).set(f.jefe.auth)).body);
const liquidacion = async () => {
  const r = await e.http().get(`/api/v1/jornadas/${jornadaId}/liquidacion`).set(adm.auth);
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return LiquidacionJornada.parse(r.body);
};

describe('recargo del datáfono', () => {
  it('cobra $129.600 por un servicio de $120.000 y el servicio queda en $120.000, sin saldo', async () => {
    const id = await vender(0);
    await pagar(id, datafono, '120000');
    const s = await ver(id);
    expect(s).toMatchObject({ estado: 'pagado', valor_total: '120000.00', saldo: '0.00' });
    expect(s.pagos[0]).toMatchObject({
      valor: '120000.00',
      recargo_pct: '8.00',
      recargo: '9600.00',
    });
    expect(await esperado(e, jornadaId, datafono)).toBe(129_600);
  });

  it('en un pago mixto solo recarga la parte del datáfono', async () => {
    const id = await vender(1);
    await pagar(id, efectivo, '70000');
    await pagar(id, datafono, '50000');
    const s = await ver(id);
    expect(s.saldo).toBe('0.00');
    expect(s.pagos.map((p) => p.recargo).sort()).toEqual(['0.00', '4000.00']);
    expect(await esperado(e, jornadaId, datafono)).toBe(183_600);
  });

  it('no entra en la base de la empresa, del dueño ni del motorista', async () => {
    const l = await liquidacion();
    expect(l.resumen_final).toMatchObject({
      total_vendido: '240000.00',
      ingreso_empresa_motos: '48000.00',
      recargo_medios: '13600.00',
    });
  });

  it('la caja lo muestra aparte y el control cuadra', async () => {
    const r = await e.http().get(`/api/v1/jornadas/${jornadaId}/caja`).set(sec.auth);
    const c = CajaJornada.parse(r.body);
    expect(c.medios.find((m) => m.medio_pago.id === datafono)).toMatchObject({
      recargos: '13600.00',
      esperado: '183600.00',
    });
  });

  it('al anular el servicio también se devuelve el recargo', async () => {
    const id = await vender(2);
    await pagar(id, datafono, '120000');
    const antes = await esperado(e, jornadaId, datafono);
    const s = await ver(id);
    const r = await e.http().post(`/api/v1/servicios/${id}/anular`).set(adm.auth).send({
      version: s.version,
      motivo: 'El cliente desistió antes de salir',
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(await esperado(e, jornadaId, datafono)).toBe(antes - 129_600);
    const { rows } = await e.db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM alquiler.novedad WHERE servicio_id = $1 AND descripcion LIKE '%129.600%'`,
      [id],
    );
    expect(rows[0]!.n).toBe(1);
  });

  it('el porcentaje nuevo rige solo para los cobros siguientes', async () => {
    const r = await e
      .http()
      .patch(`/api/v1/medios-pago/${datafono}`)
      .set(adm.auth)
      .send({ recargo_pct: '5' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const id = await vender(2);
    await pagar(id, datafono, '100000');
    expect((await ver(id)).pagos[0]).toMatchObject({ recargo_pct: '5.00', recargo: '5000.00' });
    expect((await liquidacion()).resumen_final?.recargo_medios).toBe('18600.00');
  });
});
