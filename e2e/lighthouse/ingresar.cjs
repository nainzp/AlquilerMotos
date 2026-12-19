// T173 · Antes de medir M-02, Lighthouse CI corre este guion en el mismo Chrome: ingresa como jefe de
// playa. Lighthouse borra el almacenamiento del sitio antes de cada medición, pero no las cookies, así que
// la página se abre en frío (sin caché ni service worker) y recupera la sesión con la cookie de renovación.
// Credenciales: LHCI_USUARIO y LHCI_CLAVE (las pone `pnpm lighthouse:local`).
module.exports = async (browser, contexto) => {
  const { LHCI_USUARIO: usuario, LHCI_CLAVE: clave } = process.env;
  if (!usuario || !clave) throw new Error('Faltan LHCI_USUARIO y LHCI_CLAVE');
  const page = await browser.newPage();
  await page.goto(contexto.url, { waitUntil: 'networkidle0' });
  const campo = await page.$('input[autocomplete="username"], #usuario, input[name="usuario"]');
  if (campo) {
    await campo.type(usuario);
    await page.type('input[type="password"]', clave);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/auth/ingresar')),
      page.click('button[type="submit"]'),
    ]);
    await page.waitForSelector('nav[aria-label="Principal"], main', { timeout: 15000 });
  }
  await page.close();
};
