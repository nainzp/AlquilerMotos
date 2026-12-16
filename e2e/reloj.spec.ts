// T146 · Reloj del celular adelantado 5 minutos (V-6, CP-13, RNF-23). Con un desfase ya medido, la salida
// marcada sin señal llega con la hora corregida. Sin desfase previo, el servidor no acepta una hora futura.
// En los dos casos la marca queda en `revision`, porque el desfase supera los 2 minutos o no se conoce.
import { type Browser, expect, type Page, test } from '@playwright/test';
import {
  apiComo,
  dejarLista,
  dispositivo,
  estadoJornada,
  exigirCredenciales,
  venderYCobrar,
} from './apoyo.js';

const ADELANTO_MS = 5 * 60_000;

/** Celular del jefe con el reloj adelantado. */
async function adelantado(browser: Browser): Promise<Page> {
  return dispositivo(browser, 'JP', { relojSimulado: new Date(Date.now() + ADELANTO_MS) });
}

async function venderYSalir(jefe: Page, moto: string): Promise<number> {
  await venderYCobrar(jefe, moto, /15 min/);
  const tarjeta = jefe.locator('article[data-moto]', {
    has: jefe.getByRole('heading', { name: moto }),
  });
  await tarjeta.getByRole('button', { name: 'Marcar salida' }).click();
  await jefe.getByRole('dialog').getByRole('button', { name: 'Marcar salida' }).click();
  const hora = Date.now();
  await expect(tarjeta.getByText('En el agua')).toBeVisible();
  return hora;
}

test.describe('reloj adelantado 5 minutos', () => {
  test.beforeEach(async ({ browserName }) => {
    exigirCredenciales('JP', 'ADM');
    test.skip(browserName !== 'chromium', 'Reloj: Chromium');
    await dejarLista();
  });
  test.afterEach(() => dejarLista());

  const motoLibre = async () =>
    (await estadoJornada(await apiComo('JP'))).motos.find(
      (m) => m.estado === 'disponible' && m.codigo !== 'CEL',
    )!.nombre;
  const enAgua = async () =>
    (await estadoJornada(await apiComo('JP'))).servicios.find((s) => s.estado === 'en_agua');

  test('con desfase medido, la hora se corrige', async ({ browser }) => {
    const moto = await motoLibre();
    const jefe = await adelantado(browser);
    await expect(jefe.getByRole('button', { name: 'Nuevo alquiler' })).toBeVisible();
    await jefe.context().setOffline(true);
    const hora = await venderYSalir(jefe, moto);
    // Se deja pasar un momento: la hora que vale es la del toque, no la del envío.
    await jefe.waitForTimeout(6_000);
    await jefe.context().setOffline(false);
    await expect
      .poll(async () => (await enAgua())?.salida_origen, { timeout: 20_000 })
      .toBe('revision');
    const salida = Date.parse((await enAgua())!.salida_en!);
    expect(Math.abs(salida - hora)).toBeLessThan(3_000);
  });

  test('sin desfase previo, queda en revisión y nunca en el futuro', async ({ browser }) => {
    const moto = await motoLibre();
    const jefe = await adelantado(browser);
    await expect(jefe.getByRole('button', { name: 'Nuevo alquiler' })).toBeVisible();
    await jefe.context().route('**/api/v1/**', (r) => r.abort());
    await jefe.evaluate(() =>
      (
        globalThis as unknown as { localStorage: { removeItem: (c: string) => void } }
      ).localStorage.removeItem('malibu.reloj.desfase_ms'),
    );
    await jefe.reload();
    await venderYSalir(jefe, moto);
    await jefe.context().unroute('**/api/v1/**');
    await expect
      .poll(async () => (await enAgua())?.salida_origen, { timeout: 30_000 })
      .toBe('revision');
    expect(Date.parse((await enAgua())!.salida_en!)).toBeLessThanOrEqual(Date.now() + 1_000);
  });
});
