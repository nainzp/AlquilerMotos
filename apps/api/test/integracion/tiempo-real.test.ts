// T049, T052 · Socket.IO autenticado con salas asignadas por el servidor, y notificaciones emitidas
// después del COMMIT.
import type { AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NotificacionNueva } from '@malibu/contratos';
import { UnidadDeTrabajo } from '../../src/bd/unidad-trabajo.js';
import { NotificacionesService } from '../../src/modulos/notificaciones/notificaciones.service.js';
import { TiempoRealGateway } from '../../src/tiempo-real/tiempo-real.gateway.js';
import { crearUsuario, type Entorno, ingresar, levantarEntorno } from '../apoyo/entorno.js';

let e: Entorno;
let url: string;
const sockets: Socket[] = [];

beforeAll(async () => {
  e = await levantarEntorno();
  await e.app.listen(0, '127.0.0.1');
  url = `http://127.0.0.1:${(e.app.getHttpServer().address() as AddressInfo).port}`;
}, 180_000);

afterAll(async () => {
  for (const s of sockets) s.disconnect();
  await e?.cerrar();
});

function conectar(token?: string): Socket {
  const s = io(url, {
    transports: ['websocket'],
    auth: token ? { token } : {},
    reconnection: false,
  });
  sockets.push(s);
  return s;
}

function esperar<T>(s: Socket, evento: string, ms = 3000): Promise<T> {
  return new Promise((resolver, rechazar) => {
    const t = setTimeout(() => rechazar(new Error(`No llegó ${evento}`)), ms);
    s.once(evento, (dato: T) => {
      clearTimeout(t);
      resolver(dato);
    });
  });
}

/** Espera a que el servidor termine de asignar salas (una ida y vuelta después de conectar). */
async function conectado(s: Socket): Promise<void> {
  if (!s.connected) await esperar(s, 'connect');
  await new Promise((r) => setTimeout(r, 150));
}

async function sesion(rol: Parameters<typeof crearUsuario>[1]) {
  const u = await crearUsuario(e.db, rol);
  const { token } = await ingresar(e, u);
  return { u, token };
}

describe('tiempo real', () => {
  it('rechaza la conexión sin token válido con motivo no_autenticado', async () => {
    const s = conectar('token-falso');
    expect(await esperar<{ motivo: string }>(s, 'desconexion')).toEqual({
      motivo: 'no_autenticado',
    });
  });

  it('asigna salas por usuario, rol y jornada; el dueño no entra a la jornada', async () => {
    const jp = await sesion('jefe_playa');
    const due = await sesion('dueno');
    const { rows } = await e.db.query<{ id: string }>(
      `INSERT INTO alquiler.jornada (fecha, parametros_snapshot, abierta_por) VALUES ('2032-01-01', '{}', $1) RETURNING id`,
      [jp.u.id],
    );
    const jornadaId = rows[0]!.id;
    const sJp = conectar(jp.token);
    const sDue = conectar(due.token);
    await Promise.all([conectado(sJp), conectado(sDue)]);

    const gateway = e.app.get(TiempoRealGateway);
    const recibidoJp = esperar<Record<string, unknown>>(sJp, 'moto.estado');
    let dueRecibio = false;
    sDue.on('moto.estado', () => (dueRecibio = true));
    gateway.emitir('moto.estado', { moto_id: 'x', estado: 'en_agua' }, { jornadaId });
    expect(await recibidoJp).toMatchObject({
      moto_id: 'x',
      estado: 'en_agua',
      jornada_id: jornadaId,
    });

    const paraDueno = esperar<Record<string, unknown>>(sDue, 'jornada.estado');
    gateway.emitir('jornada.estado', { estado: 'cerrada' }, { duenoId: due.u.duenoId!, jornadaId });
    expect(await paraDueno).toMatchObject({ estado: 'cerrada' });
    expect(dueRecibio).toBe(false);
  });

  it('incorpora a los conectados a una jornada abierta después de conectarse', async () => {
    const pla = await sesion('planillero');
    const s = conectar(pla.token);
    await conectado(s);
    const { rows } = await e.db.query<{ id: string }>(
      `INSERT INTO alquiler.jornada (fecha, parametros_snapshot, abierta_por) VALUES ('2032-02-01', '{}', $1) RETURNING id`,
      [pla.u.id],
    );
    const gateway = e.app.get(TiempoRealGateway);
    gateway.incorporarAJornada(rows[0]!.id);
    await new Promise((r) => setTimeout(r, 100));
    const recibido = esperar<Record<string, unknown>>(s, 'caja.actualizada');
    gateway.emitir('caja.actualizada', { total_esperado: '0.00' }, { jornadaId: rows[0]!.id });
    expect(await recibido).toMatchObject({ total_esperado: '0.00' });
  });

  it('desconecta con motivo token_vencido cuando vence el token', async () => {
    const mot = await sesion('motorista');
    const { TokensService } = await import('../../src/modulos/auth/tokens.service.js');
    const tokens = e.app.get(TokensService);
    const { usuario } = await tokens.verificarAcceso(mot.token);
    // Vence en 2 a 3 s (se redondea al segundo): con menos, puede vencer antes de conectar.
    const { SignJWT } = await import('jose');
    const corto = await new SignJWT({
      rol: usuario.rol,
      emp: usuario.empleadoId,
      due: null,
      ses: usuario.sesionId,
    })
      .setProtectedHeader({ alg: 'HS256', kid: e.config.JWT_KID })
      .setSubject(usuario.id)
      .setIssuedAt()
      .setExpirationTime(Math.floor(Date.now() / 1000) + 3)
      .setAudience('malibu-api')
      .sign(new TextEncoder().encode(e.config.JWT_CLAVE));
    const s = conectar(corto);
    expect(await esperar<{ motivo: string }>(s, 'desconexion', 8000)).toEqual({
      motivo: 'token_vencido',
    });
  });

  it('las notificaciones se emiten solo después del COMMIT', async () => {
    const jp = await sesion('jefe_playa');
    const s = conectar(jp.token);
    await conectado(s);
    const unidad = e.app.get(UnidadDeTrabajo);
    const notificaciones = e.app.get(NotificacionesService);

    // Transacción que falla: ni fila ni evento.
    let recibidas = 0;
    s.on('notificacion.nueva', () => (recibidas += 1));
    await expect(
      unidad.ejecutar({ usuarioId: jp.u.id }, async () => {
        await notificaciones.crear({
          usuario_id: jp.u.id,
          tipo: 'prueba',
          titulo: 'No debe llegar',
        });
        throw new Error('falla');
      }),
    ).rejects.toThrow('falla');
    await new Promise((r) => setTimeout(r, 150));
    expect(recibidas).toBe(0);

    const llega = esperar<unknown>(s, 'notificacion.nueva');
    const { id } = await unidad.ejecutar({ usuarioId: jp.u.id }, () =>
      notificaciones.crear({
        usuario_id: jp.u.id,
        tipo: 'vencido',
        titulo: 'Moto vencida',
        enlace: '/playa',
      }),
    );
    const evento = NotificacionNueva.parse(await llega);
    expect(evento).toMatchObject({
      id,
      tipo: 'vencido',
      titulo: 'Moto vencida',
      cuerpo: null,
      enlace: '/playa',
    });

    // Por rol: llega a todos los conectados con ese rol.
    const porRol = esperar<unknown>(s, 'notificacion.nueva');
    await unidad.ejecutar({}, () =>
      notificaciones.crear({ rol_destino: 'jefe_playa', tipo: 'aviso', titulo: 'Para JP' }),
    );
    expect(await porRol).toMatchObject({ titulo: 'Para JP' });
    const { rows } = await e.db.query(
      `SELECT count(*)::int AS n FROM alquiler.notificacion WHERE titulo = 'No debe llegar'`,
    );
    expect(rows[0].n).toBe(0);
  });
});
