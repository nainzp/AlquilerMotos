// T118 · Liquidación preliminar, «Mi día», ahorro, firma del motorista y transferencias (RF-032 a
// RF-037, RF-064, RF-065, CP-02, CP-25). La jornada reproduce el ejemplo 2 del SRS: ESCORPION II con
// tres servicios (60, 15 y 15 + 4 de exceso), 8 galones, otros $10.000, almuerzo $15.000 y PR $16.500.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LiquidacionJornada, MiDia } from '@malibu/contratos';
import { UnidadDeTrabajo } from '../../src/bd/unidad-trabajo.js';
import { DefinitivaService } from '../../src/modulos/liquidacion/definitiva.service.js';
import { PreliminarPublicador } from '../../src/modulos/liquidacion/preliminar.publicador.js';
import { TiempoRealGateway } from '../../src/tiempo-real/tiempo-real.gateway.js';
import { cargarSemillas, conSesion, type Entorno, levantarEntorno } from '../apoyo/entorno.js';
import {
  abrirJornada,
  type Flota,
  medio,
  planes,
  type Planes,
  prepararFlota,
  type Sesion,
} from '../apoyo/operacion.js';

let e: Entorno;
let adm: Sesion;
let sec: Sesion;
let dueno: Sesion;
let f: Flota;
let p: Planes;
let efectivo: number;
let jornadaId: string;
const tipos: Record<string, number> = {};
const PIN = '583920';

const MIN = 60_000;
const hace = (ms: number) => new Date(Date.now() - ms).toISOString();

beforeAll(async () => {
  e = await levantarEntorno();
  await cargarSemillas(e);
  adm = await conSesion(e, 'administrador');
  sec = await conSesion(e, 'secretaria');
  dueno = await conSesion(e, 'dueno');
  f = await prepararFlota(e, 2);
  p = await planes(e);
  efectivo = await medio(e, 'efectivo');
  const g = await e.db.query<{ id: number; codigo: string }>(
    `SELECT id, codigo FROM alquiler.tipo_gasto`,
  );
  for (const t of g.rows) tipos[t.codigo] = t.id;
  // La moto 0 es del dueño con sesión (alcance propio de D-02).
  await e.db.query(`UPDATE alquiler.moto SET dueno_id = $1 WHERE id = $2`, [
    dueno.duenoId,
    f.motos[0]!.id,
  ]);
  jornadaId = await abrirJornada(e, f);
  await sembrarEjemplo2();
}, 180_000);

afterAll(async () => {
  await e?.cerrar();
});

const http = () => e.http();

/** Vende, cobra, sale y llega. Con `exceso`, la salida es de hace 18:05 sobre 15 minutos (4 de exceso). */
async function servicio(plan: number, exceso = false): Promise<string> {
  const v = await http()
    .post('/api/v1/servicios')
    .set(f.jefe.auth)
    .send({ id: randomUUID(), moto_id: f.motos[0]!.id, plan_tarifa_id: plan });
  expect(v.status).toBe(201);
  const pago = (valor: string, concepto = 'plan') =>
    http()
      .post('/api/v1/pagos')
      .set(f.jefe.auth)
      .send({ id: randomUUID(), servicio_id: v.body.id, concepto, medio_pago_id: efectivo, valor });
  expect((await pago(v.body.valor_total)).status).toBe(201);
  const { version } = (await http().get(`/api/v1/servicios/${v.body.id}`).set(f.jefe.auth)).body;
  const llegada = hace(5_000);
  const salidaEn = new Date(Date.parse(llegada) - (18 * MIN + 5_000)).toISOString();
  const sal = await http()
    .post(`/api/v1/servicios/${v.body.id}/salida`)
    .set(f.jefe.auth)
    .send({
      version,
      motorista_id: f.motoristas[0]!.empleadoId,
      ...(exceso ? { salida_en: salidaEn, hora_origen: 'dispositivo' } : {}),
    });
  expect(sal.status).toBe(200);
  const lle = await http()
    .post(`/api/v1/servicios/${v.body.id}/llegada`)
    .set(f.jefe.auth)
    .send(
      exceso
        ? { version: sal.body.version, llegada_en: llegada, hora_origen: 'dispositivo' }
        : { version: sal.body.version },
    );
  expect(lle.status).toBe(200);
  if (exceso) {
    expect(lle.body.minutos_exceso).toBe(4);
    expect((await pago(lle.body.saldo, 'exceso')).status).toBe(201);
  }
  return v.body.id as string;
}

async function tanqueo(galones: string): Promise<string> {
  const t = await http()
    .post('/api/v1/tanqueos')
    .set(f.planillero.auth)
    .send({ id: randomUUID(), moto_id: f.motos[0]!.id, galones });
  expect(t.status).toBe(201);
  return t.body.id as string;
}

const aprobar = (id: string) => http().post(`/api/v1/tanqueos/${id}/aprobar`).set(f.jefe.auth);

async function sembrarEjemplo2(): Promise<void> {
  // El de exceso primero: sus horas de dispositivo quedan antes de las salidas con hora del servidor.
  await servicio(p.de15, true);
  await servicio(p.de60);
  await servicio(p.de15);
  expect((await aprobar(await tanqueo('8'))).status).toBe(200);
  for (const [codigo, valor] of [
    ['otros_playa', '10000'],
    ['almuerzo', '15000'],
  ] as const) {
    const r = await http()
      .post('/api/v1/gastos')
      .set(f.planillero.auth)
      .send({
        id: randomUUID(),
        tipo_gasto_id: tipos[codigo],
        moto_id: f.motos[0]!.id,
        valor,
        descripcion: `Gasto ${codigo}`,
        medio_pago_id: efectivo,
      });
    expect(r.status).toBe(201);
  }
  const pr = await http()
    .put(`/api/v1/jornadas/${jornadaId}/precio-real-galon`)
    .set(sec.auth)
    .send({ precio: '16500' });
  expect(pr.status).toBe(200);
}

const liquidacion = (s: Sesion, consulta = '') =>
  http().get(`/api/v1/jornadas/${jornadaId}/liquidacion${consulta}`).set(s.auth);
const miDia = async (s: Sesion) => {
  const r = await http().get('/api/v1/yo/mi-dia').set(s.auth);
  expect(r.status).toBe(200);
  return MiDia.parse(r.body);
};
const ahorro = (s: Sesion, empleadoId: string, valor: string) =>
  http()
    .put(`/api/v1/jornadas/${jornadaId}/motoristas/${empleadoId}/ahorro`)
    .set(s.auth)
    .send({ valor });
/** Notificaciones «firma_invalidada» del usuario. */
const avisos = async (usuarioId: string) => {
  const { rows } = await e.db.query<{ n: string }>(
    `SELECT count(*) AS n FROM alquiler.notificacion
     WHERE usuario_id = $1 AND tipo = 'firma_invalidada'`,
    [usuarioId],
  );
  return Number(rows[0]!.n);
};
/** El día se firma con el cierre iniciado; los registros se corrigen con la jornada abierta. */
const pasarA = (estado: 'abierta' | 'en_cierre') =>
  e.db.query(`UPDATE alquiler.jornada SET estado = $2 WHERE id = $1`, [jornadaId, estado]);
const firmar = (s: Sesion, cuerpo: Record<string, unknown>) =>
  http()
    .post(`/api/v1/jornadas/${jornadaId}/motoristas/${s.empleadoId}/firma`)
    .set(s.auth)
    .send(cuerpo);

describe('liquidación preliminar (RF-032, CP-02)', () => {
  it('la jornada del ejemplo 2 da los valores de CP-02, marcada «preliminar»', async () => {
    const r = await liquidacion(sec);
    expect(r.status).toBe(200);
    const l = LiquidacionJornada.parse(r.body);
    expect(l).toMatchObject({ tipo: 'preliminar', version: 0, versiones: [], vigente: true });
    const moto = l.por_moto.find((m) => m.moto.id === f.motos[0]!.id)!;
    expect(moto).toMatchObject({
      servicios: 3,
      minutos_facturados: 94,
      valor_venta: '672000.00',
      ingreso_empresa: '134400.00',
      neto: '537600.00',
      galones: '8.00',
      gasolina: '140000.00',
      otros_playa: '10000.00',
      planillera: '35000.00',
      almuerzo: '15000.00',
      base_calculo: '337600.00',
      motorista: '67520.00',
      mantenimiento: '6752.00',
      motorista_neto: '60768.00',
      ingreso_dueno: '270080.00',
    });
    expect(l.fondos?.gasolina).toMatchObject({
      precio_real: '16500.00',
      precio_origen: 'real',
      diferencia_dia: '8000.00',
    });
    expect(l.fondos?.mantenimiento.aporte_dia).toBe('6752.00');
    expect(l.resumen_final).toMatchObject({ total_vendido: '672000.00', ahorro_empleados: '0.00' });
    // La preliminar no tiene líneas guardadas: ninguna admite transferencia.
    expect(l.beneficiarios.every((b) => b.id === null)).toBe(true);
    const lineaDueno = l.beneficiarios.find((b) => b.tipo === 'dueno')!;
    expect(lineaDueno.cuenta).not.toBeNull();
  });

  it('el vendedor no consulta la liquidación (M16)', async () => {
    const ven = await conSesion(e, 'vendedor');
    const r = await liquidacion(ven);
    expect(r.status).toBe(403);
    expect(r.body.codigo).toBe('SIN_PERMISO');
  });

  it('con alcance propio, el motorista ve solo su fila y sus líneas', async () => {
    const [m0, m1] = f.motoristas;
    const propio = LiquidacionJornada.parse((await liquidacion(m0!)).body);
    expect(propio.por_moto).toEqual([]);
    expect(propio.fondos).toBeNull();
    expect(propio.resumen_final).toBeNull();
    expect(propio.motoristas.map((m) => m.motorista.id)).toEqual([m0!.empleadoId]);
    // La bolsa del día sí la ven todos: explica su parte.
    expect(propio.bolsa).toEqual({ total: '67520.00', motoristas: 2 });
    expect(propio.beneficiarios.every((b) => b.beneficiario.id === m0!.empleadoId)).toBe(true);

    const otro = LiquidacionJornada.parse((await liquidacion(m1!)).body);
    expect(otro.motoristas.some((m) => m.motorista.id === m0!.empleadoId)).toBe(false);
    expect(otro.beneficiarios.map((b) => [b.beneficiario.id, b.valor])).toEqual([
      [m1!.empleadoId, '30384.00'],
    ]);
  });

  it('el dueño no ve la preliminar si `dueno.ve_preliminar` es falso', async () => {
    const r = await liquidacion(dueno);
    expect(r.status).toBe(403);
    expect(r.body.codigo).toBe('PRELIMINAR_NO_VISIBLE');
  });
});

describe('Mi día (RF-034, RF-036, M-11)', () => {
  it('la bolsa del día se reparte por igual, también con quien no atendió (RN-11)', async () => {
    const [m0, m1] = f.motoristas;
    const d = await miDia(m0!);
    expect(d).toMatchObject({ tipo: 'preliminar', planillero: null, vendedor: null });
    expect(d.motorista).toMatchObject({
      empleado_id: m0!.empleadoId,
      bolsa: { total: '67520.00', motoristas: 2 },
      comision: '33760.00',
      mantenimiento: '3376.00',
      neto: '30384.00',
      ahorro: '0.00',
      transferencia: '30384.00',
      saldo_ahorro: '0.00',
      firma: { estado: 'pendiente', firmado_en: null },
      editable: true,
      en_turno: true,
      firmable: false,
      por_moto: [],
    });
    expect(d.motorista!.servicios).toHaveLength(3);

    const otro = await miDia(m1!);
    expect(otro.motorista).toMatchObject({ comision: '33760.00', servicios: [], por_moto: [] });

    const fuera = await miDia(await conSesion(e, 'motorista'));
    expect(fuera.motorista).toMatchObject({ comision: '0.00', en_turno: false });
  });

  it('la planillera ve su pago por moto y el total', async () => {
    const d = await miDia(f.planillero);
    expect(d.motorista).toBeNull();
    expect(d.planillero?.total).toBe('35000.00');
    expect(d.planillero?.por_moto).toEqual([
      { moto: { id: f.motos[0]!.id, nombre: f.motos[0]!.nombre }, minutos: 94, pago: '35000.00' },
    ]);
  });

  it('los roles de oficina no tienen «Mi día»', async () => {
    const r = await http().get('/api/v1/yo/mi-dia').set(sec.auth);
    expect(r.status).toBe(403);
  });
});

describe('ahorro y firma del motorista (RF-064, RF-065, CP-25)', () => {
  it('un ahorro mayor que el pago neto responde 422', async () => {
    const m0 = f.motoristas[0]!;
    const r = await ahorro(m0, m0.empleadoId!, '70000');
    expect(r.status).toBe(422);
    expect(r.body.codigo).toBe('AHORRO_SUPERA_NETO');
    expect((await ahorro(m0, m0.empleadoId!, '1000.50')).status).toBe(400);
  });

  it('un motorista no registra el ahorro de otro', async () => {
    const r = await ahorro(f.motoristas[1]!, f.motoristas[0]!.empleadoId!, '5000');
    expect(r.status).toBe(403);
    expect(r.body.codigo).toBe('FUERA_DE_ALCANCE');
  });

  it('con $10.000 de ahorro la transferencia es $20.384 y hay línea ahorro_motorista (CP-25)', async () => {
    const m0 = f.motoristas[0]!;
    const r = await ahorro(m0, m0.empleadoId!, '10000');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ahorro: '10000.00', firma: { estado: 'pendiente' } });

    const l = LiquidacionJornada.parse((await liquidacion(sec)).body);
    const fila = l.motoristas.find((m) => m.motorista.id === m0.empleadoId)!;
    expect(fila).toMatchObject({ ahorro: '10000.00', transferencia: '20384.00' });
    const lineas = l.beneficiarios.filter((b) => b.beneficiario.id === m0.empleadoId);
    expect(lineas.map((b) => [b.tipo, b.valor])).toEqual([
      ['motorista', '20384.00'],
      ['ahorro_motorista', '10000.00'],
    ]);
    expect(l.resumen_final?.ahorro_empleados).toBe('10000.00');
  });

  it('la firma con PIN guarda la huella; con otra huella o PIN errado no firma', async () => {
    const m0 = f.motoristas[0]!;
    const pin = await http()
      .put('/api/v1/auth/pin')
      .set(m0.auth)
      .send({ contrasena: m0.clave, pin: PIN });
    expect(pin.status).toBe(204);
    const antes = (await miDia(m0)).motorista!;
    const temprano = await firmar(m0, { pin: PIN, hash: antes.huella });
    expect(temprano.status).toBe(409);
    expect(temprano.body.codigo).toBe('FIRMA_ANTES_DEL_CIERRE');
    await pasarA('en_cierre');
    const { huella, firmable } = (await miDia(m0)).motorista!;
    expect(firmable).toBe(true);

    const otraHuella = await firmar(m0, { pin: PIN, hash: '0'.repeat(64) });
    expect(otraHuella.status).toBe(409);
    expect(otraHuella.body.codigo).toBe('HUELLA_DESACTUALIZADA');
    const pinErrado = await firmar(m0, { pin: '111999', hash: huella });
    expect(pinErrado.status).toBe(401);
    expect(pinErrado.body.codigo).toBe('PIN_INCORRECTO');
    // Nadie firma por otro motorista, ni siquiera el administrador.
    const ajena = await http()
      .post(`/api/v1/jornadas/${jornadaId}/motoristas/${m0.empleadoId}/firma`)
      .set(adm.auth)
      .send({ pin: PIN, hash: huella });
    expect(ajena.status).toBe(403);

    const r = await firmar(m0, { pin: PIN, hash: huella });
    expect(r.status).toBe(200);
    expect(r.body.firma.estado).toBe('firmada');
    const { rows } = await e.db.query<{ hash_firma: string; firmado_por: string }>(
      `SELECT hash_firma, firmado_por FROM alquiler.jornada_motorista
       WHERE jornada_id = $1 AND empleado_id = $2`,
      [jornadaId, m0.empleadoId],
    );
    expect(rows[0]).toEqual({ hash_firma: huella, firmado_por: m0.id });
    expect((await miDia(m0)).motorista!.firma.estado).toBe('firmada');
  });

  it('cambiar el ahorro invalida la firma y, si lo cambió otro, se le notifica', async () => {
    const m0 = f.motoristas[0]!;
    const r = await ahorro(f.jefe, m0.empleadoId!, '5000');
    expect(r.status).toBe(200);
    expect(r.body.firma).toEqual({ estado: 'pendiente', firmado_en: null });
    expect(await avisos(m0.id)).toBe(1);
  });

  it('corregir un tanqueo de su moto invalida la firma y se lo notifica (RF-065)', async () => {
    const m0 = f.motoristas[0]!;
    const { huella } = (await miDia(m0)).motorista!;
    expect((await firmar(m0, { pin: PIN, hash: huella })).status).toBe(200);
    await pasarA('abierta');

    // Un tanqueo por aprobar aún no cambia la comisión: la firma sigue.
    const id = await tanqueo('2');
    expect((await miDia(m0)).motorista!.firma.estado).toBe('firmada');

    expect((await aprobar(id)).status).toBe(200);
    const d = await miDia(m0);
    expect(d.motorista!.firma.estado).toBe('pendiente');
    expect(d.motorista!.comision).not.toBe('33760.00');
    expect(d.motorista!.huella).not.toBe(huella);
    expect(await avisos(m0.id)).toBe(2);
  });
});

describe('publicación de la preliminar (D-6)', () => {
  it('varios cambios seguidos se publican una sola vez después de la espera', async () => {
    const publicador = e.app.get(PreliminarPublicador);
    const gateway = e.app.get(TiempoRealGateway);
    const emitidos: { evento: string; carga: Record<string, unknown> }[] = [];
    const original = gateway.emitir.bind(gateway);
    gateway.emitir = ((evento: string, carga: object, destino: never) => {
      if (evento === 'liquidacion.preliminar')
        emitidos.push({ evento, carga: carga as Record<string, unknown> });
      return original(evento, carga, destino);
    }) as typeof gateway.emitir;
    const espera = publicador.espera;
    // Holgada para que, con toda la batería corriendo en paralelo, los dos cambios caigan dentro
    // de la misma espera.
    publicador.espera = 1_000;
    const completasHastaAhora = () => emitidos.filter((x) => x.carga.totales !== null);
    try {
      const m0 = f.motoristas[0]!;
      await ahorro(f.jefe, m0.empleadoId!, '4000');
      await ahorro(f.jefe, m0.empleadoId!, '3000');
      expect(completasHastaAhora()).toHaveLength(0);
      for (let t = 0; t < 40 && completasHastaAhora().length === 0; t++) {
        await new Promise((r) => setTimeout(r, 100));
      }
      await new Promise((r) => setTimeout(r, 300));
      // Una emisión completa para la oficina y una señal sin cifras por rol de playa.
      const completas = completasHastaAhora();
      expect(completas).toHaveLength(3);
      expect(completas[0]!.carga).toMatchObject({ version: 0 });
      expect((completas[0]!.carga.por_moto as unknown[]).length).toBe(2);
    } finally {
      publicador.espera = espera;
      gateway.emitir = original;
    }
  });
});

describe('transferencias (RF-037)', () => {
  let lineas: LiquidacionJornada['beneficiarios'];

  const transferir = (s: Sesion, id: string, cuerpo: Record<string, unknown> = {}) =>
    http()
      .post(`/api/v1/beneficiarios/${id}/transferencia`)
      .set(s.auth)
      .send({ referencia: 'TRF-0001', transferido_en: new Date().toISOString(), ...cuerpo });

  it('una línea inexistente responde 404', async () => {
    const r = await transferir(sec, randomUUID());
    expect(r.status).toBe(404);
  });

  it('con la definitiva guardada, la consulta la marca «definitiva v1»', async () => {
    const unidad = e.app.get(UnidadDeTrabajo);
    await unidad.ejecutar({ usuarioId: adm.id }, () =>
      e.app.get(DefinitivaService).guardar(jornadaId, 1),
    );
    await e.db.query(
      `UPDATE alquiler.jornada SET estado = 'cerrada', cerrada_en = now(), version_liquidacion = 1
       WHERE id = $1`,
      [jornadaId],
    );
    const l = LiquidacionJornada.parse((await liquidacion(sec)).body);
    expect(l).toMatchObject({ tipo: 'definitiva', version: 1, versiones: [1], vigente: true });
    expect(l.beneficiarios.every((b) => b.id !== null)).toBe(true);
    lineas = l.beneficiarios;
    // El ahorro ya no se puede cambiar con la jornada cerrada.
    const m0 = f.motoristas[0]!;
    expect((await ahorro(sec, m0.empleadoId!, '1000')).status).toBe(409);
  });

  it('el dueño ve su liquidación definitiva con la cuenta enmascarada', async () => {
    await e.db.query(`UPDATE alquiler.dueno SET numero_cuenta = '0012345678' WHERE id = $1`, [
      dueno.duenoId,
    ]);
    const l = LiquidacionJornada.parse((await liquidacion(dueno)).body);
    expect(l.por_moto.map((m) => m.moto.id)).toEqual([f.motos[0]!.id]);
    expect(l.beneficiarios.map((b) => b.tipo)).toEqual(['dueno']);
    expect(l.beneficiarios[0]!.cuenta?.numero_cuenta).toBe('••••5678');
    const deSec = LiquidacionJornada.parse((await liquidacion(sec)).body);
    expect(deSec.beneficiarios.find((b) => b.tipo === 'dueno')?.cuenta?.numero_cuenta).toBe(
      '0012345678',
    );
  });

  it('la línea de la empresa no se transfiere; la del motorista sí, con referencia', async () => {
    const empresa = lineas.find((b) => b.tipo === 'empresa')!;
    const r1 = await transferir(sec, empresa.id!);
    expect(r1.status).toBe(422);
    expect(r1.body.codigo).toBe('LINEA_NO_TRANSFERIBLE');

    const motorista = lineas.find(
      (b) => b.tipo === 'motorista' && b.beneficiario.id === f.motoristas[0]!.empleadoId,
    )!;
    expect((await transferir(sec, motorista.id!, { referencia: '' })).status).toBe(400);
    expect((await transferir(f.jefe, motorista.id!)).status).toBe(403);
    const r2 = await transferir(sec, motorista.id!);
    expect(r2.status).toBe(200);
    expect(r2.body).toMatchObject({ estado_transferencia: 'transferido', referencia: 'TRF-0001' });
    expect(r2.body.transferido_por.id).toBe(sec.id);

    const otraVez = await transferir(sec, motorista.id!);
    expect(otraVez.status).toBe(409);
    expect((await miDia(f.motoristas[0]!)).motorista!.pago?.estado).toBe('transferido');
  });

  it('retener exige motivo; una línea no vigente no admite transferencias', async () => {
    const lineaDueno = lineas.find((b) => b.tipo === 'dueno')!;
    const r = await http()
      .post(`/api/v1/beneficiarios/${lineaDueno.id}/retener`)
      .set(adm.auth)
      .send({ motivo: 'Cuenta bancaria por confirmar' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      estado_transferencia: 'retenido',
      motivo_retencion: 'Cuenta bancaria por confirmar',
    });

    const planillera = lineas.find((b) => b.tipo === 'planillero')!;
    await e.db.query(`UPDATE alquiler.liquidacion_beneficiario SET vigente = false WHERE id = $1`, [
      planillera.id,
    ]);
    const t = await transferir(sec, planillera.id!);
    expect(t.status).toBe(409);
    expect(t.body.codigo).toBe('LIQUIDACION_NO_VIGENTE');
  });

  it('el fondo de mantenimiento suma los aportes de las definitivas (RF-035)', async () => {
    const r = await http().get('/api/v1/fondos-mantenimiento').set(sec.auth);
    expect(r.status).toBe(200);
    const fila = r.body.por_moto.find(
      (m: { moto: { id: string } }) => m.moto.id === f.motos[0]!.id,
    );
    expect(fila.aportado).toBe(r.body.saldo);
    expect(Number(r.body.saldo)).toBeGreaterThan(0);
    const jp = await http().get('/api/v1/fondos-mantenimiento').set(f.jefe.auth);
    expect(jp.status).toBe(403);
  });
});
