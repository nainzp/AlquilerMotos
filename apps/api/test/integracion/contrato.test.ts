// Contrato firmado en la venta, ampliación de tiempo y PDF en curso y cerrado (pedido del cliente, 22-dic-2026).
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ContratoRespuesta, type PlantillaContrato, ServicioRespuesta } from '@malibu/contratos';
import { AnonimizarClientesTrabajo } from '../../src/trabajos/anonimizar-clientes.trabajo.js';
import { binario } from '../apoyo/cierre.js';
import { contratoDe, FIRMA, plantillaId } from '../apoyo/contrato.js';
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
  medio,
  type Planes,
  planes,
  prepararFlota,
  type Sesion,
} from '../apoyo/operacion.js';

let e: Entorno;
let f: Flota;
let p: Planes;
let adm: Sesion;
let sec: Sesion;
let plantilla: number;
let efectivo: number;

beforeAll(async () => {
  e = await levantarEntorno();
  await cargarSemillas(e, { contrato: true });
  adm = await conSesion(e, 'administrador');
  sec = await conSesion(e, 'secretaria');
  f = await prepararFlota(e, 6);
  p = await planes(e);
  plantilla = await plantillaId(e);
  efectivo = await medio(e, 'efectivo');
  await abrirJornada(e, f);
}, 180_000);

afterAll(async () => {
  await e?.cerrar();
});

const post = (s: Sesion, ruta: string, cuerpo: Record<string, unknown>) =>
  e.http().post(`/api/v1${ruta}`).set(s.auth).send(cuerpo);
const vender = (s: Sesion, moto: number, contrato?: Record<string, unknown>, id = randomUUID()) =>
  post(s, '/servicios', {
    id,
    moto_id: f.motos[moto]!.id,
    plan_tarifa_id: p.de15,
    ...(contrato ? { contrato } : {}),
  });
async function venta(moto: number, contrato = contratoDe(plantilla)) {
  const r = await vender(f.jefe, moto, contrato);
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return ServicioRespuesta.parse(r.body);
}
const servicio = async (id: string) =>
  ServicioRespuesta.parse((await e.http().get(`/api/v1/servicios/${id}`).set(f.jefe.auth)).body);
const contrato = async (id: string, s: Sesion = f.jefe) => {
  const r = await e.http().get(`/api/v1/servicios/${id}/contrato`).set(s.auth);
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return ContratoRespuesta.parse(r.body);
};
const cobrar = (id: string, valor: string) =>
  post(f.jefe, '/pagos', {
    id: randomUUID(),
    servicio_id: id,
    concepto: 'plan',
    medio_pago_id: efectivo,
    valor,
  });

describe('venta con contrato', () => {
  it('sin contrato no se registra la venta', async () => {
    const r = await vender(f.jefe, 0);
    expect(r.status).toBe(422);
    expect(r.body.codigo).toBe('CONTRATO_REQUERIDO');
  });

  it('guarda a las personas, el dron y las firmas, y numera el contrato', async () => {
    const s = await venta(
      0,
      contratoDe(plantilla, {
        acompanantes: [
          {
            nombre: 'Pedro Menor',
            edad: 12,
            tipo_documento: 'TI',
            numero_documento: '99887766',
          },
          {
            nombre: 'Ana Adulta',
            edad: 30,
            tipo_documento: 'PP',
            numero_documento: 'AB1234',
            celular: '+1 555 123 4567',
            firma: FIRMA,
          },
        ],
        usa_dron: true,
        valor_dron: '150000',
      }),
    );
    expect(s).toMatchObject({
      cliente_nombre: 'Laura Prueba Contrato',
      cliente_telefono: '3001234567',
      personas: 3,
    });
    // El dron queda anotado, pero no suma al valor de la moto: se cobra con su propio registro.
    expect(s.valor_total).toBe('120000.00');
    const c = await contrato(s.id);
    expect(c.numero).toBe(s.contrato_numero);
    expect(c).toMatchObject({
      estado: 'en_curso',
      minutos_iniciales: 15,
      minutos_totales: null,
      usa_dron: true,
      valor_dron: '150000.00',
      moto_al_firmar: null,
    });
    expect(c.personas.map((x) => [x.orden, x.nombre, x.firma !== null])).toEqual([
      [0, 'Laura Prueba Contrato', true],
      [1, 'Pedro Menor', false],
      [2, 'Ana Adulta', true],
    ]);
    expect(c.personas[0]!.firma).toEqual(FIRMA);
  });

  it.each([
    ['sin la firma del cliente', { titular: { ...contratoDe(1).titular, firma: [] } }],
    [
      'con un acompañante adulto sin firma',
      {
        acompanantes: [
          { nombre: 'Ana Adulta', edad: 18, tipo_documento: 'CC', numero_documento: '12345' },
        ],
      },
    ],
    ['con el dron marcado y sin valor', { usa_dron: true }],
    ['con un texto que no existe', { plantilla_id: 9999 }],
  ])('rechaza el contrato %s y no deja la venta', async (_n, cambio) => {
    const id = randomUUID();
    const r = await vender(f.jefe, 1, contratoDe(plantilla, cambio), id);
    expect([400, 422]).toContain(r.status);
    const s = await e.http().get(`/api/v1/servicios/${id}`).set(f.jefe.auth);
    expect(s.status).toBe(404);
  });

  it('solo lo consulta quien vende; ni el motorista ni otro vendedor', async () => {
    const vendedor = await conSesion(e, 'vendedor');
    const s = await venta(1);
    await contrato(s.id, sec);
    await contrato(s.id, f.planillero);
    for (const otro of [f.motoristas[1]!, vendedor]) {
      const r = await e.http().get(`/api/v1/servicios/${s.id}/contrato`).set(otro.auth);
      expect(r.status).toBe(403);
    }
  });

  it('lo firmado no se puede cambiar ni borrar', async () => {
    const { rows } = await e.db.query<{ id: string }>('SELECT id FROM alquiler.contrato LIMIT 1');
    const cliente = e.db;
    try {
      for (const orden of [
        `UPDATE alquiler.contrato SET valor_inicial = 1 WHERE id = $1`,
        `UPDATE alquiler.contrato_persona SET nombre = 'Otro' WHERE contrato_id = $1`,
        `DELETE FROM alquiler.contrato_persona WHERE contrato_id = $1`,
      ]) {
        await cliente.query('BEGIN');
        await cliente.query('SET LOCAL ROLE app_runtime');
        await expect(cliente.query(orden, [rows[0]!.id])).rejects.toThrow(/permi/);
        await cliente.query('ROLLBACK');
      }
    } finally {
      await cliente.query('ROLLBACK');
    }
  });
});

describe('ampliación de tiempo y contrato cerrado', () => {
  let id: string;

  it('en el agua, 15 minutos más quedan en el mismo contrato y dejan saldo', async () => {
    const s = await venta(2);
    id = s.id;
    await cobrar(id, '120000');
    const salida = await post(f.planillero, `/servicios/${id}/salida`, {
      version: (await servicio(id)).version,
    });
    expect(salida.status).toBe(200);
    const antes = await servicio(id);
    const r = await post(f.jefe, `/servicios/${id}/ampliacion`, {
      version: antes.version,
      minutos_adicionales: 15,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({
      estado: 'en_agua',
      minutos_contratados: 30,
      valor_total: '240000.00',
      saldo: '120000.00',
    });
    expect(await contrato(id)).toMatchObject({ minutos_iniciales: 15, minutos_contratados: 30 });
  });

  it('no resta tiempo ni acepta una versión vieja', async () => {
    const s = await servicio(id);
    const menos = await post(f.jefe, `/servicios/${id}/ampliacion`, {
      version: s.version,
      minutos_adicionales: 10,
    });
    expect(menos.status).toBe(422);
    const vieja = await post(f.jefe, `/servicios/${id}/ampliacion`, {
      version: 1,
      minutos_adicionales: 30,
    });
    expect(vieja.status).toBe(409);
  });

  it('un servicio pagado y sin salir vuelve a «vendido» al ampliarlo', async () => {
    const s = await venta(3);
    await cobrar(s.id, '120000');
    const pagado = await servicio(s.id);
    expect(pagado.estado).toBe('pagado');
    const r = await post(f.jefe, `/servicios/${s.id}/ampliacion`, {
      version: pagado.version,
      minutos_adicionales: 15,
    });
    expect(r.body).toMatchObject({ estado: 'vendido', saldo: '120000.00' });
  });

  it('con la llegada, el contrato queda cerrado con el tiempo total y ya no se amplía', async () => {
    const r = await post(f.planillero, `/servicios/${id}/llegada`, {
      version: (await servicio(id)).version,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const c = await contrato(id);
    expect(c).toMatchObject({ estado: 'cerrado', minutos_totales: 30, valor_total: '240000.00' });
    expect(c.llegada_en).not.toBeNull();
    const otra = await post(f.jefe, `/servicios/${id}/ampliacion`, {
      version: (await servicio(id)).version,
      minutos_adicionales: 45,
    });
    expect(otra.status).toBe(409);
  });

  it('entrega el PDF del contrato', async () => {
    const r = await e
      .http()
      .get(`/api/v1/servicios/${id}/contrato.pdf`)
      .set(f.jefe.auth)
      .buffer(true)
      .parse(binario);
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toContain('application/pdf');
    expect(r.headers['content-disposition']).toMatch(/contrato-\d+\.pdf/);
  });

  it('una venta anulada deja el contrato anulado', async () => {
    const s = await venta(4);
    const r = await post(adm, `/servicios/${s.id}/anular`, {
      version: s.version,
      motivo: 'El cliente desistió antes de salir',
    });
    expect(r.status).toBe(200);
    expect((await contrato(s.id)).estado).toBe('anulado');
  });
});

describe('texto del contrato', () => {
  const leer = async (s: Sesion) => e.http().get('/api/v1/contrato/plantilla').set(s.auth);
  const guardar = (s: Sesion, c: Record<string, unknown>) =>
    e.http().put('/api/v1/contrato/plantilla').set(s.auth).send(c);

  it('cada cambio es una versión nueva; lo firmado conserva la suya', async () => {
    const s = await venta(5);
    const actual = (await leer(sec)).body as PlantillaContrato;
    const { creado_en: _c, ...editable } = actual;
    const nuevo = { ...editable, titulo: 'CONTRATO DE PRUEBA' };
    expect((await guardar(sec, nuevo)).status).toBe(403);
    const r = await guardar(adm, nuevo);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.id).toBeGreaterThan(actual.id);
    expect((await guardar(adm, nuevo)).status).toBe(409);
    expect((await contrato(s.id)).plantilla.titulo).toBe(actual.titulo);
    const estado = await e.http().get('/api/v1/jornadas/actual/estado').set(f.jefe.auth);
    expect(estado.body.contrato_plantilla.titulo).toBe('CONTRATO DE PRUEBA');
    const motorista = await e
      .http()
      .get('/api/v1/jornadas/actual/estado')
      .set(f.motoristas[0]!.auth);
    expect(motorista.body.contrato_plantilla ?? null).toBeNull();
  });
});

// Va al final: cierra la jornada.
describe('datos personales (RNF-17)', () => {
  it('a los 24 meses se borran las personas y las firmas, también de la auditoría', async () => {
    await e.db.query(
      `UPDATE alquiler.jornada SET estado = 'cerrada', cerrada_en = now(), fecha = fecha - 800`,
    );
    await e.app.get(AnonimizarClientesTrabajo).ejecutar(fechaLocal());
    const { rows } = await e.db.query<{ con_datos: number; total: number }>(
      `SELECT count(*)::int AS total,
              count(*) FILTER (WHERE num_nonnulls(nombre, numero_documento, celular, firma) > 0)::int AS con_datos
         FROM alquiler.contrato_persona`,
    );
    expect(rows[0]!.total).toBeGreaterThan(5);
    expect(rows[0]!.con_datos).toBe(0);
    const auditoria = await e.db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM auditoria.registro
        WHERE coalesce(antes::text, '') || coalesce(despues::text, '')
              ~ 'Laura Prueba|10203040|Pedro Menor|99887766|Hotel de prueba'`,
    );
    expect(auditoria.rows[0]!.n).toBe(0);
  });
});
