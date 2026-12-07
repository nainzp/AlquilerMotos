// T046, T047 · Autenticación y sesión de punta a punta contra PostgreSQL 16 efímero, con la API
// conectada como app_runtime (RF-057, RF-058, CP-21).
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
