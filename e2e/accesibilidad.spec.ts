// T171 · Accesibilidad (V-13, CP-22, RNF-09 y RNF-10). axe-core sin violaciones WCAG 2.1 A y AA en las
// pantallas de playa, oficina y dueño. En alto contraste, las cifras y los estados de M-02, M-04, M-05 y
// M-06 tienen contraste ≥ 7:1, y en la playa los objetivos táctiles miden ≥ 48 px.
//
// Requisitos: API y web en marcha, jornada abierta y variables E2E_JP_*, E2E_ADM_* y E2E_DUE_*.
import { randomUUID } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { type Browser, expect, type Page, test } from '@playwright/test';
import {
  apiComo,
  credenciales,
  dejarLista,
  enFila,
  estadoJornada,
  exigirCredenciales,
  json,
  PNG_SOPORTE,
  type RolE2E,
  contratoDePrueba,
} from './apoyo.js';

const CELULAR = { width: 390, height: 844 };
const ETIQUETAS_WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

async function entrar(browser: Browser, rol: RolE2E, ruta: string, movil: boolean): Promise<Page> {
  const c = credenciales(rol)!;
  const contexto = await browser.newContext(
    movil ? { viewport: CELULAR, isMobile: true, hasTouch: true } : {},
  );
  const page = await contexto.newPage();
  await page.goto(ruta);
  await page.getByLabel('Usuario').fill(c.usuario);
  await page.getByLabel('Contraseña', { exact: true }).fill(c.clave);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByLabel('Usuario')).toHaveCount(0);
  return page;
}

/** Abre la ruta y espera a que no queden datos cargando. */
async function abrir(page: Page, ruta: string): Promise<void> {
  await page.goto(ruta);
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await expect(page.locator('[aria-busy="true"], [role="status"]:has(.animate-spin)')).toHaveCount(
    0,
  );
}

/** Violaciones de axe: una línea por regla y elemento, la primera vez que aparece en el recorrido. */
async function violaciones(page: Page, pantalla: string, vistas: Set<string>): Promise<string[]> {
  const r = await new AxeBuilder({ page }).withTags(ETIQUETAS_WCAG).analyze();
  const lineas: string[] = [];
  for (const v of r.violations) {
    for (const n of v.nodes) {
      const clave = `${v.id} ${n.target.join(' ')}`;
      if (vistas.has(clave)) continue;
      vistas.add(clave);
      const detalle = n.failureSummary?.split('\n')[1]?.trim() ?? '';
      lineas.push(`${pantalla}: ${clave} · ${detalle.slice(0, 160)}`);
    }
  }
  return lineas;
}

/**
 * Contraste de cifras (`.cifra`, `font-mono`) y estados (`[data-tono]`) contra el fondo efectivo. Corre
 * en la página: el fondo es el primer antepasado con color de fondo opaco.
 */
const MEDIR_CONTRASTE = `(() => {
  const rgb = (c) => (c.match(/[\\d.]+/g) || []).map(Number);
  const lum = ([r, g, b]) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const fondo = (el) => {
    for (let n = el; n; n = n.parentElement) {
      const c = rgb(getComputedStyle(n).backgroundColor);
      if (c.length >= 3 && (c[3] === undefined || c[3] >= 0.99)) return c;
    }
    return [255, 255, 255];
  };
  const fallos = [];
  for (const el of document.querySelectorAll('.cifra, .font-mono, [data-tono]')) {
    const caja = el.getBoundingClientRect();
    if (!caja.width || !caja.height || !el.textContent.trim()) continue;
    if (getComputedStyle(el).visibility === 'hidden') continue;
    const texto = rgb(getComputedStyle(el).color);
    const a = lum(texto), b = lum(fondo(el));
    const razon = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    if (razon < 7) fallos.push(el.textContent.trim().slice(0, 30) + ' ' + razon.toFixed(2) + ':1 [' + String(el.className).slice(0, 80) + ']');
  }
  return fallos;
})()`;

/** Controles de la playa menores de 48 × 48 px (WCAG 2.5.5 y RNF-09). */
const MEDIR_TOQUE = `(() => {
  const fallos = [];
  for (const el of document.querySelectorAll('main button, main a[href], main select, main input:not([type=hidden]), nav a[href], nav button, header button, header a[href]')) {
    // Una casilla dentro de su etiqueta se toca en toda la etiqueta.
    const destino = el.matches('input[type=checkbox], input[type=radio]') ? el.closest('label') || el : el;
    const caja = destino.getBoundingClientRect();
    if (!caja.width || !caja.height || el.closest('[inert], .sr-only')) continue;
    // Enlaces dentro de un párrafo: la regla de objetivos táctiles los exceptúa.
    if (el.tagName === 'A' && el.closest('p')) continue;
    const etiqueta = el.getAttribute('aria-label') || el.textContent.trim() || el.getAttribute('name') || el.tagName;
    if (caja.height < 47.5 || caja.width < 47.5)
      fallos.push(etiqueta.slice(0, 30) + ' ' + Math.round(caja.width) + '×' + Math.round(caja.height));
  }
  return fallos;
})()`;

test.describe('accesibilidad', () => {
  test.beforeEach(({ browserName }) => {
    exigirCredenciales('JP', 'ADM', 'DUE');
    test.skip(browserName !== 'chromium', 'Accesibilidad: Chromium');
  });
  test.afterAll(() => dejarLista());

  test('playa: axe sin violaciones AA, 7:1 en alto contraste y objetivos de 48 px', async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const jefe = await apiComo('JP');
    const estado = await estadoJornada(jefe);
    const moto = estado.motos.find((m) => m.estado === 'disponible');
    expect(moto, 'Se necesita una moto disponible').toBeDefined();
    const planes = await json<{ id: number; minutos: number }[]>(await jefe.get('/api/v1/planes'));
    const servicio = await json<{ id: string }>(
      await jefe.post('/api/v1/servicios', {
        data: {
          id: randomUUID(),
          es_reserva: true,
          plan_tarifa_id: planes[0]!.id,
          contrato: contratoDePrueba(estado.contrato_plantilla.id),
        },
      }),
    );

    const page = await entrar(browser, 'JP', '/playa', true);
    const principales: [string, string][] = [
      ['M-02', '/playa'],
      ['M-04', '/playa/nuevo'],
      ['M-05', `/playa/servicios/${servicio.id}/cobro`],
      ['M-06', `/playa/servicios/${servicio.id}`],
    ];
    const otras: [string, string][] = [
      ['M-03', '/playa/servicios'],
      ['Registrar', '/playa/registrar'],
      ['M-07', '/playa/registrar/tanqueo'],
      ['M-08', '/playa/registrar/gasto'],
      ['M-09', '/playa/registrar/novedad'],
      ['M-10', '/playa/sincronizacion'],
      ['M-12', '/playa/mas'],
      ['Por aprobar', '/playa/por-aprobar'],
      ['Abrir jornada', '/playa/abrir'],
    ];
    const axe: string[] = [];
    const vistas = new Set<string>();
    const toque: string[] = [];
    for (const [pantalla, ruta] of [...principales, ...otras]) {
      await abrir(page, ruta);
      axe.push(...(await violaciones(page, pantalla, vistas)));
      toque.push(
        ...((await page.evaluate(MEDIR_TOQUE)) as string[]).map((f) => `${pantalla}: ${f}`),
      );
    }

    // El contrato es el segundo paso de M-04: con un acompañante, el dron y las firmas a la vista.
    await abrir(page, '/playa/nuevo');
    await page
      .getByRole('button', { name: /15 min/ })
      .first()
      .click();
    const continuar = page.getByRole('button', { name: 'Continuar al contrato' });
    if (await continuar.isEnabled()) {
      await continuar.click();
      await page.getByRole('button', { name: 'Agregar acompañante' }).click();
      await page.getByRole('group', { name: '¿Se usará el dron?' }).getByText('Sí').click();
      axe.push(...(await violaciones(page, 'Contrato', vistas)));
      toque.push(...((await page.evaluate(MEDIR_TOQUE)) as string[]).map((f) => `Contrato: ${f}`));
    } else {
      axe.push('Contrato: no se pudo abrir');
    }

    // Motoristas de hoy: la rotación y la lista que se edita.
    await abrir(page, '/playa');
    await page.getByRole('button', { name: /^Motoristas \(/ }).click();
    axe.push(...(await violaciones(page, 'Motoristas de hoy', vistas)));
    await page.getByRole('button', { name: 'Agregar o quitar' }).click();
    await expect(page.getByRole('dialog').getByRole('switch').first()).toBeVisible();
    axe.push(...(await violaciones(page, 'Editar motoristas', vistas)));

    // La ventana de la salida y la hoja de los horómetros.
    await abrir(page, '/playa');
    await enFila(page, 'Cliente de prueba')
      .first()
      .getByRole('button', { name: /salida/ })
      .click();
    await expect(page.getByRole('dialog').getByText('¿En cuál moto sale?')).toBeVisible();
    axe.push(...(await violaciones(page, 'Marcar salida', vistas)));
    await abrir(page, '/playa');
    await page.getByRole('button', { name: /^Horómetros/ }).click();
    await expect(page.getByLabel(/^Horómetro de /).first()).toBeVisible();
    axe.push(...(await violaciones(page, 'Horómetros', vistas)));
    await page.screenshot({ path: '.tmp/horometros.png' });

    // Abrir jornada, paso 3: motoristas del día y planillera (sin enviar).
    await abrir(page, '/playa/abrir');
    await page.getByRole('button', { name: 'Siguiente' }).click();
    // Paso 2: sin el horómetro de cada moto, con su foto, no se avanza.
    await expect(page.getByRole('button', { name: 'Siguiente' })).toBeDisabled();
    axe.push(...(await violaciones(page, 'Abrir jornada 2', vistas)));
    toque.push(...((await page.evaluate(MEDIR_TOQUE)) as string[]).map((f) => `Abrir 2: ${f}`));
    const lecturas = page.getByLabel(/^Horómetro de /);
    for (let i = 0; i < (await lecturas.count()); i++) {
      await lecturas.nth(i).fill('900,5');
      // Al subirse, el campo de la foto se cambia por la miniatura.
      const fotos = page.locator('main input[type="file"]');
      const antes = await fotos.count();
      await fotos.first().setInputFiles(PNG_SOPORTE);
      await expect(fotos).toHaveCount(antes - 1);
    }
    await page.screenshot({ path: '.tmp/abrir-jornada-2.png', fullPage: true });
    await page.getByRole('button', { name: 'Siguiente' }).click();
    await page.getByRole('switch').first().click();
    axe.push(...(await violaciones(page, 'Abrir jornada 3', vistas)));
    toque.push(...((await page.evaluate(MEDIR_TOQUE)) as string[]).map((f) => `Abrir 3: ${f}`));
    await page.screenshot({ path: '.tmp/abrir-jornada-3.png', fullPage: true });

    // Alto contraste (M-12), recordado en el dispositivo.
    await page.evaluate(`localStorage.setItem('malibu.alto_contraste', '1')`);
    const contraste: string[] = [];
    for (const [pantalla, ruta] of principales) {
      await abrir(page, ruta);
      await expect(page.locator('html.alto-contraste')).toHaveCount(1);
      axe.push(...(await violaciones(page, `${pantalla} alto contraste`, vistas)));
      contraste.push(
        ...((await page.evaluate(MEDIR_CONTRASTE)) as string[]).map((f) => `${pantalla}: ${f}`),
      );
    }

    expect.soft(axe, 'Violaciones de axe').toEqual([]);
    expect.soft(contraste, 'Cifras y estados por debajo de 7:1').toEqual([]);
    expect.soft(toque, 'Objetivos táctiles menores de 48 px').toEqual([]);
  });

  test('oficina y dueño: axe sin violaciones AA', async ({ browser }) => {
    test.setTimeout(180_000);
    const rutas = [
      '/admin',
      '/admin/operacion',
      '/admin/servicios',
      '/admin/gasolina',
      '/admin/gastos-novedades',
      '/admin/gastos-novedades?pestana=novedades',
      '/admin/dron',
      '/admin/caja',
      '/admin/cierre',
      '/admin/liquidaciones',
      '/admin/reportes',
      '/admin/jornadas',
      '/admin/flota',
      '/admin/duenos',
      '/admin/personal',
      '/admin/configuracion',
      '/admin/empresa',
      '/admin/contrato',
      '/admin/usuarios',
      '/admin/auditoria',
    ];
    const axe: string[] = [];
    const vistas = new Set<string>();
    const ingreso = await (await browser.newContext()).newPage();
    await abrir(ingreso, '/ingresar');
    axe.push(...(await violaciones(ingreso, 'M-01 ingreso', vistas)));

    const adm = await entrar(browser, 'ADM', '/admin', false);
    for (const ruta of rutas) {
      await abrir(adm, ruta);
      axe.push(...(await violaciones(adm, ruta, vistas)));
    }
    const dueno = await entrar(browser, 'DUE', '/dueno', true);
    await abrir(dueno, '/dueno');
    axe.push(...(await violaciones(dueno, 'D-01', vistas)));
    expect(axe, 'Violaciones de axe').toEqual([]);
  });
});
