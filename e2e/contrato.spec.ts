// Contrato firmado en la venta, ampliación de tiempo, recargo del datáfono y PDF en curso y cerrado
// (pedido del cliente, 22-dic-2026).
import { expect, test } from '@playwright/test';
import {
  dejarLista,
  dispositivo,
  enFila,
  exigirCredenciales,
  firmar,
  nombreDisponible,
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
    const { codigo, nombre } = await nombreDisponible(page);
    const tarjeta = page.locator(`article[data-moto="${codigo}"]`);
    await page.getByRole('button', { name: 'Nuevo alquiler' }).click();
    await page
      .getByRole('button', { name: /15 min/ })
      .first()
      .click();
    await page.getByRole('button', { name: 'Continuar al contrato' }).click();

    // Sin los datos no se guarda y dice qué falta.
    const guardar = page.getByRole('button', { name: 'Guardar y cobrar' });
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

    // El alquiler y el dron se cobran juntos; el datáfono muestra lo que se debe marcar: 280.000 + 8 %. Se paga en efectivo para no pedir foto.
    const medios = page.getByRole('group', { name: 'Medio de pago' });
    await medios.getByRole('button', { name: 'Datáfono' }).click();
    await expect(page.getByText('Recargo 8 %')).toBeVisible();
    await expect(page.getByText(/302\.400/).first()).toBeVisible();
    await page.screenshot({ path: '.tmp/contrato-recargo.png' });
    await medios.getByRole('button', { name: 'Efectivo' }).click();
    await expect(page.getByText('Recargo 8 %')).toHaveCount(0);
    await page.getByRole('button', { name: 'Confirmar cobro' }).click();

    // La fila dice que lleva dron y un menor; la salida pide la moto y el motorista que lo acompaña.
    const turno = enFila(page, 'Turista de prueba');
    await expect(turno.getByText(/Dron/)).toBeVisible();
    await turno.getByRole('button', { name: 'Dar salida' }).click();
    const ventana = page.getByRole('dialog');
    await ventana.getByRole('button', { name: nombre, exact: true }).click();
    const menor = ventana.getByLabel('Motorista que acompaña al menor');
    await menor.selectOption({ index: 1 });
    const acompana = (await menor.locator('option:checked').textContent())!.trim();
    await page.screenshot({ path: '.tmp/salida-moto.png' });
    await ventana.getByRole('button', { name: 'Marcar salida' }).click();
    await expect(tarjeta.getByText('En el agua')).toBeVisible();
    await expect(tarjeta.getByText('Salió')).toBeVisible();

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
    await expect(page.getByText(acompana).first()).toBeVisible();

    // Antes de la llegada se puede sumar un acompañante.
    await page.getByRole('button', { name: 'Cambiar acompañantes' }).click();
    const cambio = page.getByRole('dialog', { name: /acompañantes/i });
    await cambio.getByRole('button', { name: 'Agregar acompañante' }).click();
    const segundo = cambio.getByRole('region', { name: 'Acompañante 2' });
    await segundo.getByLabel('Nombre completo').fill('Segundo acompañante');
    await segundo.getByLabel('Edad').fill('30');
    await segundo.getByLabel('Número').fill('99887766');
    await firmar(page, 'Firma del acompañante 2');
    await page.screenshot({ path: '.tmp/acompanantes.png' });
    await cambio.getByRole('button', { name: /^Guardar/ }).click();
    await expect(cambio).toHaveCount(0);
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
    await expect(page.getByRole('button', { name: 'Cambiar acompañantes' })).toHaveCount(0);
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
