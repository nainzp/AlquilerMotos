// Contrato firmado en la venta, ampliación de tiempo, recargo del datáfono y PDF en curso y cerrado
// (pedido del cliente, 22-dic-2026).
import { expect, test } from '@playwright/test';
import {
  dejarLista,
  dispositivo,
  exigirCredenciales,
  firmar,
  motoDisponible,
  oficina,
} from './apoyo.js';

test.describe('contrato de alquiler', () => {
  test.beforeEach(({ browserName }) => {
    exigirCredenciales('JP', 'ADM');
    test.skip(browserName !== 'chromium', 'Contrato: Chromium');
  });
  test.afterAll(() => dejarLista());

  test('firma, recargo del 8 %, 15 minutos más en el agua y contrato cerrado', async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const page = await dispositivo(browser, 'JP');
    const codigo = await motoDisponible(page);
    const tarjeta = page.locator(`article[data-moto="${codigo}"]`);
    const nombre = (await tarjeta.locator('h2').textContent())!.trim();
    await page.getByRole('button', { name: 'Nuevo alquiler' }).click();
    await page.getByRole('button', { name: new RegExp(`^${nombre}`) }).click();
    await page
      .getByRole('button', { name: /15 min/ })
      .first()
      .click();
    await page.getByRole('button', { name: 'Continuar al contrato' }).click();

    // Sin los datos no se guarda y dice qué falta.
    const guardar = page.getByRole('button', { name: 'Guardar contrato y cobrar' });
    await guardar.click();
    await expect(page.getByRole('alert').getByText('Marque si se usará el dron')).toBeVisible();

    const cliente = page.getByRole('region', { name: 'Datos del cliente' });
    await cliente.getByLabel('Nombre completo').fill('Turista de prueba');
    await cliente.getByLabel('Documento').selectOption('PP');
    await cliente.getByLabel('Número').fill('AB123456');
    await cliente.getByLabel('Celular').fill('+1 555 123 4567');
    await page.getByRole('button', { name: 'Agregar acompañante' }).click();
    const acompanante = page.getByRole('region', { name: 'Acompañante 1' });
    await acompanante.getByLabel('Nombre completo').fill('Acompañante de prueba');
    await acompanante.getByLabel('Edad').fill('12');
    await expect(acompanante.getByLabel('Documento')).toHaveValue('TI');
    await acompanante.getByLabel('Número').fill('55667788');
    await page.getByRole('group', { name: '¿Se usará el dron?' }).getByText('Sí').click();
    await page.getByLabel('Valor del dron').fill('150000');
    await page.getByRole('group', { name: 'Instrucciones recibidas' }).getByText('Sí').click();
    await firmar(page, 'Firma del cliente');

    // Borrar deja firmar de nuevo; cambiar el valor del dron pide otra firma.
    await page.getByRole('button', { name: 'Borrar firma del cliente' }).click();
    await guardar.click();
    await expect(page.getByRole('alert').getByText('Falta la firma del cliente')).toBeVisible();
    await firmar(page, 'Firma del cliente');
    await page.getByLabel('Valor del dron').fill('160000');
    await expect(page.getByRole('img', { name: 'Firma del cliente: sin firmar' })).toBeVisible();
    await firmar(page, 'Firma del cliente');
    await page.screenshot({ path: '.tmp/contrato-firma.png', fullPage: true });
    await guardar.click();

    // El datáfono muestra lo que se debe marcar: 120.000 + 8 %. Se paga en efectivo para no pedir foto.
    const medios = page.getByRole('group', { name: 'Medio de pago' });
    await medios.getByRole('button', { name: 'Datáfono' }).click();
    await expect(page.getByText('Recargo 8 %')).toBeVisible();
    await expect(page.getByText(/129\.600/).first()).toBeVisible();
    await page.screenshot({ path: '.tmp/contrato-recargo.png' });
    await medios.getByRole('button', { name: 'Efectivo' }).click();
    await expect(page.getByText('Recargo 8 %')).toHaveCount(0);
    await page.getByRole('button', { name: 'Confirmar cobro' }).click();
    await tarjeta.getByRole('button', { name: 'Marcar salida' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Marcar salida' }).click();
    await expect(tarjeta.getByText('En el agua')).toBeVisible();

    // Otros 15 minutos: se suman al mismo contrato y queda el saldo.
    const abrirServicio = async () => {
      await page.goto('/playa/servicios');
      // La venta más reciente va primero.
      await page
        .getByRole('link', { name: new RegExp(nombre) })
        .first()
        .click();
    };
    await abrirServicio();
    const contrato = page.getByRole('region', { name: 'Contrato' });
    await expect(contrato.getByText('En curso')).toBeVisible();
    await page.getByRole('button', { name: 'Ampliar tiempo' }).click();
    const hoja = page.getByRole('dialog', { name: 'Ampliar tiempo' });
    await expect(hoja.getByText('30 min', { exact: true })).toBeVisible();
    await hoja.getByRole('button', { name: 'Ampliar 15 min' }).click();
    await expect(hoja).toHaveCount(0);
    await page.screenshot({ path: '.tmp/contrato-detalle.png', fullPage: true });
    await page.getByRole('button', { name: 'Cobrar' }).click();
    await page.getByRole('button', { name: 'Confirmar cobro' }).click();

    // Pagada la ampliación, el servicio en el agua ya no ofrece cobrar.
    await expect(page).toHaveURL(/\/playa$/);
    await abrirServicio();
    await expect(contrato.getByText('En curso')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cobrar' })).toHaveCount(0);
    await page.goto('/playa');

    // Con la llegada, el contrato trae el tiempo total.
    await tarjeta.getByRole('button', { name: 'Marcar llegada' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Marcar llegada' }).click();
    await expect(tarjeta.getByText('Disponible')).toBeVisible();
    await abrirServicio();
    await expect(contrato.getByText('Cerrado', { exact: true })).toBeVisible();
    await expect(contrato.getByText('30 min')).toBeVisible();
    const respuesta = page.waitForResponse((r) => r.url().endsWith('/contrato.pdf'));
    await contrato.getByRole('button', { name: 'Contrato cerrado (PDF)' }).click();
    const pdf = await respuesta;
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()['content-type']).toContain('application/pdf');
  });

  test('el administrador cambia el texto y el recargo desde la oficina', async ({ browser }) => {
    const adm = await oficina(browser, 'ADM', '/admin/contrato');
    await expect(adm.getByText(/Falta completar/)).toBeVisible();
    const declaracion = adm.getByLabel('Declaración del cliente');
    await declaracion.fill(`${await declaracion.inputValue()}\n\nCláusula de prueba.`);
    await adm.getByRole('button', { name: 'Guardar' }).click();
    await expect(adm.getByText(/Contrato guardado/)).toBeVisible();
    await expect(adm.getByRole('button', { name: 'Guardar' })).toBeDisabled();

    await adm.goto('/admin/configuracion');
    await adm
      .getByRole('tab', { name: 'Catálogos' })
      .or(adm.getByRole('button', { name: 'Catálogos' }))
      .first()
      .click();
    await expect(adm.getByLabel('Recargo de Datáfono en porcentaje')).toHaveValue('8');
  });
});
