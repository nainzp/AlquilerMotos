// Rotación de los motoristas (RF-017, RF-007, RN-11): las motos no tienen motorista fijo. La salida propone al
// que sigue en turno y se puede cambiar; un motorista toma desde su celular un alquiler que espera; y «Mi día»
// reparte la bolsa en partes iguales.
import { expect, test } from '@playwright/test';
import {
  apiComo,
  dejarLista,
  dispositivo,
  estadoJornada,
  exigirCredenciales,
  venderYCobrar,
} from './apoyo.js';

test.describe('rotación de los motoristas', () => {
  test.beforeEach(({ browserName }) => {
    exigirCredenciales('JP', 'MOT');
    test.skip(browserName !== 'chromium', 'Rotación: Chromium');
  });
  test.afterAll(() => dejarLista());

  test('salida por definir, corrección, toma del motorista y bolsa del día', async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const libres = (await estadoJornada(await apiComo('JP'))).motos
      .filter((m) => m.estado === 'disponible')
      .map((m) => m.nombre);
    const [primera, segunda] = libres as [string, string];
    const jefe = await dispositivo(browser, 'JP');
    const tarjeta = (moto: string, page = jefe) =>
      page.locator('article[data-moto]', { has: page.getByRole('heading', { name: moto }) });

    // M-04 no pide motorista. La salida propone uno; se deja por definir.
    await venderYCobrar(jefe, primera, /15 min/);
    await tarjeta(primera).getByRole('button', { name: 'Marcar salida' }).click();
    const quien = jefe.getByRole('dialog').getByLabel('¿Quién atiende?');
    await expect(quien).not.toHaveValue('');
    await jefe.screenshot({ path: '.tmp/rotacion-salida.png' });
    await quien.selectOption({ label: 'Por definir' });
    await jefe.getByRole('dialog').getByRole('button', { name: 'Marcar salida' }).click();
    await expect(tarjeta(primera).getByText('En el agua')).toBeVisible();
    await expect(tarjeta(primera).getByText('Por definir')).toBeVisible();

    // M-06: el jefe de playa dice quién atendió.
    await tarjeta(primera)
      .getByRole('button', { name: /Quedan/ })
      .click();
    await jefe.getByRole('button', { name: 'Definir' }).click();
    const lista = jefe.getByRole('dialog').getByLabel('Motorista');
    await lista.selectOption({ index: 1 });
    const elegido = (await lista.locator('option:checked').textContent())!.split(' · ')[0]!;
    await jefe.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click();
    await expect(jefe.getByText(`Motorista: ${elegido}`)).toBeVisible();

    // El motorista ve el alquiler que espera, lo marca y queda a su nombre.
    await jefe.goto('/playa');
    await venderYCobrar(jefe, segunda, /15 min/);
    const mot = await dispositivo(browser, 'MOT');
    await mot.goto('/playa');
    await tarjeta(segunda, mot).getByRole('button', { name: 'Marcar salida' }).click();
    await expect(mot.getByText('La salida queda a su nombre.')).toBeVisible();
    await mot.getByRole('dialog').getByRole('button', { name: 'Marcar salida' }).click();
    await expect(tarjeta(segunda, mot).getByText('En el agua')).toBeVisible();
    await expect(tarjeta(segunda).getByText('Por definir')).toHaveCount(0);

    // La lista del día, con el turno y las salidas de cada uno.
    await jefe.getByRole('button', { name: /^Motoristas \(/ }).click();
    await expect(jefe.getByRole('dialog').getByRole('listitem').first()).toBeVisible();
    await jefe.screenshot({ path: '.tmp/rotacion-lista.png' });
    await jefe.getByRole('button', { name: 'Agregar o quitar' }).click();
    await expect(jefe.getByRole('dialog').getByRole('switch').first()).toBeVisible();
    await jefe.screenshot({ path: '.tmp/rotacion-editar.png' });

    // «Mi día» explica la bolsa y todavía no deja firmar.
    await mot.goto('/playa/mi-dia');
    await expect(mot.getByText(/Se reparten en partes iguales entre/)).toBeVisible();
    await expect(mot.getByText(/Podrá firmar cuando la oficina inicie el cierre/)).toBeVisible();
    await expect(mot.getByRole('button', { name: 'Firmar mi día' })).toHaveCount(0);
    await mot.screenshot({ path: '.tmp/rotacion-mi-dia.png', fullPage: true });
  });
});
