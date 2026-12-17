// T162, T169 · Centro de notificaciones (RF-052): las propias y las del rol, leídas por cada usuario; el
// aviso de los dispositivos que no sincronizan; y las suscripciones y envíos push a JP y PLA.
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ListadoNotificaciones } from '@malibu/contratos';
import { UnidadDeTrabajo } from '../../src/bd/unidad-trabajo.js';
import {
  NotificacionesService,
  type NuevaNotificacion,
} from '../../src/modulos/notificaciones/notificaciones.service.js';
import { PushService } from '../../src/modulos/notificaciones/push.service.js';
import { AlertasPlanificador } from '../../src/planificador/alertas.planificador.js';
import {
  cargarSemillas,
  conSesion,
  crearUsuario,
  type Entorno,
  ingresar,
  levantarEntorno,
} from '../apoyo/entorno.js';
import { abrirJornada, type Flota, prepararFlota, type Sesion } from '../apoyo/operacion.js';

let e: Entorno;
let f: Flota;
let jefe2: Sesion;
let adm: Sesion;
/** Otra aplicación con claves VAPID de prueba: el envío se reemplaza, así que no sale a la red. */
let app: Entorno['app'];
const http = () => request(app.getHttpServer());

beforeAll(async () => {
  e = await levantarEntorno();
  await cargarSemillas(e);
  f = await prepararFlota(e, 1);
  jefe2 = await conSesion(e, 'jefe_playa');
  adm = await conSesion(e, 'administrador');
  await abrirJornada(e, f);
  app = await e.otraApp({ VAPID_PUBLICA: 'clave-publica-de-prueba', VAPID_PRIVADA: 'x' });
}, 180_000);

afterAll(async () => {
  await e?.cerrar();
});

const crear = (n: NuevaNotificacion) =>
  e.app
    .get(UnidadDeTrabajo, { strict: false })
    .ejecutar({}, () => e.app.get(NotificacionesService, { strict: false }).crear(n));
const campana = async (s: Sesion) =>
  ListadoNotificaciones.parse((await e.http().get('/api/v1/notificaciones').set(s.auth)).body);

describe('campana', () => {
  it('cada usuario ve las suyas y las de su rol, y las lee por separado', async () => {
    const propia = await crear({ usuario_id: f.jefe.id, tipo: 'aviso', titulo: 'Para usted' });
    const delRol = await crear({ rol_destino: 'jefe_playa', tipo: 'aviso', titulo: 'Para el rol' });
    expect((await campana(f.jefe)).datos.map((n) => n.id)).toEqual([delRol.id, propia.id]);
    expect((await campana(jefe2)).datos.map((n) => n.id)).toEqual([delRol.id]);
    expect((await campana(adm)).datos).toEqual([]);

    const leer = (id: string, s: Sesion) =>
      e.http().post(`/api/v1/notificaciones/${id}/leer`).set(s.auth);
    expect((await leer(delRol.id, f.jefe)).body).toEqual({ no_leidas: 1 });
    expect((await leer(delRol.id, f.jefe)).body).toEqual({ no_leidas: 1 });
    expect((await campana(jefe2)).no_leidas).toBe(1);
    expect((await leer(propia.id, jefe2)).status).toBe(404);

    const todas = await e.http().post('/api/v1/notificaciones/leer').set(f.jefe.auth);
    expect(todas.body).toEqual({ no_leidas: 0 });
    expect((await campana(f.jefe)).datos.every((n) => n.leida)).toBe(true);
  });

  it('un usuario nuevo no hereda las notificaciones anteriores de su rol', async () => {
    const nuevo = await conSesion(e, 'jefe_playa');
    expect(await campana(nuevo)).toEqual({ datos: [], no_leidas: 0 });
  });
});

describe('dispositivos sin sincronizar (SRS 7.7)', () => {
  it('avisa una vez cuando un celular lleva más de 15 minutos con pendientes', async () => {
    const id = randomUUID();
    await e.db.query(
      `INSERT INTO alquiler.dispositivo (id, nombre, usuario_id, pendientes, pendientes_desde, ultimo_latido)
       VALUES ($1, 'Celular de prueba', $2, 3, now(), now())`,
      [id, f.planillero.id],
    );
    const planificador = e.app.get(AlertasPlanificador, { strict: false });
    const en = (min: number) => new Date(Date.now() + min * 60_000);
    expect(await planificador.revisarDispositivos(en(14))).toEqual([]);
    expect(await planificador.revisarDispositivos(en(16))).toEqual([id]);
    expect(await planificador.revisarDispositivos(en(20))).toEqual([]);
    for (const s of [jefe2, adm]) {
      expect((await campana(s)).datos[0]).toMatchObject({
        tipo: 'dispositivo_rezagado',
        titulo: 'Celular de prueba: sin sincronizar',
      });
    }
  });
});

describe('avisos push (SRS 9.5)', () => {
  const suscripcion = (n: string) => ({
    endpoint: `https://fcm.googleapis.com/fcm/send/${n}`,
    keys: { p256dh: 'BPublica_de-prueba', auth: 'secreto_auth' },
  });
  const suscribir = (auth: Record<string, string>, cuerpo: object) =>
    http().post('/api/v1/notificaciones/suscripcion').set(auth).send(cuerpo);
  // Cada aplicación de prueba firma los tokens con su propia clave.
  const enLaApp = async (s: Sesion) => ({
    Authorization: `Bearer ${(await ingresar({ http }, s)).token}`,
  });

  it('sin claves VAPID el servicio queda apagado', async () => {
    const r = await e.http().get('/api/v1/notificaciones/push').set(f.jefe.auth);
    expect(r.body).toEqual({ clave_publica: null });
    const s = await e
      .http()
      .post('/api/v1/notificaciones/suscripcion')
      .set(f.jefe.auth)
      .send(suscripcion('x'));
    expect(s.status).toBe(409);
  });

  it('solo se suscriben el jefe de playa y la planillera, y solo a servicios de navegador', async () => {
    const mot = await enLaApp(f.motoristas[0]!);
    expect((await suscribir(mot, suscripcion('m'))).status).toBe(403);
    const jefe = await enLaApp(f.jefe);
    for (const endpoint of [
      'http://fcm.googleapis.com/x',
      'https://localhost/x',
      'https://169.254.169.254/x',
      'https://fcm.googleapis.com.ejemplo.co/x',
    ]) {
      expect((await suscribir(jefe, { ...suscripcion('x'), endpoint })).status, endpoint).toBe(400);
    }
  });

  it('envía a los suscritos, retira las vencidas y no guarda las claves en la bitácora', async () => {
    const jefe = await enLaApp(f.jefe);
    const pla = await enLaApp(f.planillero);
    expect((await suscribir(jefe, suscripcion('jefe'))).status).toBe(204);
    expect((await suscribir(pla, suscripcion('pla'))).status).toBe(204);
    const push = app.get(PushService, { strict: false });
    const enviados: string[] = [];
    push.enviarA = async (s, carga) => {
      const { titulo } = JSON.parse(carga) as { titulo: string };
      enviados.push(`${s.endpoint.split('/').pop()}:${titulo}`);
      if (s.endpoint.endsWith('pla')) throw Object.assign(new Error('fin'), { statusCode: 410 });
    };
    expect(await push.enviar({ titulo: 'Uno' })).toBe(1);
    expect(enviados.sort()).toEqual(['jefe:Uno', 'pla:Uno']);
    enviados.length = 0;
    expect(await push.enviar({ titulo: 'Dos' })).toBe(1);
    expect(await push.enviar({ titulo: 'Tres' }, f.jefe.id)).toBe(0);
    expect(enviados).toEqual(['jefe:Dos']);

    const baja = await http()
      .delete('/api/v1/notificaciones/suscripcion')
      .set(jefe)
      .send({ endpoint: suscripcion('jefe').endpoint });
    expect(baja.status).toBe(204);
    expect(await push.enviar({ titulo: 'Cuatro' })).toBe(0);

    const { rows } = await e.db.query<{ despues: Record<string, unknown> }>(
      `SELECT despues FROM auditoria.registro WHERE tabla = 'suscripcion_push'`,
    );
    expect(rows.length).toBeGreaterThanOrEqual(3);
    for (const r of rows) {
      expect(r.despues).not.toHaveProperty('auth');
      expect(r.despues).not.toHaveProperty('p256dh');
    }
  });

  it('al salir, ese celular deja de recibir los avisos del usuario', async () => {
    const u = await crearUsuario(e.db, 'jefe_playa');
    const dispositivo = randomUUID();
    const ingreso = await http()
      .post('/api/v1/auth/ingresar')
      .set('X-Dispositivo-Id', dispositivo)
      .send({ usuario: u.usuario, contrasena: u.clave });
    const auth = {
      Authorization: `Bearer ${ingreso.body.token_acceso as string}`,
      'X-Dispositivo-Id': dispositivo,
    };
    expect((await suscribir(auth, suscripcion('compartido'))).status).toBe(204);
    const push = app.get(PushService, { strict: false });
    push.enviarA = async () => undefined;
    expect(await push.enviar({ titulo: 'Antes' })).toBe(1);
    expect((await http().post('/api/v1/auth/salir').set(auth)).status).toBe(204);
    expect(await push.enviar({ titulo: 'Después' })).toBe(0);
  });
});
