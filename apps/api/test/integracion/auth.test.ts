// T046, T047, T063 · Autenticación y sesión de punta a punta contra PostgreSQL 16 efímero, con la API
// conectada como app_runtime (RF-057 a RF-061, CP-21): bloqueo, rotación de la renovación,
// restablecimiento por el administrador y PIN de playa.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ErrorApi,
  IngresoRespuesta,
  RenovarRespuesta,
  SaludRespuesta,
  YoRespuesta,
} from '@malibu/contratos';
import {
  CLAVE_PRUEBA,
  conSesion,
  cookieRenovacion,
  crearUsuario,
  type Entorno,
  ingresar,
  levantarEntorno,
} from '../apoyo/entorno.js';

let e: Entorno;

beforeAll(async () => {
  e = await levantarEntorno();
}, 180_000);

afterAll(async () => {
  await e?.cerrar();
});

async function eventos(tipo: string, filtro: { usuarioId?: string; usuarioIntentado?: string }) {
  const { rows } = await e.db.query(
    `SELECT tipo, usuario_id, usuario_intentado, detalle FROM auditoria.evento_seguridad
     WHERE tipo = $1 AND ($2::uuid IS NULL OR usuario_id = $2) AND ($3::text IS NULL OR usuario_intentado = $3)`,
    [tipo, filtro.usuarioId ?? null, filtro.usuarioIntentado ?? null],
  );
  return rows;
}

describe('POST /auth/ingresar', () => {
  it('entrega el token de acceso y la cookie de renovación segura', async () => {
    const u = await crearUsuario(e.db, 'secretaria', { debeCambiarClave: true });
    const r = await e
      .http()
      .post('/api/v1/auth/ingresar')
      .set('User-Agent', 'prueba')
      .send({ usuario: u.usuario.toUpperCase(), contrasena: CLAVE_PRUEBA });

    expect(r.status).toBe(200);
    const cuerpo = IngresoRespuesta.parse(r.body);
    expect(cuerpo.usuario).toMatchObject({ id: u.id, rol: 'secretaria', debe_cambiar_clave: true });
    expect(r.body).not.toHaveProperty('renovacion');
    expect(r.headers['x-servidor-en']).toBeDefined();
    const cookie = ([] as string[])
      .concat(r.headers['set-cookie'] ?? [])
      .find((c) => c.startsWith('malibu_renovacion='));
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/Secure/);
    expect(cookie).toMatch(/SameSite=Strict/);
    expect(cookie).toMatch(/Path=\/api\/v1\/auth/);
    expect(await eventos('login_ok', { usuarioId: u.id })).toHaveLength(1);
  });

  it('responde lo mismo si la contraseña es incorrecta o si el usuario no existe', async () => {
    const u = await crearUsuario(e.db, 'vendedor');
    const mala = await e
      .http()
      .post('/api/v1/auth/ingresar')
      .send({ usuario: u.usuario, contrasena: 'otra-clave-1' });
    const nadie = await e
      .http()
      .post('/api/v1/auth/ingresar')
      .send({ usuario: 'no.existe', contrasena: 'otra-clave-1' });
    for (const r of [mala, nadie]) {
      expect(r.status).toBe(401);
      expect(ErrorApi.parse(r.body)).toEqual({
        codigo: 'CREDENCIALES_INVALIDAS',
        mensaje: 'Usuario o contraseña incorrectos',
      });
    }
    expect(await eventos('login_fallido', { usuarioId: u.id })).toHaveLength(1);
    expect(await eventos('login_fallido', { usuarioIntentado: 'no.existe' })).toHaveLength(1);
  });

  it('bloquea la cuenta 15 minutos tras 5 fallos, aun con la contraseña correcta', async () => {
    const u = await crearUsuario(e.db, 'jefe_playa');
    for (let i = 0; i < 5; i++) {
      const r = await e
        .http()
        .post('/api/v1/auth/ingresar')
        .send({ usuario: u.usuario, contrasena: `mala-${i}-xxxx` });
      expect(r.body.codigo).toBe('CREDENCIALES_INVALIDAS');
    }
    const r = await e
      .http()
      .post('/api/v1/auth/ingresar')
      .send({ usuario: u.usuario, contrasena: CLAVE_PRUEBA });
    expect(r.status).toBe(401);
    expect(r.body).toEqual({
      codigo: 'CUENTA_BLOQUEADA',
      mensaje: 'Cuenta bloqueada temporalmente',
    });
    expect(await eventos('bloqueo', { usuarioId: u.id })).toHaveLength(1);
    const { rows } = await e.db.query(
      `SELECT bloqueado_hasta > now() + interval '14 minutes' AS bloqueado FROM alquiler.usuario WHERE id = $1`,
      [u.id],
    );
    expect(rows[0].bloqueado).toBe(true);
  });

  it('un usuario inexistente también queda «bloqueado» tras 5 fallos (no revela si existe)', async () => {
    const nombre = `fantasma${Date.now()}`;
    for (let i = 0; i < 5; i++) {
      await e
        .http()
        .post('/api/v1/auth/ingresar')
        .send({ usuario: nombre, contrasena: 'cualquier-cosa' });
    }
    const r = await e
      .http()
      .post('/api/v1/auth/ingresar')
      .send({ usuario: nombre, contrasena: 'cualquier-cosa' });
    expect(r.body.codigo).toBe('CUENTA_BLOQUEADA');
  });

  it('rechaza un usuario inactivo con el mensaje genérico', async () => {
    const u = await crearUsuario(e.db, 'motorista');
    await e.db.query('UPDATE alquiler.usuario SET activo = false WHERE id = $1', [u.id]);
    const r = await e
      .http()
      .post('/api/v1/auth/ingresar')
      .send({ usuario: u.usuario, contrasena: CLAVE_PRUEBA });
    expect(r.body.codigo).toBe('CREDENCIALES_INVALIDAS');
  });

  it('valida el cuerpo con el esquema del contrato (400 DATOS_INVALIDOS)', async () => {
    const r = await e.http().post('/api/v1/auth/ingresar').send({ usuario: 'x' });
    expect(r.status).toBe(400);
    expect(r.body.codigo).toBe('DATOS_INVALIDOS');
    expect(r.body.detalles[0].campo).toBe('contrasena');
  });

  it('limita los intentos por IP (429)', async () => {
    const app = await e.otraApp({ LIMITE_INGRESO_MIN: '2' });
    const { default: request } = await import('supertest');
    const codigos: number[] = [];
    for (let i = 0; i < 3; i++) {
      const r = await request(app.getHttpServer())
        .post('/api/v1/auth/ingresar')
        .send({ usuario: `limite${i}`, contrasena: 'cualquier-cosa' });
      codigos.push(r.status);
      if (r.status === 429) expect(r.body.codigo).toBe('DEMASIADAS_SOLICITUDES');
    }
    expect(codigos).toEqual([401, 401, 429]);
  });
});

describe('sesión', () => {
  it('GET /auth/yo devuelve el usuario, su vínculo y sus permisos efectivos', async () => {
    const u = await crearUsuario(e.db, 'motorista');
    const { token } = await ingresar(e, u);
    const r = await e.http().get('/api/v1/auth/yo').set('Authorization', `Bearer ${token}`);
    expect(r.status).toBe(200);
    const yo = YoRespuesta.parse(r.body);
    expect(yo).toMatchObject({
      id: u.id,
      rol: 'motorista',
      empleado_id: u.empleadoId,
      dueno_id: null,
    });
    expect(yo.permisos.M07).toEqual({ L: 'propio' });
    expect(yo.permisos.M02).toBeUndefined();
  });

  it('el token del dueño lleva su vínculo de dueño', async () => {
    const u = await crearUsuario(e.db, 'dueno');
    const { token } = await ingresar(e, u);
    const r = await e.http().get('/api/v1/auth/yo').set('Authorization', `Bearer ${token}`);
    expect(r.body).toMatchObject({ dueno_id: u.duenoId, empleado_id: null });
  });

  it('sin token, con un token alterado o con otro esquema responde 401 NO_AUTENTICADO', async () => {
    const u = await crearUsuario(e.db, 'administrador');
    const { token } = await ingresar(e, u);
    for (const cabecera of [undefined, `Bearer ${token}x`, `Basic ${token}`]) {
      const peticion = e.http().get('/api/v1/auth/yo');
      if (cabecera) peticion.set('Authorization', cabecera);
      const r = await peticion;
      expect(r.status).toBe(401);
      expect(r.body.codigo).toBe('NO_AUTENTICADO');
      expect(r.headers['x-servidor-en']).toBeDefined();
    }
  });

  it('POST /auth/renovar rota la cookie; reutilizar una rotada revoca la familia (CP-21)', async () => {
    const u = await crearUsuario(e.db, 'planillero');
    const { cookie: primera } = await ingresar(e, u);

    const r1 = await e.http().post('/api/v1/auth/renovar').set('Cookie', primera);
    expect(r1.status).toBe(200);
    RenovarRespuesta.parse(r1.body);
    const segunda = cookieRenovacion(r1.headers['set-cookie']);
    expect(segunda).not.toBe(primera);

    // Reutilizar la primera (ya rotada) revoca toda la familia, incluida la segunda.
    const reuso = await e.http().post('/api/v1/auth/renovar').set('Cookie', primera);
    expect(reuso.status).toBe(401);
    expect(await eventos('reutilizacion_token', { usuarioId: u.id })).toHaveLength(1);
    const r2 = await e.http().post('/api/v1/auth/renovar').set('Cookie', segunda);
    expect(r2.status).toBe(401);
    // El token de acceso de esa familia también deja de servir.
    const yo = await e
      .http()
      .get('/api/v1/auth/yo')
      .set('Authorization', `Bearer ${r1.body.token_acceso}`);
    expect(yo.status).toBe(401);
  });

  it('POST /auth/renovar sin cookie responde 401', async () => {
    const r = await e.http().post('/api/v1/auth/renovar');
    expect(r.status).toBe(401);
  });

  it('renovar falla si el usuario fue desactivado', async () => {
    const u = await crearUsuario(e.db, 'vendedor');
    const { cookie } = await ingresar(e, u);
    await e.db.query('UPDATE alquiler.usuario SET activo = false WHERE id = $1', [u.id]);
    const r = await e.http().post('/api/v1/auth/renovar').set('Cookie', cookie);
    expect(r.status).toBe(401);
  });

  it('POST /auth/salir revoca la sesión y borra la cookie', async () => {
    const u = await crearUsuario(e.db, 'jefe_playa');
    const { token, cookie } = await ingresar(e, u);
    const r = await e.http().post('/api/v1/auth/salir').set('Authorization', `Bearer ${token}`);
    expect(r.status).toBe(204);
    expect(([] as string[]).concat(r.headers['set-cookie'] ?? []).join()).toMatch(
      /malibu_renovacion=;/,
    );
    expect(
      (await e.http().get('/api/v1/auth/yo').set('Authorization', `Bearer ${token}`)).status,
    ).toBe(401);
    expect((await e.http().post('/api/v1/auth/renovar').set('Cookie', cookie)).status).toBe(401);
  });
});

describe('POST /auth/cambiar-clave', () => {
  it('exige la contraseña actual y una nueva fuerte; el cambio queda auditado con el usuario', async () => {
    const u = await crearUsuario(e.db, 'secretaria', { debeCambiarClave: true });
    const { token } = await ingresar(e, u);
    const cambiar = (actual: string, nueva: string) =>
      e
        .http()
        .post('/api/v1/auth/cambiar-clave')
        .set('Authorization', `Bearer ${token}`)
        .send({ actual, nueva });

    expect((await cambiar('incorrecta-1', 'Nueva-clave-segura-1')).body.codigo).toBe(
      'CONTRASENA_ACTUAL_INCORRECTA',
    );
    expect((await cambiar(CLAVE_PRUEBA, 'corta')).body.codigo).toBe('CONTRASENA_DEBIL');
    expect((await cambiar(CLAVE_PRUEBA, 'password123')).body.codigo).toBe('CONTRASENA_DEBIL');
    expect((await cambiar(CLAVE_PRUEBA, CLAVE_PRUEBA)).body.codigo).toBe('CONTRASENA_DEBIL');

    const r = await cambiar(CLAVE_PRUEBA, 'Nueva-clave-segura-1');
    expect(r.status).toBe(204);
    const { rows } = await e.db.query(
      `SELECT u.debe_cambiar_clave, a.usuario_id
       FROM alquiler.usuario u
       JOIN auditoria.registro a ON a.tabla = 'usuario' AND a.registro_id = u.id::text AND a.accion = 'U'
       WHERE u.id = $1 ORDER BY a.id DESC LIMIT 1`,
      [u.id],
    );
    expect(rows[0]).toEqual({ debe_cambiar_clave: false, usuario_id: u.id });
    const ingreso = await e
      .http()
      .post('/api/v1/auth/ingresar')
      .send({ usuario: u.usuario, contrasena: 'Nueva-clave-segura-1' });
    expect(ingreso.status).toBe(200);
  });
});

describe('aplicación', () => {
  it('GET /salud responde sin sesión', async () => {
    const r = await e.http().get('/api/v1/salud');
    expect(r.status).toBe(200);
    expect(SaludRespuesta.parse(r.body)).toEqual({ estado: 'ok', base: 'ok' });
    expect(r.headers['x-request-id']).toBeDefined();
    expect(r.headers['x-powered-by']).toBeUndefined();
    expect(r.headers['content-security-policy']).toBeDefined();
  });

  it('una ruta inexistente responde 404 con el formato de error', async () => {
    const r = await e.http().get('/api/v1/no-existe');
    expect(r.status).toBe(404);
    expect(ErrorApi.parse(r.body).codigo).toBe('NO_ENCONTRADO');
  });
});

describe('administración de sesiones por el administrador (RF-057, RF-061)', () => {
  it('restablecer la contraseña revoca los tokens anteriores (401) y da una temporal de un solo uso', async () => {
    const adm = await conSesion(e, 'administrador');
    const u = await conSesion(e, 'secretaria');
    const r = await e
      .http()
      .post(`/api/v1/usuarios/${u.id}/restablecer-clave`)
      .set(adm.auth)
      .send({});
    expect(r.status).toBe(200);
    const temporal = r.body.contrasena_temporal as string;
    expect(temporal.length).toBeGreaterThanOrEqual(10);

    expect((await e.http().get('/api/v1/auth/yo').set(u.auth)).status).toBe(401);
    expect((await e.http().post('/api/v1/auth/renovar').set('Cookie', u.cookie)).status).toBe(401);
    expect(
      (
        await e
          .http()
          .post('/api/v1/auth/ingresar')
          .send({ usuario: u.usuario, contrasena: u.clave })
      ).status,
    ).toBe(401);
    const ingreso = await e
      .http()
      .post('/api/v1/auth/ingresar')
      .send({ usuario: u.usuario, contrasena: temporal });
    expect(ingreso.status).toBe(200);
    expect(ingreso.body.usuario.debe_cambiar_clave).toBe(true);
  });

  it('cerrar las sesiones de un usuario invalida su token de inmediato', async () => {
    const adm = await conSesion(e, 'administrador');
    const u = await conSesion(e, 'vendedor');
    const r = await e
      .http()
      .post(`/api/v1/usuarios/${u.id}/cerrar-sesiones`)
      .set(adm.auth)
      .send({});
    expect(r.status).toBe(204);
    expect((await e.http().get('/api/v1/auth/yo').set(u.auth)).status).toBe(401);
  });

  it('desbloquear permite ingresar de nuevo tras 5 fallos', async () => {
    const adm = await conSesion(e, 'administrador');
    const u = await crearUsuario(e.db, 'planillero');
    for (let i = 0; i < 5; i++) {
      await e
        .http()
        .post('/api/v1/auth/ingresar')
        .send({ usuario: u.usuario, contrasena: `mala-${i}-zz` });
    }
    const bloqueado = await e
      .http()
      .post('/api/v1/auth/ingresar')
      .send({ usuario: u.usuario, contrasena: CLAVE_PRUEBA });
    expect(bloqueado.body.codigo).toBe('CUENTA_BLOQUEADA');

    const r = await e.http().post(`/api/v1/usuarios/${u.id}/desbloquear`).set(adm.auth).send({});
    expect(r.status).toBe(204);
    expect(await eventos('desbloqueo', { usuarioId: u.id })).toHaveLength(1);
    const ingreso = await e
      .http()
      .post('/api/v1/auth/ingresar')
      .send({ usuario: u.usuario, contrasena: CLAVE_PRUEBA });
    expect(ingreso.status).toBe(200);
  });
});

describe('PIN de playa (RF-059)', () => {
  const fijarPin = (auth: Record<string, string>, contrasena: string, pin: string) =>
    e.http().put('/api/v1/auth/pin').set(auth).send({ contrasena, pin });

  it('rechaza secuencias triviales y exige la contraseña actual', async () => {
    const u = await conSesion(e, 'motorista');
    for (const pin of ['123456', '000000', '987654', '121212', '12345']) {
      const r = await fijarPin(u.auth, u.clave, pin);
      expect(r.status, pin).toBe(400);
    }
    expect((await fijarPin(u.auth, 'otra-clave-x', '482915')).body.codigo).toBe(
      'CONTRASENA_ACTUAL_INCORRECTA',
    );
    expect((await fijarPin(u.auth, u.clave, '482915')).status).toBe(204);
    const { rows } = await e.db.query('SELECT pin_hash FROM alquiler.usuario WHERE id = $1', [
      u.id,
    ]);
    expect(rows[0].pin_hash).toMatch(/^\$argon2id\$/);
  });

  it('desbloquear con el PIN de otro usuario cambia el operador y lo deja en la auditoría', async () => {
    const jefe = await conSesion(e, 'jefe_playa');
    const motorista = await conSesion(e, 'motorista');
    await fijarPin(motorista.auth, motorista.clave, '583920');

    const r = await e
      .http()
      .post('/api/v1/auth/pin/desbloquear')
      .set(jefe.auth)
      .send({ usuario: motorista.usuario, pin: '583920' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ cambio_operador: true, usuario: { id: motorista.id } });
    // Las acciones siguientes quedan a nombre del motorista.
    const yo = await e
      .http()
      .get('/api/v1/auth/yo')
      .set('Authorization', `Bearer ${r.body.token_acceso}`);
    expect(yo.body.id).toBe(motorista.id);
    const cambios = await eventos('cambio_operador', { usuarioId: motorista.id });
    expect(cambios).toHaveLength(1);
    expect(cambios[0].detalle.desde).toBe(jefe.id);
    // La renovación del dispositivo pasa a ser la del motorista.
    const renovar = await e
      .http()
      .post('/api/v1/auth/renovar')
      .set('Cookie', cookieRenovacion(r.headers['set-cookie']));
    expect(renovar.status).toBe(200);
  });

  it('tras 5 PIN errados exige la contraseña completa', async () => {
    const jefe = await conSesion(e, 'jefe_playa');
    const vendedor = await conSesion(e, 'vendedor');
    await fijarPin(vendedor.auth, vendedor.clave, '640271');
    const desbloquear = (pin: string) =>
      e
        .http()
        .post('/api/v1/auth/pin/desbloquear')
        .set(jefe.auth)
        .send({ usuario: vendedor.usuario, pin });
    for (let i = 0; i < 5; i++) {
      const r = await desbloquear('111222');
      expect(r.body.codigo).toBe('PIN_INCORRECTO');
    }
    const r = await desbloquear('640271');
    expect(r.status).toBe(401);
    // Para otro operador se devuelve código genérico (sin enumerar usuarios bloqueados);
    // para el propio usuario sí se indica PIN_BLOQUEADO.
    expect(r.body.codigo).toBe('PIN_INCORRECTO');
    const propio = await e
      .http()
      .post('/api/v1/auth/pin/desbloquear')
      .set(vendedor.auth)
      .send({ usuario: vendedor.usuario, pin: '640271' });
    expect(propio.status).toBe(401);
    expect(propio.body.codigo).toBe('PIN_BLOQUEADO');
    // Un ingreso con contraseña habilita el PIN de nuevo.
    await e
      .http()
      .post('/api/v1/auth/ingresar')
      .send({ usuario: vendedor.usuario, contrasena: vendedor.clave });
    expect((await desbloquear('640271')).status).toBe(200);
  });

  it('un usuario sin PIN o inexistente recibe el mismo mensaje genérico', async () => {
    const jefe = await conSesion(e, 'jefe_playa');
    const sinPin = await crearUsuario(e.db, 'planillero');
    for (const usuario of [sinPin.usuario, 'no.existe.pin']) {
      const r = await e
        .http()
        .post('/api/v1/auth/pin/desbloquear')
        .set(jefe.auth)
        .send({ usuario, pin: '583920' });
      expect(r.status).toBe(401);
      expect(r.body).toEqual({ codigo: 'PIN_INCORRECTO', mensaje: 'Usuario o PIN incorrectos' });
    }
  });
});
