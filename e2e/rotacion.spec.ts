// Motoristas del día (RF-007, RN-11): las motos no tienen motorista fijo. La salida no lo pide; un motorista
// toma desde su celular un alquiler que espera, y «Mi día» reparte la bolsa en partes iguales.
import { expect, test } from '@playwright/test';
import {
  darSalida,
  dejarLista,
  dispositivo,
  estadoJornada,
  apiComo,
  exigirCredenciales,
  venderYCobrar,
} from './apoyo.js';

test.describe('motoristas del día', () => {
  test.beforeEach(({ browserName }) => {
    exigirCredenciales('JP', 'MOT');
    test.skip(browserName !== 'chromium', 'Motoristas: Chromium');
  });
  test.afterAll(() => dejarLista());

  test('toma del motorista, lista del día y bolsa', async ({ browser }) => {
    test.setTimeout(120_000);
    const libre = (await estadoJornada(await apiComo('JP'))).motos.find(
      (m) => m.estado === 'disponible',
    )!.nombre;
    const jefe = await dispositivo(browser, 'JP');
    await venderYCobrar(jefe, 'Para el motorista', /15 min/);

    // El motorista ve al que espera, elige la moto y queda a su nombre.
    const mot = await dispositivo(browser, 'MOT');
    await mot.goto('/playa');
    await darSalida(mot, 'Para el motorista', libre);
    const tarjeta = mot.locator('article[data-moto]', {
      has: mot.getByRole('heading', { name: libre }),
    });
    await expect(tarjeta.getByText('En el agua')).toBeVisible();
    await expect
      .poll(async () =>
        (await estadoJornada(await apiComo('MOT'))).servicios.some((s) => s.estado === 'en_agua'),
      )
      .toBe(true);

    // La lista del día, con las salidas de cada uno.
    await jefe.getByRole('button', { name: /^Motoristas \(/ }).click();
    await expect(jefe.getByRole('dialog').getByRole('listitem').first()).toBeVisible();
    await jefe.getByRole('button', { name: 'Agregar o quitar' }).click();
    await expect(jefe.getByRole('dialog').getByRole('switch').first()).toBeVisible();

    // «Mi día» explica la bolsa y todavía no deja firmar.
    await mot.goto('/playa/mi-dia');
    await expect(mot.getByText(/Se reparten en partes iguales entre/)).toBeVisible();
    await expect(mot.getByText(/Podrá firmar cuando la oficina inicie el cierre/)).toBeVisible();
    await expect(mot.getByRole('button', { name: 'Firmar mi día' })).toHaveCount(0);
    await mot.screenshot({ path: '.tmp/rotacion-mi-dia.png', fullPage: true });
  });
});
