// T146 · Operación sin señal (V-5, CP-12, RF-062): en modo avión, 3 ventas con cobro, 2 salidas, 1 tanqueo
// y 1 novedad con 2 fotos; al reconectar cada cosa queda una sola vez, un reenvío forzado del lote responde
// `duplicada`, y la moto que otro celular vendió primero queda en conflicto y se resuelve en M-10.
// La segunda prueba corta solo el servidor (hay red pero no responde) y recarga la aplicación.
//
// Requisitos: API y web en marcha, jornada abierta con 5 motos disponibles y las variables E2E_JP_*,
// E2E_PLA_* y E2E_ADM_*.
import { expect, test } from '@playwright/test';
import {
  apiComo,
  dejarLista,
  dispositivo,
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
    for (const m of [m1, m2, m3]) await venderYCobrar(jefe, m, BLOQUE_15);
    for (const m of [m1, m2]) {
      await tarjeta(m).getByRole('button', { name: 'Marcar salida' }).click();
      await jefe.getByRole('dialog').getByRole('button', { name: 'Marcar salida' }).click();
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

    // La misma moto la venden los dos celulares: la planillera, con señal, llega primero.
    await venderYCobrar(planillera, m4, BLOQUE_15);
    await venderYCobrar(jefe, m4, BLOQUE_15);
    await expect(indicador).toContainText('12');

    // Nada llegó aún al servidor.
    expect((await estadoJornada(api)).servicios).toHaveLength(antes.servicios.length + 1);

    // Vuelve la señal: todo se envía solo y queda un conflicto por resolver.
    await jefe.context().setOffline(false);
    await expect(indicador).toContainText('1 por resolver', { timeout: 20_000 });
    await indicador.click();
    await expect(jefe.getByText('Espera a que se resuelva una operación anterior')).toBeVisible();
    await jefe.getByRole('button', { name: 'Cambiar moto' }).click();
    await jefe
      .getByRole('group', { name: 'Otra moto' })
      .getByRole('button', { name: m5, exact: true })
      .click();
    await expect(jefe.getByText('Todo está sincronizado')).toBeVisible({ timeout: 20_000 });

    // Cada registro quedó una sola vez.
    const despues = await estadoJornada(api);
    const nuevos = despues.servicios.filter((s) => !antes.servicios.some((a) => a.id === s.id));
    expect(nuevos.map((s) => `${s.moto.nombre} ${s.estado}`).sort()).toEqual(
      [`${m1} en_agua`, `${m2} en_agua`, `${m3} pagado`, `${m4} pagado`, `${m5} pagado`].sort(),
    );
    expect(nuevos.every((s) => Number(s.saldo) === 0)).toBe(true);
    for (const s of nuevos.filter((x) => x.estado === 'en_agua'))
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
    const moto = antes.motos.find((m) => m.estado === 'disponible' && m.codigo !== 'CEL')!.nombre;
    const jefe = await dispositivo(browser, 'JP');
    await expect(jefe.getByRole('button', { name: 'Nuevo alquiler' })).toBeVisible();

    await jefe.context().route('**/api/v1/**', (r) => r.abort());
    await venderYCobrar(jefe, moto, BLOQUE_15);
    await jefe.reload();
    const indicador = jefe.getByRole('link', { name: 'Ver la sincronización' });
    await expect(indicador).toContainText('Sin conexión');
    await expect(indicador).toContainText('2');
    const tarjeta = jefe.locator('article[data-moto]', {
      has: jefe.getByRole('heading', { name: moto }),
    });
    await expect(tarjeta.getByRole('button', { name: 'Marcar salida' })).toBeVisible();

    // El servidor vuelve sin que el navegador avise: la sesión se renueva y la cola se envía sola.
    await jefe.context().unroute('**/api/v1/**');
    await expect(indicador).toContainText('En línea', { timeout: 30_000 });
    const nuevos = (await estadoJornada(api)).servicios.filter(
      (s) => !antes.servicios.some((a) => a.id === s.id),
    );
    expect(nuevos.map((s) => [s.moto.nombre, s.estado])).toEqual([[moto, 'pagado']]);
    await dejarLista();
  });
});
