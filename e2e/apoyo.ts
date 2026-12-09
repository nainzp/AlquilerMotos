// Ayudas de los e2e. Las credenciales NO están en el repositorio: se leen de variables de entorno
// (E2E_JP_USUARIO, E2E_JP_CLAVE, E2E_PLA_USUARIO, E2E_PLA_CLAVE), con usuarios de la semilla de
// desarrollo. Sin ellas, las pruebas que las necesitan se saltan.
import { type Browser, expect, type Page, test } from '@playwright/test';

export type RolE2E = 'JP' | 'PLA';

export function credenciales(rol: RolE2E): { usuario: string; clave: string } | null {
  const usuario = process.env[`E2E_${rol}_USUARIO`];
  const clave = process.env[`E2E_${rol}_CLAVE`];
  return usuario && clave ? { usuario, clave } : null;
}

export function exigirCredenciales(...roles: RolE2E[]): void {
  const faltan = roles.filter((r) => !credenciales(r));
  test.skip(faltan.length > 0, `Faltan las credenciales E2E de ${faltan.join(', ')}`);
}

/** Abre un contexto nuevo (otro «dispositivo») con la sesión del rol, en la playa. */
export async function dispositivo(browser: Browser, rol: RolE2E): Promise<Page> {
  const c = credenciales(rol)!;
  const contexto = await browser.newContext();
  const page = await contexto.newPage();
  await page.goto('/playa');
  await page.getByLabel('Usuario').fill(c.usuario);
  await page.getByLabel('Contraseña').fill(c.clave);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByRole('navigation', { name: 'Playa' })).toBeVisible();
  return page;
}

/** Código de una moto disponible de la jornada abierta (la prueba exige jornada abierta). */
export async function motoDisponible(page: Page): Promise<string> {
  await page.goto('/playa');
  const tarjeta = page.locator('article[data-moto]', { hasText: 'Disponible' }).first();
  await expect(tarjeta, 'Se necesita una jornada abierta con una moto disponible').toBeVisible();
  return (await tarjeta.getAttribute('data-moto'))!;
}

/** Avanza el reloj simulado minuto a minuto con una tecla entre medio para no bloquear por inactividad. */
export async function avanzarMinutos(page: Page, minutos: number): Promise<void> {
  for (let i = 0; i < minutos; i++) {
    await page.clock.runFor(60_000);
    await page.keyboard.press('Shift');
  }
}

/** Cuenta los toques (clics) que da la prueba en una página. */
export function contadorDeToques(page: Page) {
  let toques = 0;
  return {
    async tocar(objetivo: { click: () => Promise<void> }) {
      toques++;
      await objetivo.click();
    },
    get total() {
      return toques;
    },
    reiniciar() {
      toques = 0;
    },
    page,
  };
}
