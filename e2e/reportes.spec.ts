// T166, T161 y T168 · Con la jornada ya cerrada (corre al final, después de flujo-c): la secretaria baja el
// resumen y un reporte por rango, prepara el enlace de un dueño, y el dueño ve su mes, el día y su PDF.
import { expect, type Page, test } from '@playwright/test';
import { credenciales, exigirCierre, exigirCredenciales, oficina } from './apoyo.js';

/** Pulsa un botón que descarga y devuelve el nombre y los bytes del archivo. */
async function descargar(page: Page, boton: string) {
  const [d] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: boton }).click(),
  ]);
  const flujo = await d.createReadStream();
  const partes: Buffer[] = [];
  for await (const p of flujo) partes.push(p as Buffer);
  return { nombre: d.suggestedFilename(), bytes: Buffer.concat(partes) };
}

test.describe('reportes y consulta del dueño', () => {
  test.beforeEach(({ browserName }) => {
    exigirCierre();
    exigirCredenciales('SEC', 'DUE');
    test.skip(browserName !== 'chromium', 'Reportes: Chromium');
  });

  test('la secretaria baja el resumen y un reporte por rango, y quedan en el historial', async ({
    browser,
  }) => {
    const sec = await oficina(browser, 'SEC', '/admin/reportes');
    await expect(sec.getByText(/Jornada cerrada: liquidación definitiva/)).toBeVisible();
    const excel = await descargar(sec, 'Resumen diario en Excel');
    expect(excel.nombre).toMatch(/^malibu-sky_resumen_\d{4}-\d{2}-\d{2}_v\d+\.xlsx$/);
    expect(excel.bytes.subarray(0, 2).toString()).toBe('PK');
    // Los filtros traen la flota y los motoristas.
    const deMoto = sec.locator('[data-reporte="ventas-moto-dia"]').getByLabel('Moto');
    await expect(deMoto.locator('option', { hasText: 'CELI' })).toHaveCount(1);
    const deMotorista = sec.locator('[data-reporte="motoristas"]').getByLabel('Motorista');
    await expect(deMotorista.locator('option')).toHaveCount(3);
    const pdf = await descargar(sec, 'Pagos por beneficiario en PDF');
    expect(pdf.nombre).toMatch(/^malibu-sky_pagos-beneficiario_.*\.pdf$/);
    expect(pdf.bytes.subarray(0, 5).toString()).toBe('%PDF-');
    const historial = sec.getByRole('region', { name: 'Historial' });
    await expect(historial.getByRole('cell', { name: 'Pagos por beneficiario' })).toBeVisible();
    await expect(historial.getByRole('cell', { name: 'Resumen diario' })).toBeVisible();
  });

  test('comparte el reporte con un enlace que abre el PDF sin sesión', async ({ browser }) => {
    const sec = await oficina(browser, 'SEC', '/admin/liquidaciones');
    await sec.getByRole('tab', { name: 'Por beneficiario' }).click();
    await sec.getByRole('button', { name: 'Compartir con el dueño' }).first().click();
    const url = await sec.getByLabel('Enlace del reporte').inputValue();
    await expect(sec.getByRole('link', { name: /Abrir WhatsApp/ })).toHaveAttribute(
      'href',
      /^https:\/\/wa\.me\//,
    );
    const r = await fetch(url);
    expect(r.status).toBe(200);
    expect(
      Buffer.from(await r.arrayBuffer())
        .subarray(0, 5)
        .toString(),
    ).toBe('%PDF-');
  });

  test('el dueño ve el mes, la liquidación del día y baja su PDF', async ({ browser }) => {
    const c = credenciales('DUE')!;
    const page = await (
      await browser.newContext({ viewport: { width: 390, height: 844 } })
    ).newPage();
    await page.goto('/dueno');
    await page.getByLabel('Usuario').fill(c.usuario);
    await page.getByLabel('Contraseña', { exact: true }).fill(c.clave);
    await page.getByRole('button', { name: 'Ingresar' }).click();
    await expect(page.getByRole('heading', { name: 'Mis motos' })).toBeVisible();
    const dia = page.locator('main li a').first();
    await dia.click();
    await expect(page.getByText(/^Definitiva v\d+$/)).toBeVisible();
    await expect(page.getByText('Ingreso del dueño').first()).toBeVisible();
    const pdf = await descargar(page, 'Descargar PDF');
    expect(pdf.bytes.subarray(0, 5).toString()).toBe('%PDF-');
    // La página cabe en el celular, sin desplazamiento horizontal.
    expect(await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')).toBe(
      true,
    );
  });
});
