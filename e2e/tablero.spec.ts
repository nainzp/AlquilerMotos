// T157 · Tablero y operación en vivo (V-10, RF-046, RF-047, RNF-02) con dos dispositivos: un cobro en la
// playa cambia «Ventas del día» y la distribución por medio del tablero en ≤ 2 s, y la llegada marcada
// en la oficina cambia la tarjeta de la playa. También la campana con el enlace a la novedad (RF-052).
//
// Requisitos: API y web en marcha, jornada abierta con una moto disponible y E2E_JP_*, E2E_PLA_* y
// E2E_SEC_* (ver apoyo.ts).
import { expect, type Page, test } from '@playwright/test';
import {
  apiComo,
  dispositivo,
  estadoJornada,
  exigirCredenciales,
  json,
  motoDisponible,
  oficina,
} from './apoyo.js';

const enNumero = (texto: string | null) => Number((texto ?? '').replace(/[^\d-]/g, ''));
const kpi = async (page: Page, rotulo: string) =>
  enNumero(
    await page
      .getByText(rotulo, { exact: true })
      .locator('xpath=following-sibling::p[1]')
      .textContent(),
  );
const efectivo = async (page: Page) => {
  const fila = page.locator('tr[data-medio="Efectivo"] td').nth(1);
  return (await fila.count()) ? enNumero(await fila.textContent()) : 0;
};

test.describe('tablero en vivo', () => {
  test.beforeEach(({ browserName }) => {
    exigirCredenciales('JP', 'PLA', 'SEC');
    test.skip(browserName !== 'chromium', 'Tablero: Chromium');
  });

  test('un cobro en playa cambia el tablero en ≤ 2 s y la llegada en oficina, la playa', async ({
    browser,
  }) => {
    const tablero = await oficina(browser, 'SEC');
    await expect(tablero.getByRole('heading', { name: 'Tablero' })).toBeVisible();
    await expect(tablero.getByText('Ventas del día')).toBeVisible();
    const ventas = await kpi(tablero, 'Ventas del día');
    const enEfectivo = await efectivo(tablero);

    const playa = await dispositivo(browser, 'PLA');
    const codigo = await motoDisponible(playa);
    const tarjeta = playa.locator(`article[data-moto="${codigo}"]`);
    const nombre = (await tarjeta.locator('h2').textContent())!.trim();
    await playa.getByRole('button', { name: 'Nuevo alquiler' }).click();
    await playa.getByRole('button', { name: new RegExp(`^${nombre}`) }).click();
    await playa
      .getByRole('button', { name: /15 min/ })
      .first()
      .click();
    await playa.getByRole('button', { name: 'Continuar al cobro' }).click();
    await playa.getByRole('button', { name: 'Confirmar cobro' }).click();
    await expect(playa).toHaveURL(/\/playa$/);
    await expect(async () => {
      expect(await kpi(tablero, 'Ventas del día')).toBe(ventas + 120_000);
      expect(await efectivo(tablero)).toBe(enEfectivo + 120_000);
    }).toPass({ timeout: 2_000, intervals: [100] });

    // RF-047: sale desde la playa y la llegada la marca el jefe en la oficina.
    await tarjeta.getByRole('button', { name: 'Marcar salida' }).click();
    await playa.getByRole('dialog').getByRole('button', { name: 'Marcar salida' }).click();
    await expect(tarjeta.getByText('En el agua')).toBeVisible();
    await expect(
      tablero.getByRole('region', { name: 'Motos en el agua' }).getByText(nombre),
    ).toBeVisible({ timeout: 2_000 });
    const vivo = await oficina(browser, 'JP', '/admin/operacion');
    const enOficina = vivo.locator(`article[data-moto="${codigo}"]`);
    await enOficina.getByRole('button', { name: 'Marcar llegada' }).click();
    await vivo.getByRole('dialog').getByRole('button', { name: 'Marcar llegada' }).click();
    await expect(tarjeta.getByText('Disponible')).toBeVisible({ timeout: 2_000 });
    await expect(enOficina.getByText('Disponible')).toBeVisible();
  });

  test('RF-052: la novedad llega a la campana del jefe, y al abrirla baja el contador', async ({
    browser,
  }) => {
    const jefe = await oficina(browser, 'JP');
    const campana = jefe.getByRole('button', { name: /^Notificaciones/ });
    const sinLeer = async () => enNumero(await campana.getAttribute('aria-label'));
    await campana.click();
    const lista = jefe.getByRole('dialog', { name: 'Notificaciones' });
    await expect(lista.getByText('Cargando…')).toHaveCount(0);
    if ((await sinLeer()) > 0) {
      await jefe.getByRole('button', { name: 'Marcar todas como leídas' }).click();
    }
    await expect.poll(sinLeer).toBe(0);
    await jefe.keyboard.press('Escape');

    const pla = await apiComo('PLA');
    const estado = await estadoJornada(pla);
    await json(
      await pla.post('/api/v1/novedades', {
        data: {
          id: crypto.randomUUID(),
          tipo_novedad_id: estado.tipos_novedad.find((t) => t.nombre === 'Otro')!.id,
          moto_id: estado.motos[0]!.moto_id,
          descripcion: 'Novedad de prueba para la campana',
        },
      }),
    );
    await expect(jefe.getByRole('button', { name: 'Notificaciones: 1 sin leer' })).toBeVisible({
      timeout: 2_000,
    });
    // SRS 7.7: también sale como toast.
    await expect(
      jefe
        .getByRole('status')
        .filter({ hasText: /novedad/i })
        .first(),
    ).toBeVisible();
    await campana.click();
    await jefe.getByRole('dialog', { name: 'Notificaciones' }).locator('li button').first().click();
    await expect(jefe).toHaveURL(/\/admin\/gastos-novedades$/);
    await expect(jefe.getByRole('button', { name: 'Notificaciones', exact: true })).toBeVisible();
  });
});
