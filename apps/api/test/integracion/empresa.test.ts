// O-20 · Datos de la empresa y logo (personalización): lectura pública, edición solo del administrador
// con control de versión y auditoría, validación del logo por su contenido y su uso en los PDF.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EmpresaRespuesta } from '@malibu/contratos';
import { EmpresaService } from '../../src/modulos/empresa/empresa.service.js';
import { cargarSemillas, conSesion, type Entorno, levantarEntorno } from '../apoyo/entorno.js';
import { binario } from '../apoyo/cierre.js';

let e: Entorno;
type Sesion = Awaited<ReturnType<typeof conSesion>>;
let adm: Sesion;
let sec: Sesion;

/** PNG de 1 × 1 px válido. */
const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
/** Cabecera JPEG: sirve para declarar un tipo y enviar otro. */
const JPEG = Buffer.from([
  0xff,
  0xd8,
  0xff,
  0xe0,
  0x00,
  0x10,
  0x4a,
  0x46,
  0x49,
  0x46,
  0x00,
  0x01,
  ...Array(64).fill(3),
]).toString('base64');

const DATOS = {
  nombre_comercial: 'Sky Náutica',
  eslogan: 'Motos acuáticas en la bahía',
  razon_social: 'Sky Náutica S.A.S.',
  nit: '900.123.456-7',
  direccion: 'Calle 1 # 2-3, Santa Marta',
  telefono: '+57 300 000 0000',
  correo: 'contacto@ejemplo.com',
  contacto_datos: 'datos@ejemplo.com',
};

const leer = async () => EmpresaRespuesta.parse((await e.http().get('/api/v1/empresa')).body);

beforeAll(async () => {
  e = await levantarEntorno();
  await cargarSemillas(e);
  adm = await conSesion(e, 'administrador');
  sec = await conSesion(e, 'secretaria');
}, 180_000);

afterAll(async () => {
  await e?.cerrar();
});

describe('datos de la empresa', () => {
  it('se leen sin sesión, con la fila inicial de la migración', async () => {
    const r = await e.http().get('/api/v1/empresa');
    expect(r.status).toBe(200);
    expect(r.headers['cache-control']).toBe('no-cache');
    expect(EmpresaRespuesta.parse(r.body)).toMatchObject({
      nombre_comercial: 'Malibú Sky',
      tiene_logo: false,
      logo_version: 0,
    });
  });

  it('el administrador los guarda, sube la versión y queda en la auditoría', async () => {
    const antes = await leer();
    const r = await e
      .http()
      .put('/api/v1/empresa')
      .set(adm.auth)
      .send({ ...DATOS, version: antes.version });
    expect(r.status).toBe(200);
    expect(EmpresaRespuesta.parse(r.body)).toMatchObject({ ...DATOS, version: antes.version + 1 });

    const { rows } = await e.db.query<{ despues: Record<string, unknown>; usuario_id: string }>(
      `SELECT despues, usuario_id FROM auditoria.registro
        WHERE tabla = 'empresa' AND accion = 'U' ORDER BY id DESC LIMIT 1`,
    );
    expect(rows[0]).toMatchObject({ usuario_id: adm.id });
    expect(rows[0]!.despues).toMatchObject({ nombre_comercial: 'Sky Náutica' });
  });

  it('con una versión vieja responde 409 y no pisa lo guardado', async () => {
    const actual = await leer();
    const r = await e
      .http()
      .put('/api/v1/empresa')
      .set(adm.auth)
      .send({ ...DATOS, nombre_comercial: 'Otro nombre', version: actual.version - 1 });
    expect(r.status).toBe(409);
    expect(r.body.codigo).toBe('VERSION_DESACTUALIZADA');
    expect((await leer()).nombre_comercial).toBe('Sky Náutica');
  });

  it('la secretaria (M01 L) no los puede cambiar', async () => {
    const actual = await leer();
    const r = await e
      .http()
      .put('/api/v1/empresa')
      .set(sec.auth)
      .send({ ...DATOS, version: actual.version });
    expect(r.status).toBe(403);
  });

  it('valida los campos: nombre obligatorio, correo y sin saltos de línea', async () => {
    const actual = await leer();
    const r = await e
      .http()
      .put('/api/v1/empresa')
      .set(adm.auth)
      .send({
        ...DATOS,
        nombre_comercial: '  ',
        correo: 'no-es-correo',
        eslogan: 'dos\nlíneas',
        version: actual.version,
      });
    expect(r.status).toBe(400);
    const campos = (r.body.detalles as { campo: string }[]).map((d) => d.campo);
    expect(campos).toEqual(expect.arrayContaining(['nombre_comercial', 'correo', 'eslogan']));
  });
});

describe('logo', () => {
  it('sube un PNG, lo sirve sin sesión con caché por versión y lo usa en los PDF', async () => {
    const antes = await leer();
    const r = await e
      .http()
      .put('/api/v1/empresa/logo')
      .set(adm.auth)
      .send({ mime: 'image/png', datos: PNG, version: antes.version });
    expect(r.status).toBe(200);
    const despues = EmpresaRespuesta.parse(r.body);
    expect(despues).toMatchObject({ tiene_logo: true, logo_version: antes.logo_version + 1 });

    const img = await e
      .http()
      .get(`/api/v1/empresa/logo?v=${despues.logo_version}`)
      .buffer(true)
      .parse(binario);
    expect(img.status).toBe(200);
    expect(img.headers['content-type']).toBe('image/png');
    expect(img.headers['cache-control']).toContain('immutable');
    expect(Buffer.from(img.body as Uint8Array).toString('base64')).toBe(PNG);

    const revalidar = await e
      .http()
      .get('/api/v1/empresa/logo')
      .set('If-None-Match', img.headers.etag as string);
    expect(revalidar.status).toBe(304);

    const marca = await e.app.get(EmpresaService).marca();
    expect(marca).toEqual({
      nombre: 'Sky Náutica',
      eslogan: 'Motos acuáticas en la bahía',
      logo: `data:image/png;base64,${PNG}`,
    });
  });

  it('rechaza un archivo cuyo contenido no es el tipo declarado', async () => {
    const actual = await leer();
    const r = await e
      .http()
      .put('/api/v1/empresa/logo')
      .set(adm.auth)
      .send({ mime: 'image/png', datos: JPEG, version: actual.version });
    expect(r.status).toBe(422);
    expect(r.body.codigo).toBe('LOGO_NO_VALIDO');
    expect((await leer()).logo_version).toBe(actual.logo_version);
  });

  it('rechaza tipos fuera de PNG, JPEG y WebP (SVG)', async () => {
    const actual = await leer();
    const r = await e
      .http()
      .put('/api/v1/empresa/logo')
      .set(adm.auth)
      .send({
        mime: 'image/svg+xml',
        datos: Buffer.from('<svg/>').toString('base64'),
        version: actual.version,
      });
    expect(r.status).toBe(400);
  });

  it('el administrador lo quita y el logo deja de servirse', async () => {
    const actual = await leer();
    const r = await e.http().delete(`/api/v1/empresa/logo?version=${actual.version}`).set(adm.auth);
    expect(r.status).toBe(200);
    expect(EmpresaRespuesta.parse(r.body)).toMatchObject({
      tiene_logo: false,
      logo_version: actual.logo_version + 1,
    });
    expect((await e.http().get('/api/v1/empresa/logo')).status).toBe(404);
    expect((await e.app.get(EmpresaService).marca()).logo).toBeNull();
  });
});
