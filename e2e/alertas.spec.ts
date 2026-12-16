// T087 · Alertas del cronómetro en el dispositivo (CP-09) con un bloque de 15 min y 3 minutos previos:
// 11:59 normal, 12:00 ámbar (con vibración), 15:00 carmesí con exceso, 16:00 segundo aviso. La
// notificación al jefe de playa la crea el planificador del servidor (T095), que la prueba no puede
// adelantar: se verifica en apps/api/test/integracion/servicios.test.ts («alertas del cronómetro»).
import { expect, test } from '@playwright/test';
import {
  apiComo,
  avanzarMinutos,
  dispositivo,
  exigirCredenciales,
  json,
  motoDisponible,
} from './apoyo.js';

test('CP-09: normal, ámbar, carmesí y repetición', async ({ browser, browserName }) => {
  exigirCredenciales('JP');
  test.skip(browserName !== 'chromium', 'CP-09: Chromium');
  const jefe = await dispositivo(browser, 'JP', { relojSimulado: true });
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
  const nombre = (await tarjeta.locator('h2').textContent())!.trim();
  await jefe.getByRole('button', { name: 'Nuevo alquiler' }).click();
  await jefe.getByRole('button', { name: new RegExp(`^${nombre}`) }).click();
  await jefe
    .getByRole('button', { name: /15 min/ })
    .first()
    .click();
  await jefe.getByRole('button', { name: 'Continuar al cobro' }).click();
  await jefe.getByRole('button', { name: 'Confirmar cobro' }).click();
  await tarjeta.getByRole('button', { name: 'Marcar salida' }).click();
  await jefe.getByRole('dialog').getByRole('button', { name: 'Marcar salida' }).click();
  await expect(tarjeta.getByText('En el agua')).toBeVisible();
  // Hora de salida que registró el servidor: los umbrales se miden desde ella.
  const { servicios } = await json<{
    servicios: { moto: { id: string; nombre: string }; estado: string; salida_en: string | null }[];
  }>(await (await apiComo('JP')).get('/api/v1/jornadas/actual/estado'));
  const enAgua = servicios.find((x) => x.moto.nombre === nombre && x.estado === 'en_agua')!;
  const salida = Date.parse(enAgua.salida_en!);
  await jefe.context().setOffline(true);

  const vibraciones = () =>
    jefe.evaluate(() => (globalThis as unknown as { vibraciones: unknown[] }).vibraciones.length);
  // El cronómetro se refresca cada segundo: 2 s después del umbral ya tuvo que cambiar.
  await avanzarMinutos(jefe, 11);
  await jefe.clock.pauseAt(salida + (11 * 60 + 59) * 1000);
  await expect(tarjeta.getByText('En el agua')).toBeVisible();
  expect(await vibraciones()).toBe(0);
  await jefe.clock.runFor(2_000);
  await expect(tarjeta.getByText('Por vencer')).toBeVisible();
  expect(await vibraciones()).toBe(1);

  // 14:59 sigue en ámbar; a los 15:00, carmesí.
  await avanzarMinutos(jefe, 2);
  await jefe.clock.runFor(58_000);
  await expect(tarjeta.getByText('Por vencer')).toBeVisible();
  expect(await vibraciones()).toBe(1);
  await jefe.clock.runFor(2_000);
  await expect(tarjeta.getByText('Vencido')).toBeVisible();
  expect(await vibraciones()).toBe(2);

  // El aviso se repite un minuto después, no antes.
  await jefe.keyboard.press('Shift');
  await jefe.clock.runFor(58_000);
  expect(await vibraciones()).toBe(2);
  await jefe.clock.runFor(2_000);
  expect(await vibraciones()).toBe(3);

  await jefe.clock.resume();
  await jefe.context().setOffline(false);
  await tarjeta.getByRole('button', { name: 'Marcar llegada' }).click();
  await jefe.getByRole('dialog').getByRole('button', { name: 'Marcar llegada' }).click();
  await expect(tarjeta.getByText('Disponible')).toBeVisible();
});
