// T057 · Cliente de la API: token, renovación ante 401, errores tipados y reloj corregido.
import { describe, expect, it, vi } from 'vitest';
import { ClienteApi, ErrorApi } from '../src/comun/api/cliente.js';
import { CLAVE_DESFASE, Reloj } from '../src/offline/reloj.js';

function memoria() {
  const datos = new Map<string, string>();
  return {
    getItem: (c: string) => datos.get(c) ?? null,
    setItem: (c: string, v: string) => void datos.set(c, v),
    datos,
  };
}

const json = (estado: number, cuerpo: unknown, cabeceras: Record<string, string> = {}) =>
  new Response(estado === 204 ? null : JSON.stringify(cuerpo), {
    status: estado,
    headers: { 'Content-Type': 'application/json', ...cabeceras },
  });

function cliente(respuestas: Response[]) {
  const fetch = vi.fn(async () => respuestas.shift()!);
  const reloj = new Reloj(memoria(), () => 0);
  const c = new ClienteApi({
    fetch: fetch as unknown as typeof globalThis.fetch,
    reloj,
    dispositivoId: () => 'disp-1',
  });
  return { c, fetch, reloj };
}

describe('ClienteApi', () => {
  it('envía el token, el dispositivo y el cuerpo JSON; valida con el esquema', async () => {
    const { c, fetch } = cliente([json(200, { a: 1 })]);
    c.fijarToken('t1');
    const esquema = { parse: vi.fn((v: unknown) => v as { a: number }) };
    expect(await c.post('/x', { b: 2 }, { esquema })).toEqual({ a: 1 });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/v1/x');
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"b":2}');
    expect(init.headers).toMatchObject({
      Authorization: 'Bearer t1',
      'X-Dispositivo-Id': 'disp-1',
      'Content-Type': 'application/json',
    });
    expect(esquema.parse).toHaveBeenCalled();
  });

  it('ante un 401 renueva una sola vez y repite la solicitud', async () => {
    const { c, fetch } = cliente([
      json(401, { codigo: 'NO_AUTENTICADO', mensaje: 'x' }),
      json(200, { token_acceso: 't2' }),
      json(200, { ok: true }),
    ]);
    c.fijarToken('t1');
    expect(await c.get('/y')).toEqual({ ok: true });
    expect(c.tokenAcceso).toBe('t2');
    expect(fetch.mock.calls.map((l) => (l as unknown as [string])[0])).toEqual([
      '/api/v1/y',
      '/api/v1/auth/renovar',
      '/api/v1/y',
    ]);
  });

  it('si la renovación falla, avisa que se perdió la sesión y lanza el error', async () => {
    const { c } = cliente([
      json(401, { codigo: 'NO_AUTENTICADO', mensaje: 'Vencida' }),
      json(401, {}),
      json(401, { codigo: 'NO_AUTENTICADO', mensaje: 'Vencida' }),
    ]);
    c.fijarToken('t1');
    const perdida = vi.fn();
    c.alPerderSesion = perdida;
    await expect(c.get('/y')).rejects.toMatchObject({ estado: 401, codigo: 'NO_AUTENTICADO' });
    expect(perdida).toHaveBeenCalled();
    expect(c.tokenAcceso).toBeNull();
  });

  it('sin señal durante la renovación no cierra la sesión: la trata como falta de conexión', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(json(401, { codigo: 'NO_AUTENTICADO', mensaje: 'Vencida' }))
      .mockRejectedValueOnce(new TypeError('red'));
    const c = new ClienteApi({
      fetch,
      reloj: new Reloj(memoria(), () => 0),
      dispositivoId: () => 'd',
    });
    c.fijarToken('t1');
    c.alPerderSesion = vi.fn();
    await expect(c.get('/y')).rejects.toMatchObject({ estado: 0, codigo: 'SIN_CONEXION' });
    expect(c.alPerderSesion).not.toHaveBeenCalled();
    expect(c.tokenAcceso).toBe('t1');
  });

  it('con la sesión recordada sin señal, el primer 401 la renueva', async () => {
    const { c } = cliente([
      json(401, { codigo: 'NO_AUTENTICADO', mensaje: 'x' }),
      json(200, { token_acceso: 't2' }),
      json(200, { ok: true }),
    ]);
    c.sesionRecordada = true;
    expect(await c.get('/y')).toEqual({ ok: true });
    expect(c.tokenAcceso).toBe('t2');
    expect(c.sesionRecordada).toBe(false);
  });

  it('informa si la petición llegó al servidor', async () => {
    const fetch = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('red'))
      .mockResolvedValueOnce(json(503, {}))
      .mockResolvedValueOnce(json(404, { codigo: 'NO_ENCONTRADO', mensaje: 'x' }));
    const llego: boolean[] = [];
    const c = new ClienteApi({
      fetch,
      reloj: new Reloj(memoria(), () => 0),
      dispositivoId: () => 'd',
      alInformarAlcance: (x) => void llego.push(x),
    });
    for (let i = 0; i < 3; i++) await c.get('/y').catch(() => undefined);
    expect(llego).toEqual([false, false, true]);
  });

  it('dos 401 simultáneos comparten una renovación', async () => {
    const respuestas = [
      json(401, {}),
      json(401, {}),
      json(200, { token_acceso: 't2' }),
      json(200, 1),
      json(200, 2),
    ];
    const { c, fetch } = cliente(respuestas);
    c.fijarToken('t1');
    await Promise.all([c.get('/a'), c.get('/b')]);
    expect(
      fetch.mock.calls.filter((l) => (l as unknown as [string])[0].endsWith('/auth/renovar')),
    ).toHaveLength(1);
  });

  it('convierte las respuestas de error en ErrorApi con detalles; 204 devuelve undefined', async () => {
    const { c } = cliente([
      json(422, {
        codigo: 'SALDO_PENDIENTE',
        mensaje: 'Falta',
        detalles: [{ campo: 'valor', mensaje: 'x' }],
      }),
      new Response('no es json', { status: 500 }),
      json(204, null),
    ]);
    const error = await c.post('/p').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ErrorApi);
    expect(error).toMatchObject({
      estado: 422,
      codigo: 'SALDO_PENDIENTE',
      message: 'Falta',
      detalles: [{ campo: 'valor', mensaje: 'x' }],
    });
    await expect(c.get('/q')).rejects.toMatchObject({ estado: 500, codigo: 'API_NO_ENCONTRADA' });
    expect(await c.patch('/r', {})).toBeUndefined();
  });

  it('explica qué pasó cuando la respuesta no es de la API o no hay red', async () => {
    // Otra aplicación en el puerto de la API: página HTML 404 (el caso de «Ocurrió un error»).
    const html = new Response('<!DOCTYPE html><title>404</title>', {
      status: 404,
      headers: { 'Content-Type': 'text/html' },
    });
    const { c } = cliente([html, new Response('', { status: 503 }), json(400, { error: 'x' })]);
    const otra = await c.post('/auth/ingresar', {}).catch((e: unknown) => e);
    expect(otra).toMatchObject({ estado: 404, codigo: 'API_NO_ENCONTRADA' });
    expect((otra as Error).message).toMatch(/no vino de la API de Malibú Sky \(HTTP 404\)/);
    await expect(c.get('/q')).rejects.toMatchObject({
      estado: 503,
      codigo: 'SERVIDOR_NO_DISPONIBLE',
      message: expect.stringMatching(/no está disponible.*HTTP 503/),
    });
    // JSON sin { codigo, mensaje }: tampoco es una respuesta de la API.
    await expect(c.get('/r')).rejects.toMatchObject({ estado: 400, codigo: 'API_NO_ENCONTRADA' });

    const sinRed = new ClienteApi({
      fetch: vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }) as unknown as typeof globalThis.fetch,
      reloj: new Reloj(memoria(), () => 0),
      dispositivoId: () => null,
    });
    await expect(sinRed.get('/s')).rejects.toMatchObject({
      estado: 0,
      codigo: 'SIN_CONEXION',
      message: expect.stringMatching(/No hay conexión con el servidor/),
    });
  });

  it('el ingreso no intenta renovar ante un 401', async () => {
    const { c, fetch } = cliente([
      json(401, { codigo: 'CREDENCIALES_INVALIDAS', mensaje: 'Usuario o contraseña incorrectos' }),
    ]);
    await expect(c.post('/auth/ingresar', {}, { renovarSi401: false })).rejects.toMatchObject({
      codigo: 'CREDENCIALES_INVALIDAS',
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('registra el desfase del reloj con X-Servidor-En', async () => {
    const ahora = vi.spyOn(Date, 'now').mockReturnValueOnce(1_000).mockReturnValueOnce(1_200);
    const { c, reloj } = cliente([
      json(200, {}, { 'X-Servidor-En': new Date(6_100).toISOString() }),
    ]);
    await c.get('/z');
    ahora.mockRestore();
    expect(reloj.desfaseMs).toBe(5_000);
  });
});

describe('Reloj', () => {
  it('desfase = servidor − (enviado + recibido) / 2, guardado por dispositivo', () => {
    const almacen = memoria();
    const reloj = new Reloj(almacen, () => 10_000);
    reloj.registrarMuestra(1_000, 1_400, new Date(61_200).toISOString());
    expect(reloj.desfaseMs).toBe(60_000);
    expect(almacen.datos.get(CLAVE_DESFASE)).toBe('60000');
    expect(reloj.ahoraCorregido().getTime()).toBe(70_000);
    // Otro arranque recupera el desfase guardado.
    expect(new Reloj(almacen, () => 0).desfaseMs).toBe(60_000);
  });

  it('ignora muestras inválidas y funciona sin almacenamiento', () => {
    const reloj = new Reloj(null, () => 5);
    reloj.registrarMuestra(10, 5, new Date().toISOString());
    reloj.registrarMuestra(1, 2, 'no-es-fecha');
    expect(reloj.desfaseMs).toBe(0);
    reloj.registrarMuestra(0, 0, new Date(100).toISOString());
    expect(reloj.desfaseMs).toBe(100);
  });

  it('pide un reporte: recibe el archivo o el trabajo en segundo plano (202)', async () => {
    const archivo = new Response('abc', {
      status: 200,
      headers: { 'Content-Disposition': 'attachment; filename="malibu-sky_novedades.pdf"' },
    });
    const { c, fetch } = cliente([archivo, json(202, { id: 't' })]);
    const esquema = { parse: (v: unknown) => v as { id: string } };
    const r = await c.generar('/reportes/novedades', { formato: 'pdf' }, esquema);
    expect('archivo' in r && r.archivo.nombre).toBe('malibu-sky_novedades.pdf');
    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"formato":"pdf"}');
    expect(await c.generar('/reportes/novedades', {}, esquema)).toEqual({ trabajo: { id: 't' } });
  });
});
