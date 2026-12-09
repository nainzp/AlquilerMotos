// T087 · Alertas del cronómetro en el dispositivo (CP-09) con un bloque de 15 min y 3 minutos previos:
// 11:59 normal, 12:00 ámbar (con vibración), 15:00 carmesí con exceso, 16:00 segundo aviso. La
// notificación al jefe de playa la crea el planificador del servidor (T095), que la prueba no puede
// adelantar: se verifica en apps/api/test/integracion/servicios.test.ts («alertas del cronómetro»).
import { expect, test } from '@playwright/test';
import { avanzarMinutos, dispositivo, exigirCredenciales, motoDisponible } from './apoyo.js';

test('CP-09: normal, ámbar, carmesí y repetición', async ({ browser, browserName }) => {
  exigirCredenciales('JP');
  test.skip(browserName !== 'chromium', 'CP-09: Chromium');
  const jefe = await dispositivo(browser, 'JP');
  await jefe.addInitScript(() => {
    // Sin DOM en los tipos de e2e: se accede por globalThis.
    const g = globalThis as unknown as { vibraciones: unknown[]; navigator: object };
    g.vibraciones = [];
    Object.defineProperty(g.navigator, 'vibrate', {
      value: (patron: unknown) => {
        g.vibraciones.push(patron);
        return true;
      },
    });
  });
  const codigo = await motoDisponible(jefe);
  const tarjeta = jefe.locator(`article[data-moto="${codigo}"]`);

  // Venta de 15 min pagada en efectivo y salida.
  await jefe.getByRole('button', { name: 'Nuevo alquiler' }).click();
  const nombre = (await tarjeta.locator('h2').textContent())!.trim();
  await jefe.getByRole('button', { name: new RegExp(`^${nombre}`) }).click();
  await jefe
    .getByRole('button', { name: /15 min/ })
    .first()
    .click();
  await jefe.getByRole('button', { name: 'Continuar al cobro' }).click();
  await jefe.getByRole('button', { name: 'Confirmar cobro' }).click();
  await jefe.clock.install();
  await tarjeta.getByRole('button', { name: 'Marcar salida' }).click();
  await jefe.getByRole('dialog').getByRole('button', { name: 'Marcar salida' }).click();
  await expect(tarjeta.getByText('En el agua')).toBeVisible();
  await jefe.context().setOffline(true);

  const vibraciones = () =>
    jefe.evaluate(() => (globalThis as unknown as { vibraciones: unknown[] }).vibraciones.length);
  await avanzarMinutos(jefe, 11);
  await jefe.clock.runFor(59_000);
  await expect(tarjeta.getByText('Por vencer')).toHaveCount(0);
  await jefe.clock.runFor(1_000);
  await expect(tarjeta.getByText('Por vencer')).toBeVisible();
  expect(await vibraciones()).toBe(1);

  await avanzarMinutos(jefe, 3);
  await expect(tarjeta.getByText('Vencido')).toBeVisible();
  expect(await vibraciones()).toBe(2);
  await avanzarMinutos(jefe, 1);
  expect(await vibraciones()).toBe(3);

  await jefe.context().setOffline(false);
  await tarjeta.getByRole('button', { name: 'Marcar llegada' }).click();
  await jefe.getByRole('dialog').getByRole('button', { name: 'Marcar llegada' }).click();
});
