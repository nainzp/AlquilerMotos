// T146 · Operación sin señal (V-5, CP-12, RF-062): en modo avión, 4 ventas con cobro, 3 salidas, 1 tanqueo
// y 1 novedad con 2 fotos; al reconectar cada cosa queda una sola vez, un reenvío forzado del lote responde
// `duplicada`, y la moto que otro celular sacó primero queda en conflicto y se resuelve en M-10.
// La segunda prueba corta solo el servidor (hay red pero no responde) y recarga la aplicación.
//
// Requisitos: API y web en marcha, jornada abierta con 5 motos disponibles y las variables E2E_JP_*,
// E2E_PLA_* y E2E_ADM_*.
import { expect, test } from '@playwright/test';
import {
  apiComo,
  darSalida,
  dejarLista,
  dispositivo,
  enFila,
  estadoJornada,
  exigirCredenciales,
  json,
  PNG_SOPORTE,
  venderYCobrar,
} from './apoyo.js';

const BLOQUE_15 = /15 min/;

test.describe('playa sin señal', () => {
  test.beforeEach(({ browserName }) => {
    exigirCredenciales('JP', 'PLA', 'ADM');
    test.skip(browserName !== 'chromium', 'Sin conexión: Chromium');
  });

  test('modo avión, reconexión sin duplicados y conflicto de moto', async ({ browser }) => {
    test.setTimeout(120_000);
    await dejarLista();
    const api = await apiComo('JP');
    const antes = await estadoJornada(api);
    const libres = antes.motos.filter((m) => m.estado === 'disponible');
    expect(libres.length, 'Se necesitan 5 motos disponibles').toBeGreaterThanOrEqual(5);
    // CELI queda de última: flujo-c corrige su tanqueo y conviene no sumarle ventas.
    libres.sort((a, b) => Number(a.codigo === 'CEL') - Number(b.codigo === 'CEL'));
    const [m1, m2, m3, m4, m5] = libres.map((m) => m.nombre) as [
      string,
      string,
      string,
      string,
      string,
    ];

    const jefe = await dispositivo(browser, 'JP');
    const planillera = await dispositivo(browser, 'PLA');
    const tarjeta = (nombre: string) =>
      jefe.locator('article[data-moto]', { has: jefe.getByRole('heading', { name: nombre }) });
    await expect(tarjeta(m1)).toBeVisible();
    const lotes: { url: string; cuerpo: string; cabeceras: Record<string, string> }[] = [];
    jefe.on('request', (r) => {
      if (r.method() === 'POST' && r.url().endsWith('/api/v1/sync'))
        lotes.push({ url: r.url(), cuerpo: r.postData()!, cabeceras: r.headers() });
    });

    // Modo avión.
    await jefe.context().setOffline(true);
    const indicador = jefe.getByRole('link', { name: 'Ver la sincronización' });
    await expect(indicador).toContainText('Sin conexión');
    for (const c of ['Uno', 'Dos', 'Tres', 'Cuatro']) await venderYCobrar(jefe, c, BLOQUE_15);
    for (const [c, m] of [
      ['Uno', m1],
      ['Dos', m2],
    ] as const) {
      await darSalida(jefe, c, m);
      await expect(tarjeta(m).getByText('En el agua')).toBeVisible();
      await expect(tarjeta(m).getByRole('img', { name: 'Pendiente de sincronizar' })).toBeVisible();
    }

    const registrar = async (que: RegExp) => {
      await jefe
        .getByRole('navigation', { name: 'Playa' })
        .getByRole('link', { name: 'Registrar' })
        .click();
      await jefe.getByRole('main').getByRole('button', { name: que }).click();
    };
    await registrar(/Tanqueo/);
    await jefe.getByRole('button', { name: new RegExp(`^${m3}`) }).click();
    // Menos de 2 galones: flujo-c corrige el primer tanqueo de 2 o más, que debe ser el de CELI.
    await jefe.getByLabel('Galones').fill('1');
    await jefe.getByRole('button', { name: 'Guardar tanqueo' }).click();
    await expect(jefe.getByText(/Tanqueo de .* guardado/)).toBeVisible();

    await registrar(/Novedad/);
    await jefe.getByRole('button', { name: /^Incidente/ }).click();
    await jefe.getByLabel(/Descripción/).fill('Golpe leve contra el muelle al salir');
    await jefe
      .locator('input[type="file"]')
      .setInputFiles([PNG_SOPORTE, { ...PNG_SOPORTE, name: 'otra.png' }]);
    await expect(jefe.getByText('Fotos (2 de 5)')).toBeVisible();
    await jefe.getByRole('button', { name: 'Reportar novedad' }).click();
    await expect(jefe.getByText(/Novedad guardada/)).toBeVisible();

    // Los dos celulares dan la salida en la misma moto: la planillera, con señal, llega primero.
    await venderYCobrar(planillera, 'De la planillera', BLOQUE_15);
    await darSalida(planillera, 'De la planillera', m4);
    await darSalida(jefe, 'Tres', m4);
    await expect(indicador).toContainText('13');

    // Nada llegó aún al servidor.
    expect((await estadoJornada(api)).servicios).toHaveLength(antes.servicios.length + 1);

    // Vuelve la señal: todo se envía solo y queda un conflicto por resolver.
    await jefe.context().setOffline(false);
    await expect(indicador).toContainText('1 por resolver', { timeout: 20_000 });
    await indicador.click();
    await jefe.getByRole('button', { name: 'Cambiar moto' }).click();
    await jefe
      .getByRole('group', { name: 'Otra moto' })
      .getByRole('button', { name: m5, exact: true })
      .click();
    await expect(jefe.getByText('Todo está sincronizado')).toBeVisible({ timeout: 20_000 });

    // Cada registro quedó una sola vez.
    const despues = await estadoJornada(api);
    const nuevos = despues.servicios.filter((s) => !antes.servicios.some((a) => a.id === s.id));
    expect(
      nuevos.map((s) => `${s.cliente_nombre}: ${s.moto?.nombre ?? 'fila'} ${s.estado}`).sort(),
    ).toEqual(
      [
        `Uno: ${m1} en_agua`,
        `Dos: ${m2} en_agua`,
        `Tres: ${m5} en_agua`,
        'Cuatro: fila pagado',
        `De la planillera: ${m4} en_agua`,
      ].sort(),
    );
    expect(nuevos.every((s) => Number(s.saldo) === 0)).toBe(true);
    for (const s of nuevos.filter((x) => ['Uno', 'Dos', 'Tres'].includes(x.cliente_nombre!)))
      expect(s.salida_origen).toBe('dispositivo');
    const tanqueos = await json<{ datos: unknown[] }>(
      await api.get('/api/v1/tanqueos?estado=pendiente'),
    );
    expect(tanqueos.datos).toHaveLength(1);
    const novedades = await json<{ datos: { fotos?: unknown[]; archivos?: unknown[] }[] }>(
      await api.get('/api/v1/novedades'),
    );
    expect(novedades.datos).toHaveLength(1);
    expect(novedades.datos[0]!.archivos ?? novedades.datos[0]!.fotos).toHaveLength(2);

    // Reenvío forzado del último lote: no repite nada.
    const lote = lotes.at(-1)!;
    const repetido = await json<{ resultados: { resultado: string }[] }>(
      await jefe.context().request.post(lote.url, {
        data: JSON.parse(lote.cuerpo) as object,
        headers: {
          authorization: lote.cabeceras.authorization!,
          'x-dispositivo-id': lote.cabeceras['x-dispositivo-id']!,
          // SEG-01: el servidor exige el secreto del dispositivo que emitió al registrarlo.
          'x-dispositivo-secreto': lote.cabeceras['x-dispositivo-secreto']!,
        },
      }),
    );
    expect(repetido.resultados.length).toBeGreaterThan(0);
    expect(repetido.resultados.every((r) => r.resultado === 'duplicada')).toBe(true);
    expect((await estadoJornada(api)).servicios).toHaveLength(despues.servicios.length);

    await dejarLista();
  });

  test('con red pero sin servidor, la aplicación se recarga y conserva lo pendiente', async ({
    browser,
  }) => {
    await dejarLista();
    const api = await apiComo('JP');
    const antes = await estadoJornada(api);
    const jefe = await dispositivo(browser, 'JP');
    await expect(jefe.getByRole('button', { name: 'Nuevo alquiler' })).toBeVisible();

    await jefe.context().route('**/api/v1/**', (r) => r.abort());
    await venderYCobrar(jefe, 'Sin servidor', BLOQUE_15);
    await jefe.reload();
    const indicador = jefe.getByRole('link', { name: 'Ver la sincronización' });
    await expect(indicador).toContainText('Sin conexión');
    await expect(indicador).toContainText('2');
    await expect(
      enFila(jefe, 'Sin servidor').getByRole('button', { name: 'Dar salida' }),
    ).toBeVisible();

    // El servidor vuelve sin que el navegador avise: la sesión se renueva y la cola se envía sola.
    await jefe.context().unroute('**/api/v1/**');
    await expect(indicador).toContainText('En línea', { timeout: 30_000 });
    const nuevos = (await estadoJornada(api)).servicios.filter(
      (s) => !antes.servicios.some((a) => a.id === s.id),
    );
    expect(nuevos.map((s) => [s.cliente_nombre, s.estado])).toEqual([['Sin servidor', 'pagado']]);
    await dejarLista();
  });
});
