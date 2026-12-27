// Ajustes del 27-dic-2026: fila de espera con la moto elegida al salir, dron cobrado con el alquiler,
// acompañantes y menores, horómetro con foto, alertas configurables y almuerzos por motorista.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CajaJornada,
  ContratoRespuesta,
  LiquidacionJornada,
  ListadoServicios,
  ServicioDetalle,
  VerificacionCierre,
} from '@malibu/contratos';
import { AlertasPlanificador } from '../../src/planificador/alertas.planificador.js';
import { contratoDe, FIRMA, plantillaId } from '../apoyo/contrato.js';
import { cargarSemillas, conSesion, type Entorno, levantarEntorno } from '../apoyo/entorno.js';
import {
  apertura,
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
let efectivo: number;
let datafono: number;
let de15: number;
let plantilla: number;
let jornadaId: string;

const MIN = 60_000;
const acompanante = (nombre: string, edad: number) => ({
  nombre,
  tipo_documento: edad < 18 ? 'TI' : 'CC',
  numero_documento: '99887766',
  edad,
  firma: edad < 18 ? null : FIRMA,
});

beforeAll(async () => {
  e = await levantarEntorno();
  await cargarSemillas(e, { contrato: true, horometro: true, almuerzo: '15000' });
  await e.db.query(
    `UPDATE alquiler.parametro SET valor = '2' WHERE clave = 'alerta.repetir_minutos'`,
  );
  adm = await conSesion(e, 'administrador');
  sec = await conSesion(e, 'secretaria');
  f = await prepararFlota(e, 3);
  efectivo = await medio(e, 'efectivo');
  datafono = await medio(e, 'datafono');
  de15 = (await planes(e)).de15;
  plantilla = await plantillaId(e);
}, 180_000);

afterAll(async () => {
  await e?.cerrar();
});

const http = () => e.http();

async function vender(extra: Record<string, unknown> = {}, contrato: Record<string, unknown> = {}) {
  const r = await http()
    .post('/api/v1/servicios')
    .set(f.planillero.auth)
    .send({
      id: randomUUID(),
      plan_tarifa_id: de15,
      contrato: contratoDe(plantilla, contrato),
      ...extra,
    });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return ServicioDetalle.partial().parse(r.body) as ServicioDetalle;
}
const ver = async (id: string) => {
  const r = await http().get(`/api/v1/servicios/${id}`).set(f.jefe.auth);
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return ServicioDetalle.parse(r.body);
};
const pagar = (servicioId: string, valor: string, extra: Record<string, unknown> = {}) =>
  http()
    .post('/api/v1/pagos')
    .set(f.jefe.auth)
    .send({
      id: randomUUID(),
      servicio_id: servicioId,
      concepto: 'plan',
      medio_pago_id: efectivo,
      valor,
      ...extra,
    });
const salida = (id: string, cuerpo: Record<string, unknown>) =>
  http().post(`/api/v1/servicios/${id}/salida`).set(f.planillero.auth).send(cuerpo);
const llegada = (id: string, version: number) =>
  http().post(`/api/v1/servicios/${id}/llegada`).set(f.planillero.auth).send({ version });

describe('horómetro al abrir', () => {
  it('la apertura exige la lectura y la foto de cada moto', async () => {
    const sin = await http().post('/api/v1/jornadas').set(f.jefe.auth).send(apertura(f));
    expect(sin.status).toBe(422);
    expect(sin.body.codigo).toBe('HOROMETRO_REQUERIDO');
    expect(sin.body.detalles).toHaveLength(3);

    const sinFoto = await http()
      .post('/api/v1/jornadas')
      .set(f.jefe.auth)
      .send(
        apertura(f, {
          motos: f.motos.map((m) => ({
            moto_id: m.id,
            gasolina_inicial_pct: 80,
            horometro: '811.9',
          })),
        }),
      );
    expect(sinFoto.status).toBe(400);

    const motos = [];
    for (const m of f.motos) {
      motos.push({
        moto_id: m.id,
        gasolina_inicial_pct: 80,
        horometro: '55,9',
        horometro_foto_id: await subirArchivo(e, f.jefe, 'foto_horometro'),
      });
    }
    const r = await http().post('/api/v1/jornadas').set(f.jefe.auth).send(apertura(f, { motos }));
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    jornadaId = r.body.id as string;
    const estado = await http().get('/api/v1/jornadas/actual/estado').set(f.planillero.auth);
    expect(estado.body.motos[0].horometro).toMatchObject({ inicial: '55.90', final: null });
    expect(estado.body.snapshot.parametros).toMatchObject({ 'alerta.repetir_minutos': 2 });
  });
});

describe('fila de espera y moto al salir', () => {
  it('se reserva sin moto y al salir se elige; sin moto no sale', async () => {
    const s = await vender({ es_reserva: true });
    expect(s.moto).toBeNull();
    expect(s.es_reserva).toBe(true);
    const sin = await salida(s.id, { version: s.version });
    // Primero se cobra (salida.permite_sin_pago es falso): con el pago, falta la moto.
    expect(sin.status).toBe(422);
    expect((await pagar(s.id, '120000')).status).toBe(201);
    const pagada = await ver(s.id);
    expect(pagada.estado).toBe('pagado');
    const falta = await salida(s.id, { version: pagada.version });
    expect(falta.body.codigo).toBe('MOTO_REQUERIDA');

    const sale = await salida(s.id, { version: pagada.version, moto_id: f.motos[0]!.id });
    expect(sale.status, JSON.stringify(sale.body)).toBe(200);
    expect(sale.body.moto).toEqual({ id: f.motos[0]!.id, nombre: f.motos[0]!.nombre });
    expect(sale.body.motorista).toBeNull();

    // La misma moto no sale dos veces.
    const otro = await vender();
    await pagar(otro.id, '120000');
    const ocupada = await salida(otro.id, {
      version: (await ver(otro.id)).version,
      moto_id: f.motos[0]!.id,
    });
    expect(ocupada.status).toBe(409);
    expect(ocupada.body.codigo).toBe('MOTO_NO_DISPONIBLE');
    const libre = await salida(otro.id, {
      version: (await ver(otro.id)).version,
      moto_id: f.motos[1]!.id,
    });
    expect(libre.status).toBe(200);
    expect((await llegada(s.id, sale.body.version)).status).toBe(200);
    expect((await llegada(otro.id, libre.body.version)).status).toBe(200);
    const c = await http().get(`/api/v1/servicios/${s.id}/contrato`).set(f.jefe.auth);
    expect(ContratoRespuesta.parse(c.body)).toMatchObject({
      moto: f.motos[0]!.nombre,
      moto_al_firmar: null,
    });
  });

  it('una reserva sin pagos se retira sin autorización; con pagos, no', async () => {
    const s = await vender({ es_reserva: true }, { usa_dron: true, valor_dron: '200000' });
    const r = await http()
      .post(`/api/v1/servicios/${s.id}/retirar`)
      .set(f.planillero.auth)
      .send({ version: s.version, motivo: 'El cliente se cansó de esperar' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.estado).toBe('anulado');
    const { rows } = await e.db.query(
      'SELECT anulado FROM alquiler.registro_dron WHERE servicio_id = $1',
      [s.id],
    );
    expect(rows).toEqual([{ anulado: true }]);

    const pagada = await vender({ es_reserva: true });
    await pagar(pagada.id, '50000');
    const directa = await vender();
    for (const id of [pagada.id, directa.id]) {
      const no = await http()
        .post(`/api/v1/servicios/${id}/retirar`)
        .set(f.planillero.auth)
        .send({ version: (await ver(id)).version, motivo: 'El cliente se cansó de esperar' });
      expect(no.status).toBe(409);
      expect(no.body.codigo).toBe('RESERVA_CON_PAGOS');
      const anula = await http()
        .post(`/api/v1/servicios/${id}/anular`)
        .set(adm.auth)
        .send({ version: (await ver(id)).version, motivo: 'Limpieza de la prueba de la fila' });
      expect(anula.status, JSON.stringify(anula.body)).toBe(200);
    }
  });
});

describe('dron junto con el alquiler', () => {
  it('un solo cobro paga los dos, y el dron queda registrado al 20 %', async () => {
    const s = await vender({}, { usa_dron: true, valor_dron: '210000' });
    expect(s.valor_total).toBe('120000.00');
    expect(s.dron).toMatchObject({ valor: '210000.00', pagado: '0.00' });
    expect(s.saldo).toBe('330000.00');
    expect((await pagar(s.id, '330001')).body.codigo).toBe('PAGO_EXCEDE_SALDO');

    const id = randomUUID();
    const comprobante = await subirArchivo(e, f.jefe, 'comprobante_pago');
    const cobro = {
      id,
      medio_pago_id: datafono,
      referencia: 'APR-9001',
      comprobante_id: comprobante,
    };
    const r = await pagar(s.id, '330000', cobro);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body).toMatchObject({
      saldo: '0.00',
      pago: { valor: '330000.00', recargo: '26400.00' },
    });
    const reenvio = await pagar(s.id, '330000', cobro);
    expect(reenvio.status).toBe(200);
    expect(reenvio.body.saldo).toBe('0.00');

    const d = await ver(s.id);
    expect(d).toMatchObject({ estado: 'pagado', pagado: '330000.00', saldo: '0.00' });
    expect(d.pagos.map((p) => [p.concepto, p.valor, p.recargo])).toEqual([
      ['plan', '120000.00', '9600.00'],
      ['dron', '210000.00', '16800.00'],
    ]);
    const dron = await http().get(`/api/v1/registros-dron?jornada_id=${jornadaId}`).set(sec.auth);
    expect(dron.body.datos.find((x: { servicio: unknown }) => x.servicio)).toBeTruthy();
    expect(dron.body.kpis).toMatchObject({ empresa: '42000.00', operador: '168000.00' });
    const l = LiquidacionJornada.parse(
      (await http().get(`/api/v1/jornadas/${jornadaId}/liquidacion`).set(adm.auth)).body,
    );
    expect(l.resumen_final).toMatchObject({
      producido_dron: '210000.00',
      ingreso_empresa_dron: '42000.00',
    });

    // Anular el cobro anula las dos partes, aunque se pida por la del dron.
    const parteDron = d.pagos.find((p) => p.concepto === 'dron')!;
    const anula = await http()
      .post(`/api/v1/pagos/${parteDron.id}/anular`)
      .set(adm.auth)
      .send({ motivo: 'Se cobró por el medio equivocado' });
    expect(anula.status, JSON.stringify(anula.body)).toBe(200);
    expect(await ver(s.id)).toMatchObject({
      estado: 'vendido',
      pagado: '0.00',
      saldo: '330000.00',
    });
    // La referencia queda libre para registrarlo bien.
    expect((await pagar(s.id, '330000', { ...cobro, id: randomUUID() })).status).toBe(201);

    const v = await ver(s.id);
    const sale = await salida(s.id, { version: v.version, moto_id: f.motos[0]!.id });
    expect((await llegada(s.id, sale.body.version)).status).toBe(200);
    const listado = ListadoServicios.parse(
      (await http().get(`/api/v1/servicios?jornada_id=${jornadaId}`).set(sec.auth)).body,
    );
    expect(listado.kpis.dron).toBe('210000.00');
    expect(listado.kpis.saldo).toBe('0.00');
    const caja = CajaJornada.parse(
      (await http().get(`/api/v1/jornadas/${jornadaId}/caja`).set(sec.auth)).body,
    );
    expect(caja.medios.find((m) => m.medio_pago.id === datafono)!.ingresos).toBe('356400.00');
  });

  it('pagado por partes: el alquiler primero; anular el dron en O-08 deja el alquiler al día', async () => {
    const s = await vender({}, { usa_dron: true, valor_dron: '100000' });
    await pagar(s.id, '120000');
    expect(await ver(s.id)).toMatchObject({ estado: 'vendido', saldo: '100000.00' });
    await pagar(s.id, '40000');
    const d = await ver(s.id);
    expect(d.pagos.map((p) => p.concepto)).toEqual(['plan', 'dron']);
    const r = await http()
      .post(`/api/v1/registros-dron/${d.dron!.registro_id}/anular`)
      .set(adm.auth)
      .send({ motivo: 'El dron no pudo volar por el viento' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const sinDron = await ver(s.id);
    expect(sinDron).toMatchObject({ estado: 'pagado', saldo: '0.00', dron: null });
    const anula = await http()
      .post(`/api/v1/servicios/${s.id}/anular`)
      .set(adm.auth)
      .send({ version: sinDron.version, motivo: 'Limpieza de la prueba del dron' });
    expect(anula.status).toBe(200);
  });
});

describe('acompañantes y menores', () => {
  const cambiar = (id: string, cuerpo: Record<string, unknown>) =>
    http().put(`/api/v1/servicios/${id}/contrato/acompanantes`).set(f.planillero.auth).send(cuerpo);

  it('se agregan y corrigen hasta la llegada; con un menor se indica el motorista', async () => {
    const s = await vender();
    const con = await cambiar(s.id, {
      version: s.version,
      acompanantes: [acompanante('Ana Prueba', 30)],
    });
    expect(con.status, JSON.stringify(con.body)).toBe(200);
    expect(con.body.personas).toHaveLength(2);
    expect(con.body.acompanantes_cambiados).not.toBeNull();
    expect(await ver(s.id)).toMatchObject({ personas: 2, con_menor: false });

    // La versión anterior ya no sirve, y un adulto sin firma no se admite.
    expect((await cambiar(s.id, { version: s.version, acompanantes: [] })).status).toBe(409);
    let v = (await ver(s.id)).version;
    const sinFirma = { ...acompanante('Ana Prueba', 30), firma: null };
    expect((await cambiar(s.id, { version: v, acompanantes: [sinFirma] })).status).toBe(400);

    const fuera = await conSesion(e, 'motorista');
    const menor = [acompanante('Ana Prueba', 30), acompanante('Luis Menor', 12)];
    const noEsta = await cambiar(s.id, {
      version: v,
      acompanantes: menor,
      motorista_menor_id: fuera.empleadoId,
    });
    expect(noEsta.body.codigo).toBe('MOTORISTA_FUERA_DE_TURNO');
    const r = await cambiar(s.id, {
      version: v,
      acompanantes: menor,
      motorista_menor_id: f.motoristas[0]!.empleadoId,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ con_menor: true });
    expect(r.body.motorista_menor).toBeTruthy();
    const { rows } = await e.db.query(
      `SELECT p.revision, count(*)::int AS n FROM alquiler.contrato_persona p
         JOIN alquiler.contrato c ON c.id = p.contrato_id
        WHERE c.servicio_id = $1 GROUP BY p.revision ORDER BY p.revision`,
      [s.id],
    );
    // Lo firmado antes sigue guardado.
    expect(rows).toEqual([
      { revision: 1, n: 1 },
      { revision: 2, n: 1 },
      { revision: 3, n: 2 },
    ]);

    await pagar(s.id, '120000');
    v = (await ver(s.id)).version;
    const sale = await salida(s.id, { version: v, moto_id: f.motos[0]!.id });
    expect(sale.body.motorista_menor?.id).toBe(f.motoristas[0]!.empleadoId);
    expect((await cambiar(s.id, { version: sale.body.version, acompanantes: menor })).status).toBe(
      200,
    );
    v = (await ver(s.id)).version;
    const llega = await llegada(s.id, v);
    expect(llega.status).toBe(200);
    const tarde = await cambiar(s.id, { version: llega.body.version, acompanantes: [] });
    expect(tarde.body.codigo).toBe('CONTRATO_CERRADO');
  });

  it('el motorista del menor se puede poner al salir o después; sin menor no aplica', async () => {
    const s = await vender({}, { acompanantes: [acompanante('Luis Menor', 12)] });
    expect(s).toMatchObject({ con_menor: true, motorista_menor: null });
    await pagar(s.id, '120000');
    const sale = await salida(s.id, {
      version: (await ver(s.id)).version,
      moto_id: f.motos[1]!.id,
      motorista_menor_id: f.motoristas[1]!.empleadoId,
    });
    expect(sale.body.motorista_menor?.id).toBe(f.motoristas[1]!.empleadoId);
    const llega = await llegada(s.id, sale.body.version);
    const corrige = await http()
      .patch(`/api/v1/servicios/${s.id}/motorista`)
      .set(f.jefe.auth)
      .send({ version: llega.body.version, motorista_menor_id: null });
    expect(corrige.status, JSON.stringify(corrige.body)).toBe(200);
    expect(corrige.body.motorista_menor).toBeNull();

    const adulto = await vender();
    const r = await http()
      .patch(`/api/v1/servicios/${adulto.id}/motorista`)
      .set(f.jefe.auth)
      .send({ version: adulto.version, motorista_menor_id: f.motoristas[1]!.empleadoId });
    expect(r.body.codigo).toBe('SIN_MENOR');
    await http()
      .post(`/api/v1/servicios/${adulto.id}/anular`)
      .set(adm.auth)
      .send({ version: adulto.version, motivo: 'Limpieza de la prueba del menor' });
  });
});

describe('alertas configurables', () => {
  it('desde los minutos previos se repite cada N minutos, y también al vencer', async () => {
    const s = await vender();
    await pagar(s.id, '120000');
    const sale = await salida(s.id, {
      version: (await ver(s.id)).version,
      moto_id: f.motos[2]!.id,
      salida_en: new Date(Date.now() - 12 * MIN).toISOString(),
      hora_origen: 'dispositivo',
    });
    expect(sale.status, JSON.stringify(sale.body)).toBe(200);
    const p = e.app.get(AlertasPlanificador);
    const t0 = Date.parse(sale.body.salida_en) + 12 * MIN + 1_000;
    const en = async (ms: number) =>
      (await p.revisar(t0 + ms)).filter((a) => a.servicio_id === s.id).map((a) => a.tipo);
    expect(await en(0)).toEqual(['por_vencer']);
    expect(await en(MIN)).toEqual([]);
    expect(await en(2 * MIN)).toEqual(['por_vencer']);
    expect(await en(3 * MIN)).toEqual(['vencido']);
    expect(await en(4 * MIN)).toEqual([]);
    expect(await en(5 * MIN)).toEqual(['vencido']);
    const { rows } = await e.db.query(
      `SELECT count(*)::int AS n FROM alquiler.notificacion
        WHERE tipo = 'vencido' AND datos->>'servicio_id' = $1`,
      [s.id],
    );
    expect(rows).toEqual([{ n: 2 }]);
    expect((await llegada(s.id, sale.body.version)).status).toBe(200);
  });
});

describe('almuerzos y cierre', () => {
  it('$15.000 por motorista se reparten entre las motos que salieron, antes del 20 %', async () => {
    const l = LiquidacionJornada.parse(
      (await http().get(`/api/v1/jornadas/${jornadaId}/liquidacion`).set(adm.auth)).body,
    );
    expect(l.almuerzos).toEqual({
      valor_motorista: '15000.00',
      motoristas: 3,
      total: '45000.00',
    });
    expect(l.por_moto.map((m) => m.almuerzo)).toEqual(['15000.00', '15000.00', '15000.00']);
    for (const m of l.por_moto) {
      const base =
        Number(m.neto) -
        Number(m.gasolina) -
        Number(m.otros_playa) -
        Number(m.planillera) -
        Number(m.almuerzo);
      expect(Number(m.base_calculo)).toBe(base);
      expect(Number(m.motorista)).toBe(Math.round(base * 0.2));
    }
  });

  it('el cierre pide el horómetro final con foto y muestra el tiempo de cada moto', async () => {
    const ruta = `/api/v1/jornadas/${jornadaId}/cierre/verificacion`;
    const antes = VerificacionCierre.parse((await http().get(ruta).set(sec.auth)).body);
    expect(antes.bloqueantes.map((b) => b.codigo)).toContain('HOROMETRO_PENDIENTE');
    expect(antes.advertencias.map((b) => b.codigo)).toContain('MENOR_SIN_MOTORISTA');
    const anotar = async (moto: number, lectura: string, s: Sesion = f.jefe) =>
      http()
        .put(`/api/v1/jornadas/${jornadaId}/motos/${f.motos[moto]!.id}/horometro`)
        .set(s.auth)
        .send({
          momento: 'final',
          lectura,
          foto_id: await subirArchivo(e, f.jefe, 'foto_horometro'),
        });
    expect((await anotar(0, '55.8')).body.codigo).toBe('HOROMETRO_INVALIDO');
    expect((await anotar(0, '557.2')).body.codigo).toBe('HOROMETRO_INVALIDO');
    expect((await anotar(0, '57.2', f.planillero)).status).toBe(403);
    for (let i = 0; i < 3; i++) {
      const r = await anotar(i, '57.2');
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      // (57,2 − 55,9) × 60 = 78, como en la planilla de papel.
      expect(r.body.horometro.minutos).toBe(78);
    }
    const v = VerificacionCierre.parse((await http().get(ruta).set(sec.auth)).body);
    // Quedan las devoluciones de lo que se anuló ya pagado.
    expect(v.bloqueantes.map((b) => b.codigo)).toEqual(['NOVEDADES_REPORTADAS']);
    expect(v.uso_motos[0]).toMatchObject({ minutos_horometro: 78, servicios: 3 });
    const ultimos = await http().get('/api/v1/jornadas/horometros').set(f.jefe.auth);
    expect(ultimos.body.obligatorio).toBe(true);
    expect(ultimos.body.motos).toHaveLength(3);
    expect(ultimos.body.motos[0].lectura).toBe('57.20');
  });

  it('una reserva sin resolver impide iniciar el cierre', async () => {
    const s = await vender({ es_reserva: true });
    const v = VerificacionCierre.parse(
      (await http().get(`/api/v1/jornadas/${jornadaId}/cierre/verificacion`).set(sec.auth)).body,
    );
    const b = v.bloqueantes.find((x) => x.codigo === 'SERVICIOS_VENDIDO');
    expect(b?.detalle).toEqual(['En fila: Laura Prueba Contrato']);
    await http()
      .post(`/api/v1/servicios/${s.id}/retirar`)
      .set(f.planillero.auth)
      .send({ version: s.version, motivo: 'Se cerró la playa y no alcanzó a salir' });
  });

  it('el resumen diario trae el dron por servicio y el uso de cada moto', async () => {
    const r = await http()
      .get(`/api/v1/jornadas/${jornadaId}/reportes/resumen.xlsx`)
      .set(sec.auth)
      .buffer(true)
      .parse((res, cb) => {
        const partes: Buffer[] = [];
        res.on('data', (p: Buffer) => partes.push(p));
        res.on('end', () => cb(null, Buffer.concat(partes)));
      });
    expect(r.status).toBe(200);
    const { default: ExcelJS } = await import('exceljs');
    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(r.body);
    const textos = (hoja: string) => {
      const celdas: string[] = [];
      libro
        .getWorksheet(hoja)!
        .eachRow((fila) => fila.eachCell((c) => celdas.push(String(c.value))));
      return celdas;
    };
    expect(textos('Uso por moto')).toEqual(expect.arrayContaining(['Horómetro (min)', '78']));
    expect(textos('Servicios')).toEqual(expect.arrayContaining(['Dron', '210000']));
  });
});
