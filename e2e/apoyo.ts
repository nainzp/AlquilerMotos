// Ayudas de los e2e. Las credenciales NO están en el repositorio: se leen de variables de entorno
// (E2E_JP_USUARIO, E2E_JP_CLAVE, E2E_PLA_USUARIO, E2E_PLA_CLAVE, E2E_SEC_*, E2E_ADM_*), con usuarios
// de la semilla de desarrollo. Sin ellas, las pruebas que las necesitan se saltan.
import {
  type APIRequestContext,
  type Browser,
  expect,
  type Page,
  request,
  test,
} from '@playwright/test';

export type RolE2E = 'JP' | 'PLA' | 'SEC' | 'ADM';

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5173';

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

/**
 * Las pruebas del cierre cierran o reabren la jornada de hoy: solo corren con `E2E_CIERRE=1`, en una
 * base de pruebas.
 */
export function exigirCierre(): void {
  test.skip(process.env.E2E_CIERRE !== '1', 'Pruebas del cierre: defina E2E_CIERRE=1');
}

/** Abre la oficina con la sesión del rol en un contexto nuevo. */
export async function oficina(browser: Browser, rol: RolE2E, ruta = '/admin'): Promise<Page> {
  const c = credenciales(rol)!;
  const page = await (await browser.newContext()).newPage();
  await page.goto(ruta);
  await page.getByLabel('Usuario').fill(c.usuario);
  await page.getByLabel('Contraseña').fill(c.clave);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByRole('navigation', { name: 'Principal' })).toBeVisible();
  if (!page.url().endsWith(ruta)) await page.goto(ruta);
  return page;
}

/** Cliente de la API con la sesión del rol (para preparar datos y firmar desde «otro dispositivo»). */
export async function apiComo(rol: RolE2E): Promise<APIRequestContext> {
  const c = credenciales(rol)!;
  const anonimo = await request.newContext({ baseURL: BASE });
  const r = await anonimo.post('/api/v1/auth/ingresar', {
    data: { usuario: c.usuario, contrasena: c.clave },
  });
  expect(r.ok(), await r.text()).toBe(true);
  const { token_acceso } = (await r.json()) as { token_acceso: string };
  await anonimo.dispose();
  return request.newContext({
    baseURL: BASE,
    extraHTTPHeaders: { Authorization: `Bearer ${token_acceso}` },
  });
}

/** Lee el JSON de una respuesta exigiendo un estado 2xx. */
export async function json<T = Record<string, unknown>>(
  r: Awaited<ReturnType<APIRequestContext['get']>>,
): Promise<T> {
  expect(r.ok(), `${r.status()} ${await r.text()}`).toBe(true);
  return (await r.json()) as T;
}

/** Imagen PNG mínima para los soportes que exige el datáfono. */
export const PNG_SOPORTE = {
  name: 'soporte-datafono.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  ),
};

interface Verificacion {
  jornada: { id: string; version: number; estado: string };
  hash_resumen: string;
  bloqueantes: { codigo: string }[];
}

export async function verificacion(api: APIRequestContext, jornadaId: string) {
  return json<Verificacion>(await api.get(`/api/v1/jornadas/${jornadaId}/cierre/verificacion`));
}

/** Firma la etapa con la contraseña del rol y la huella vigente del resumen. */
export async function firmarEtapa(
  api: APIRequestContext,
  rol: RolE2E,
  jornadaId: string,
  etapa: 'revision_jefe' | 'conciliacion',
): Promise<void> {
  const v = await verificacion(api, jornadaId);
  await json(
    await api.post(`/api/v1/jornadas/${jornadaId}/cierre/firmas`, {
      data: {
        etapa,
        credencial: { contrasena: credenciales(rol)!.clave },
        hash_resumen: v.hash_resumen,
      },
    }),
  );
}
