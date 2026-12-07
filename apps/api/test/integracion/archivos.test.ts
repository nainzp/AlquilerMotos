// T048 · Archivos (SRS 9.1, D-14): solicitud, confirmación con verificación y URL de lectura.
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ArchivoConfirmado,
  SolicitudArchivoRespuesta,
  UrlArchivoRespuesta,
} from '@malibu/contratos';
import { crearUsuario, type Entorno, ingresar, levantarEntorno } from '../apoyo/entorno.js';

let e: Entorno;

beforeAll(async () => {
  e = await levantarEntorno();
}, 180_000);

afterAll(async () => {
  await e?.cerrar();
});

/** JPEG mínimo: los magic bytes FF D8 FF E0 y un relleno. */
const JPEG = new Uint8Array([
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
  ...Array(200).fill(7),
]);
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

async function sesion(rol: Parameters<typeof crearUsuario>[1]) {
  const u = await crearUsuario(e.db, rol);
  const { token } = await ingresar(e, u);
  return { u, auth: { Authorization: `Bearer ${token}` } };
}

async function solicitar(auth: Record<string, string>, cuerpo: Record<string, unknown> = {}) {
  return e
    .http()
    .post('/api/v1/archivos/solicitud')
    .set(auth)
    .send({
      tipo: 'foto_novedad',
      mime: 'image/jpeg',
      tamano_bytes: JPEG.byteLength,
      sha256: sha(JPEG),
      ...cuerpo,
    });
}

describe('archivos', () => {
  it('solicitud → carga → confirmación → URL de lectura (flujo completo)', async () => {
    const { u, auth } = await sesion('jefe_playa');
    const s = await solicitar(auth, { nombre_original: 'golpe.jpg' });
    expect(s.status).toBe(201);
    const solicitud = SolicitudArchivoRespuesta.parse(s.body);
    expect(solicitud.cabeceras).toEqual({ 'Content-Type': 'image/jpeg' });
    expect(solicitud.url_put).toMatch(
      /\/\d{4}\/\d{2}\/sin-jornada\/foto_novedad\/[0-9a-f-]{36}\.jpg\?/,
    );

    // Pendiente mientras no se confirme (D-14): no se puede leer.
    const { rows } = await e.db.query(
      'SELECT confirmado_en, subido_por FROM alquiler.archivo WHERE id = $1',
      [solicitud.archivo_id],
    );
    expect(rows[0]).toEqual({ confirmado_en: null, subido_por: u.id });
    expect(
      (await e.http().get(`/api/v1/archivos/${solicitud.archivo_id}/url`).set(auth)).status,
    ).toBe(404);

    const sinSubir = await e
      .http()
      .post(`/api/v1/archivos/${solicitud.archivo_id}/confirmar`)
      .set(auth);
    expect(sinSubir.body.codigo).toBe('ARCHIVO_NO_SUBIDO');

    e.almacen.subir(solicitud.url_put, JPEG);
    const c = await e.http().post(`/api/v1/archivos/${solicitud.archivo_id}/confirmar`).set(auth);
    expect(c.status).toBe(200);
    expect(ArchivoConfirmado.parse(c.body)).toMatchObject({
      id: solicitud.archivo_id,
      sha256: sha(JPEG),
    });
    // Confirmar otra vez es idempotente.
    const otra = await e
      .http()
      .post(`/api/v1/archivos/${solicitud.archivo_id}/confirmar`)
      .set(auth);
    expect(otra.body.confirmado_en).toBe(c.body.confirmado_en);

    const l = await e.http().get(`/api/v1/archivos/${solicitud.archivo_id}/url`).set(auth);
    expect(l.status).toBe(200);
    expect(UrlArchivoRespuesta.parse(l.body).url_get).toMatch(/accion=get&expira=600/);
  });

  it('rechaza y borra el objeto si el contenido no coincide con lo declarado', async () => {
    const { auth } = await sesion('planillero');
    const png = new Uint8Array([
      0x89,
      0x50,
      0x4e,
      0x47,
      0x0d,
      0x0a,
      0x1a,
      0x0a,
      ...Array(100).fill(1),
    ]);
    const s = await solicitar(auth, { tamano_bytes: png.byteLength + 1, sha256: '0'.repeat(64) });
    e.almacen.subir(s.body.url_put, png);
    const c = await e.http().post(`/api/v1/archivos/${s.body.archivo_id}/confirmar`).set(auth);
    expect(c.status).toBe(422);
    expect(c.body.codigo).toBe('ARCHIVO_INVALIDO');
    expect(c.body.detalles.map((d: { campo: string }) => d.campo)).toEqual([
      'tamano_bytes',
      'sha256',
      'mime',
    ]);
    expect(e.almacen.borrados.some((b) => b.includes(s.body.archivo_id))).toBe(true);
  });

  it('solo quien solicitó el archivo puede confirmarlo', async () => {
    const a = await sesion('jefe_playa');
    const b = await sesion('jefe_playa');
    const s = await solicitar(a.auth);
    const c = await e.http().post(`/api/v1/archivos/${s.body.archivo_id}/confirmar`).set(b.auth);
    expect(c.status).toBe(404);
  });

  it('niega la carga a quien no puede crear el registro dueño y la de los PDF del Sistema', async () => {
    const dueno = await sesion('dueno');
    const r = await solicitar(dueno.auth);
    expect(r.status).toBe(403);
    expect(r.body.codigo).toBe('SIN_PERMISO');
    const { rows } = await e.db.query(
      `SELECT count(*)::int AS n FROM auditoria.evento_seguridad WHERE tipo = 'acceso_denegado' AND usuario_id = $1`,
      [dueno.u.id],
    );
    expect(rows[0].n).toBe(1);

    const adm = await sesion('administrador');
    expect(
      (await solicitar(adm.auth, { tipo: 'pdf_cierre', mime: 'application/pdf' })).body.codigo,
    ).toBe('TIPO_NO_PERMITIDO');
  });

  it('valida la jornada indicada y la usa en la ruta del objeto', async () => {
    const { u, auth } = await sesion('jefe_playa');
    expect(
      (await solicitar(auth, { jornada_id: '0190f2a0-0000-7000-8000-000000000001' })).body.codigo,
    ).toBe('JORNADA_NO_ENCONTRADA');
    const { rows } = await e.db.query<{ id: string }>(
      `INSERT INTO alquiler.jornada (fecha, parametros_snapshot, abierta_por) VALUES ('2031-01-01', '{}', $1) RETURNING id`,
      [u.id],
    );
    const s = await solicitar(auth, { jornada_id: rows[0]!.id });
    expect(s.body.url_put).toContain(`/${rows[0]!.id}/foto_novedad/`);
  });

  it('la URL de lectura exige acceso al registro dueño', async () => {
    const jp = await sesion('jefe_playa');
    const s = await solicitar(jp.auth);
    e.almacen.subir(s.body.url_put, JPEG);
    await e.http().post(`/api/v1/archivos/${s.body.archivo_id}/confirmar`).set(jp.auth);

    // ADM lee todo M12; el motorista tiene alcance propio y no hay resolver: se niega.
    const adm = await sesion('administrador');
    expect(
      (await e.http().get(`/api/v1/archivos/${s.body.archivo_id}/url`).set(adm.auth)).status,
    ).toBe(200);
    const mot = await sesion('motorista');
    const r = await e.http().get(`/api/v1/archivos/${s.body.archivo_id}/url`).set(mot.auth);
    expect(r.status).toBe(403);
    // Un identificador mal formado es 400.
    expect((await e.http().get('/api/v1/archivos/no-es-uuid/url').set(adm.auth)).status).toBe(400);
  });
});
