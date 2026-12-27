// RF-059: el bloqueo por inactividad de la playa no se quita al recargar, al abrir la oficina ni al cerrar
// y volver a abrir la aplicación; solo con un PIN válido, que puede ser el de otro operador.
//
// Requisitos: API y web en marcha y variables E2E_JP_* y E2E_MOT_* (la prueba les fija un PIN).
import { expect, type Page, test } from '@playwright/test';
import { apiComo, dispositivo, exigirCredenciales, json, type RolE2E } from './apoyo.js';

const PIN = { JP: '604817', MOT: '583920' } as const;
const CINCO_MIN = 5 * 60_000;

async function fijarPin(
  rol: RolE2E & keyof typeof PIN,
): Promise<{ usuario: string; nombre: string }> {
  const api = await apiComo(rol);
  const r = await api.put('/api/v1/auth/pin', {
    data: { contrasena: process.env[`E2E_${rol}_CLAVE`], pin: PIN[rol] },
  });
  expect(r.status()).toBe(204);
  return json<{ usuario: string; nombre: string }>(await api.get('/api/v1/auth/yo'));
}

const bloqueo = (page: Page) => page.getByRole('dialog', { name: 'Dispositivo bloqueado' });
const pestanas = (page: Page) => page.getByRole('navigation', { name: 'Playa' });

async function teclearPin(page: Page, pin: string): Promise<void> {
  for (const d of pin) await bloqueo(page).getByRole('button', { name: d, exact: true }).click();
}

test.describe('bloqueo de la playa con PIN', () => {
  test.beforeEach(({ browserName }) => {
    exigirCredenciales('JP', 'MOT');
    test.skip(browserName !== 'chromium', 'Bloqueo: Chromium');
  });

  test('recargar o abrir la oficina no quita el bloqueo; el PIN sí', async ({ browser }) => {
    await fijarPin('JP');
    const jefe = await dispositivo(browser, 'JP', { relojSimulado: true });
    await jefe.reload();
    await expect(pestanas(jefe)).toBeVisible();
    await expect(bloqueo(jefe)).toHaveCount(0);

    await jefe.clock.fastForward(CINCO_MIN + 15_000);
    await expect(bloqueo(jefe)).toBeVisible();

    await jefe.reload();
    await expect(bloqueo(jefe)).toBeVisible();
    // Nada de la pantalla de abajo se carga mientras siga bloqueado.
    await expect(jefe.getByText('Nuevo alquiler')).toHaveCount(0);
    await jefe.goto('/admin');
    await expect(bloqueo(jefe)).toBeVisible();
    await expect(jefe.getByText('Tablero')).toHaveCount(0);

    await jefe.goto('/playa');
    await teclearPin(jefe, '111222');
    await expect(bloqueo(jefe).getByRole('alert')).toHaveText('Usuario o PIN incorrectos');
    await jefe.reload();
    await expect(bloqueo(jefe)).toBeVisible();

    await teclearPin(jefe, PIN.JP);
    await expect(bloqueo(jefe)).toHaveCount(0);
    await expect(pestanas(jefe)).toBeVisible();
    await jefe.reload();
    await expect(pestanas(jefe)).toBeVisible();
    await expect(bloqueo(jefe)).toHaveCount(0);
  });

  test('cerrada más de 5 minutos, se abre bloqueada y la toma otro operador', async ({
    browser,
  }) => {
    await fijarPin('JP');
    const motorista = await fijarPin('MOT');
    const jefe = await dispositivo(browser, 'JP', { relojSimulado: true });
    const contexto = jefe.context();
    await jefe.close();

    const despues = await contexto.newPage();
    await despues.clock.install({ time: new Date(Date.now() + CINCO_MIN + 60_000) });
    await despues.goto('/admin');
    await expect(bloqueo(despues)).toBeVisible();
    await bloqueo(despues).getByRole('button', { name: 'Cambiar de usuario' }).click();
    await bloqueo(despues).getByLabel('Usuario').fill(motorista.usuario);
    await teclearPin(despues, PIN.MOT);

    // El motorista no entra a la oficina: queda en la playa, a su nombre y sin pedir el PIN otra vez.
    await expect(despues).toHaveURL(/\/playa$/);
    await expect(pestanas(despues)).toBeVisible();
    await expect(bloqueo(despues)).toHaveCount(0);
    await despues.reload();
    // Se deja terminar la carga: salir a mitad de la renovación de la sesión la cierra.
    await expect(pestanas(despues)).toBeVisible();
    await despues.goto('/playa/mas');
    await expect(despues.getByText(motorista.nombre).first()).toBeVisible();
    await expect(bloqueo(despues)).toHaveCount(0);
  });
});
