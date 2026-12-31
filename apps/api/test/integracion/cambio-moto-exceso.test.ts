// Ajustes del 30-dic-2026: cambio de moto en el agua (RF-072), exceso sin cobro (RF-073) y planillera por el total
// del día (RN-07).
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  EstadoJornadaActual,
  LiquidacionJornada,
  MiDia,
  ServicioDetalle,
  type ServicioRespuesta,
  VerificacionCierre,
} from '@malibu/contratos';
import { cargarSemillas, conSesion, type Entorno, levantarEntorno } from '../apoyo/entorno.js';
import {
  abrirJornada,
  type Flota,
  medio,
  planes,
  prepararFlota,
  type Sesion,
} from '../apoyo/operacion.js';

let e: Entorno;
let f: Flota;
let adm: Sesion;
let sec: Sesion;
let efectivo: number;
let nequi: number;
let de15: number;
let jornadaId: string;
let falla: number;
let otra: number;

const MIN = 60_000;
const http = () => e.http();
const hace = (min: number) => new Date(Date.now() - min * MIN).toISOString();

beforeAll(async () => {
  e = await levantarEntorno();
  await cargarSemillas(e);
  adm = await conSesion(e, 'administrador');
  sec = await conSesion(e, 'secretaria');
  f = await prepararFlota(e, 5);
  efectivo = await medio(e, 'efectivo');
  nequi = await medio(e, 'nequi');
  de15 = (await planes(e)).de15;
  jornadaId = await abrirJornada(e, f);
  const estado = EstadoJornadaActual.parse(
    (await http().get('/api/v1/jornadas/actual/estado').set(f.planillero.auth)).body,
  );
  expect(estado.motivos_cambio_moto.map((m) => [m.nombre, m.a_mantenimiento])).toEqual([
    ['FALLA MECÁNICA', true],
    ['OTRA', false],
  ]);
  [falla, otra] = estado.motivos_cambio_moto.map((m) => m.id) as [number, number];
}, 180_000);

afterAll(async () => {
  await e?.cerrar();
});

const ver = async (id: string) =>
  ServicioDetalle.parse(
    (await http().get(`/api/v1/servicios/${id}`).set(f.jefe.auth).expect(200)).body,
  );
const pagar = (servicioId: string, valor: string, extra: Record<string, unknown> = {}) =>
  http()
    .post('/api/v1/pagos')
    .set(f.planillero.auth)
    .send({
      id: randomUUID(),
      servicio_id: servicioId,
      concepto: 'plan',
      medio_pago_id: efectivo,
      valor,
      ...extra,
    });
/** Un alquiler de 15 minutos pagado que salió hace `min` minutos en la moto `moto`. */
async function enElAgua(moto: number, min: number): Promise<ServicioRespuesta> {
  const id = randomUUID();
  await http()
    .post('/api/v1/servicios')
    .set(f.planillero.auth)
    .send({ id, plan_tarifa_id: de15 })
    .expect(201);
  await pagar(id, '120000').expect(201);
  const r = await http()
    .post(`/api/v1/servicios/${id}/salida`)
    .set(f.planillero.auth)
    .send({
      version: 2,
      moto_id: f.motos[moto]!.id,
      salida_en: hace(min),
      hora_origen: 'dispositivo',
    });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r.body;
}
const llegada = (s: Pick<ServicioRespuesta, 'id' | 'version'>, extra: object = {}) =>
  http()
    .post(`/api/v1/servicios/${s.id}/llegada`)
    .set(f.planillero.auth)
    .send({ version: s.version, ...extra });
const cambiar = (
  s: Pick<ServicioRespuesta, 'id' | 'version'>,
  moto: number,
  extra: Record<string, unknown> = {},
  quien: Sesion = f.planillero,
) =>
  http()
    .post(`/api/v1/servicios/${s.id}/cambio-moto`)
    .set(quien.auth)
    .send({
      id: randomUUID(),
      version: s.version,
      moto_id: f.motos[moto]!.id,
      motivo_id: falla,
      ...extra,
    });
const exceso = (
  s: Pick<ServicioRespuesta, 'id' | 'version'>,
  cobrar: boolean,
  motivo = 'El cliente esperó a que lo remolcaran',
  quien: Sesion = f.jefe,
) =>
  http()
    .patch(`/api/v1/servicios/${s.id}/exceso`)
    .set(quien.auth)
    .send({ version: s.version, cobrar, motivo });
const estadoMoto = async (moto: number) =>
  (
    await e.db.query<{ estado: string; observacion: string | null }>(
      `SELECT estado, observacion FROM alquiler.jornada_moto WHERE jornada_id = $1 AND moto_id = $2`,
      [jornadaId, f.motos[moto]!.id],
    )
  ).rows[0]!;
const liquidacion = async () =>
  LiquidacionJornada.parse(
    (await http().get(`/api/v1/jornadas/${jornadaId}/liquidacion`).set(adm.auth).expect(200)).body,
  );

describe('cambio de moto después de la salida (RF-072)', () => {
  let s: ServicioRespuesta;

  it('la nueva sigue con el servicio y la que falló queda en mantenimiento', async () => {
    s = await enElAgua(0, 12);
    const id = randomUUID();
    const cuerpo = { id, cambiado_en: hace(7), hora_origen: 'dispositivo', nota: 'No prende' };
    const r = await cambiar(s, 1, cuerpo);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({
      estado: 'en_agua',
      moto: { id: f.motos[1]!.id },
      salida_en: s.salida_en,
      valor_total: '120000.00',
    });
    expect(r.body.cambios_moto).toMatchObject([
      {
        id,
        anterior: { id: f.motos[0]!.id },
        nueva: { id: f.motos[1]!.id },
        motivo: 'FALLA MECÁNICA',
        nota: 'No prende',
      },
    ]);
    expect(await estadoMoto(0)).toEqual({
      estado: 'mantenimiento',
      observacion: 'FALLA MECÁNICA: No prende',
    });
    expect((await estadoMoto(1)).estado).toBe('en_agua');

    // El reenvío del mismo cambio no lo repite.
    const otraVez = await cambiar(s, 1, cuerpo);
    expect(otraVez.status).toBe(200);
    expect(otraVez.body.version).toBe(r.body.version);
    expect(otraVez.body.cambios_moto).toHaveLength(1);
    s = r.body;
  });

  it('exige motivo, una moto distinta y disponible, y la versión al día', async () => {
    expect((await cambiar(s, 2, { motivo_id: undefined })).status).toBe(400);
    expect((await cambiar(s, 2, { motivo_id: 999 })).body.codigo).toBe('MOTIVO_INVALIDO');
    expect((await cambiar(s, 1)).body.codigo).toBe('MISMA_MOTO');
    expect((await cambiar(s, 0)).body.codigo).toBe('MOTO_NO_DISPONIBLE');
    expect((await cambiar({ ...s, version: s.version - 1 }, 2)).body.codigo).toBe(
      'VERSION_DESACTUALIZADA',
    );
    expect(
      (await cambiar(s, 2, { cambiado_en: hace(11), hora_origen: 'dispositivo' })).body.codigo,
    ).toBe('HORA_INVALIDA');
    // La oficina no marca tiempos; el administrador sí puede cambiarla.
    expect((await cambiar(s, 2, {}, sec)).status).toBe(403);
  });

  it('la llegada no puede quedar antes del cambio; después de la llegada ya no se cambia', async () => {
    const antes = await llegada(s, { llegada_en: hace(8), hora_origen: 'dispositivo' });
    expect(antes.body.codigo).toBe('HORA_INVALIDA');
    const r = await llegada(s);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    s = r.body;
    const tarde = await cambiar(s, 2);
    expect(tarde.status).toBe(409);
    expect(tarde.body).toMatchObject({
      codigo: 'ESTADO_INVALIDO',
      mensaje: 'La moto ya volvió: después de la llegada no se puede cambiar',
    });
    const corregir = await http()
      .patch(`/api/v1/servicios/${s.id}/horas`)
      .set(f.jefe.auth)
      .send({ version: s.version, salida_en: hace(6), motivo: 'La salida se marcó mal en la app' });
    expect(corregir.body.codigo).toBe('HORA_INVALIDA');
    const d = await ver(s.id);
    expect(d.linea_tiempo.map((h) => h.tipo)).toContain('cambio_moto');
  });

  it('toda la venta va a la moto que termina, y el tiempo de uso se separa', async () => {
    const l = await liquidacion();
    const de = (i: number) => l.por_moto.find((m) => m.moto.id === f.motos[i]!.id);
    expect(de(1)).toMatchObject({ servicios: 1, valor_venta: '120000.00' });
    expect(de(0)?.valor_venta ?? '0.00').toBe('0.00');
    const v = VerificacionCierre.parse(
      (await http().get(`/api/v1/jornadas/${jornadaId}/cierre/verificacion`).set(sec.auth)).body,
    );
    const uso = (i: number) => v.uso_motos.find((m) => m.moto.id === f.motos[i]!.id)!;
    expect(uso(0)).toMatchObject({ servicios: 0, minutos_cobrados: 0 });
    // Salió hace 12 minutos y se cambió hace 7: cinco minutos en la primera, el resto en la segunda.
    expect(uso(0).minutos_uso).toBe(5);
    expect(uso(0).minutos_uso + uso(1).minutos_uso).toBe(s.minutos_reales);
  });

  it('el administrador también puede, y «OTRA» deja libre la que vuelve si así se pide', async () => {
    const x = await enElAgua(2, 3);
    const r = await cambiar(x, 3, { motivo_id: otra }, adm);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(await estadoMoto(2)).toEqual({ estado: 'disponible', observacion: null });
    // Y vuelve a la primera: dos cambios en el mismo servicio.
    const vuelta = await cambiar(r.body, 2, { a_mantenimiento: false });
    expect(vuelta.body.cambios_moto).toHaveLength(2);
    expect((await estadoMoto(3)).estado).toBe('disponible');
    expect((await llegada(vuelta.body)).status).toBe(200);
  });

  it('los motivos se administran en catálogos', async () => {
    const r = await http()
      .post('/api/v1/motivos-cambio-moto')
      .set(adm.auth)
      .send({ codigo: 'sin_gasolina', nombre: 'SIN GASOLINA' });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    await http()
      .patch(`/api/v1/motivos-cambio-moto/${r.body.id}`)
      .set(adm.auth)
      .send({ activo: false })
      .expect(200);
    const x = await enElAgua(2, 1);
    expect((await cambiar(x, 3, { motivo_id: r.body.id })).body.codigo).toBe('MOTIVO_INVALIDO');
    await llegada(x).expect(200);
  });
});

describe('no cobrar el exceso (RF-073)', () => {
  let s: ServicioRespuesta;

  it('pide un motivo y lo decide el jefe de playa o el administrador', async () => {
    s = (await llegada(await enElAgua(2, 24.5))).body;
    expect(s).toMatchObject({ minutos_exceso: 10, valor_exceso: '80000.00', saldo: '80000.00' });
    expect((await exceso(s, false, 'corto')).status).toBe(400);
    expect((await exceso(s, false, undefined, f.planillero)).status).toBe(403);
    expect((await exceso(s, true)).body.codigo).toBe('ESTADO_INVALIDO');
  });

  it('queda sin saldo, con la nota y los minutos a la vista', async () => {
    const r = await exceso(s, false);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({
      exceso_exonerado: true,
      minutos_exceso: 0,
      minutos_exonerados: 10,
      valor_exceso: '0.00',
      valor_total: '120000.00',
      saldo: '0.00',
      exoneracion_motivo: 'El cliente esperó a que lo remolcaran',
    });
    s = r.body;
    expect((await ver(s.id)).auditoria.at(-1)).toMatchObject({
      motivo: 'El cliente esperó a que lo remolcaran',
    });
    expect((await exceso(s, false)).body.codigo).toBe('ESTADO_INVALIDO');
  });

  it('corregir las horas no vuelve a cobrarlo; volver a cobrar, sí', async () => {
    const r = await http()
      .patch(`/api/v1/servicios/${s.id}/horas`)
      .set(f.jefe.auth)
      .send({
        version: s.version,
        salida_en: new Date(Date.parse(s.salida_en!) - 5 * MIN).toISOString(),
        motivo: 'La salida se marcó cinco minutos tarde',
      });
    expect(r.body).toMatchObject({ minutos_exceso: 0, minutos_exonerados: 15, saldo: '0.00' });
    const cobra = await exceso(r.body, true, 'El dueño pidió cobrarlo completo', adm);
    expect(cobra.body).toMatchObject({
      exceso_exonerado: false,
      minutos_exceso: 15,
      minutos_exonerados: 0,
      exoneracion_motivo: null,
      saldo: '120000.00',
    });
    s = cobra.body;
  });

  it('si ya lo habían pagado, queda la devolución como novedad', async () => {
    // Combinado: parte en efectivo y parte por Nequi.
    await pagar(s.id, '60000', { concepto: 'exceso' }).expect(201);
    await pagar(s.id, '60000', {
      concepto: 'exceso',
      medio_pago_id: nequi,
      referencia: `NQ${Date.now()}`,
    }).expect(201);
    const pagado = await ver(s.id);
    expect(pagado.saldo).toBe('0.00');
    const r = await exceso(pagado, false);
    expect(r.body.saldo).toBe('-120000.00');
    expect((await ver(s.id)).novedades).toMatchObject([
      { descripcion: 'Saldo a favor del cliente por $120.000 porque no se cobra el exceso' },
    ]);
  });

  it('sin exceso no hay nada que descartar, ni antes de la llegada', async () => {
    const x = await enElAgua(3, 2);
    expect((await exceso(x, false)).body.codigo).toBe('ESTADO_INVALIDO');
    const fin = (await llegada(x)).body;
    expect((await exceso(fin, false)).body.codigo).toBe('SIN_EXCESO');
  });
});

describe('planillera por el total del día (RN-07)', () => {
  it('suma los minutos cobrados de todas las motos y reparte en partes iguales de $5.000', async () => {
    const l = await liquidacion();
    const minutos = l.por_moto.reduce((t, m) => t + m.minutos_facturados, 0);
    // Cinco servicios de 15 minutos: el exceso que no se cobró no cuenta.
    expect(minutos).toBe(75);
    const pagos = l.por_moto.map((m) => Number(m.planillera));
    expect(pagos.reduce((t, x) => t + x, 0)).toBe(35_000);
    const activas = l.por_moto.filter((m) => m.minutos_facturados > 0).map((m) => +m.planillera);
    expect(activas.every((x) => x % 5000 === 0)).toBe(true);
    expect(Math.max(...activas) - Math.min(...activas)).toBeLessThanOrEqual(5000);
    const mia = MiDia.parse(
      (await http().get('/api/v1/yo/mi-dia').set(f.planillero.auth).expect(200)).body,
    );
    expect(mia.planillero).toMatchObject({ total: '35000.00', minutos: 75 });
  });

  it('después de tres horas paga $15.000 por hora, por medias horas', async () => {
    // 75 + 195 = 270 minutos, como la planilla del 15 de diciembre.
    const id = randomUUID();
    await http()
      .post('/api/v1/servicios')
      .set(f.planillero.auth)
      .send({ id, plan_tarifa_id: de15, minutos_adicionales: 180 })
      .expect(201);
    await pagar(id, '1560000').expect(201);
    await http()
      .post(`/api/v1/servicios/${id}/salida`)
      .set(f.planillero.auth)
      .send({ version: 2, moto_id: f.motos[4]!.id })
      .expect(200);
    const l = await liquidacion();
    expect(l.resumen_final!.pago_planillera).toBe('57500.00');
    expect(l.por_moto.reduce((t, m) => t + Number(m.planillera), 0)).toBe(57_500);
  });
});
