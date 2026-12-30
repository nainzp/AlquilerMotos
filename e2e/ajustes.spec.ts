// Ajustes del 30-dic-2026 en la aplicación real: cursor en el nombre, pago combinado, cambio de moto en el agua,
// exceso sin cobro y formularios que no se cierran al tocar afuera.
import { expect, type Page, test } from '@playwright/test';
import {
  apiComo,
  darSalida,
  dejarLista,
  dispositivo,
  estadoJornada,
  exigirCredenciales,
  json,
  llenarContrato,
  nuevoAlquiler,
  oficina,
} from './apoyo.js';

const tarjeta = (page: Page, moto: string) =>
  page.locator('article[data-moto]', { has: page.getByRole('heading', { name: moto }) });

test.describe('ajustes de la operación', () => {
  test.beforeEach(async ({ browserName }) => {
    exigirCredenciales('JP', 'ADM');
    test.skip(browserName !== 'chromium', 'Ajustes: Chromium');
    await dejarLista();
  });
  test.afterAll(() => dejarLista());

  test('paga combinado, cambia de moto en el agua y no se cobra el exceso', async ({ browser }) => {
    test.setTimeout(120_000);
    const api = await apiComo('JP');
    const [una, otra] = (await estadoJornada(api)).motos
      .filter((m) => m.estado === 'disponible')
      .map((m) => m.nombre) as [string, string];
    const jefe = await dispositivo(browser, 'JP');

    // El cursor queda en el nombre del cliente y del acompañante.
    await nuevoAlquiler(jefe, /15 min/);
    await jefe.getByRole('button', { name: 'Continuar al contrato' }).click();
    await expect(
      jefe.getByRole('region', { name: 'Datos del cliente' }).getByLabel('Nombre completo'),
    ).toBeFocused();
    await jefe.getByRole('button', { name: 'Agregar acompañante' }).click();
    await expect(
      jefe.getByRole('region', { name: 'Acompañante 1' }).getByLabel('Nombre completo'),
    ).toBeFocused();
    await jefe.getByRole('button', { name: 'Quitar acompañante 1' }).click();
    await jefe.getByRole('button', { name: 'Volver a la venta' }).click();
    await llenarContrato(jefe, 'Cliente combinado');

    // $60.000 en efectivo y $60.000 por Nequi.
    const confirmar = jefe.getByRole('button', { name: 'Confirmar cobro' });
    const medios = jefe.getByRole('group', { name: 'Medio de pago' });
    await jefe.getByRole('checkbox', { name: /Combinar formas de pago/ }).check();
    await medios.getByRole('button', { name: /Nequi/ }).click();
    await jefe.getByLabel('Valor en Efectivo').fill('60000');
    await expect(jefe.getByLabel('Valor en Nequi')).toHaveValue('60000');
    await jefe.getByLabel('Referencia').fill(`NQ${Date.now()}`);
    await expect(confirmar).toBeEnabled();
    await jefe.getByLabel('Valor en Nequi').fill('50000');
    await expect(jefe.getByText('Faltan $10.000 para completar el saldo')).toBeVisible();
    await expect(confirmar).toBeDisabled();
    await jefe.getByLabel('Valor en Nequi').fill('60000');
    await jefe.screenshot({ path: '.tmp/ajustes-cobro.png', fullPage: true });
    await confirmar.click();
    await expect(jefe).toHaveURL(/\/playa$/);

    await darSalida(jefe, 'Cliente combinado', una);
    await tarjeta(jefe, una)
      .getByText(/Quedan/)
      .click();
    await jefe.getByRole('button', { name: 'Cambiar la moto' }).click();
    const hoja = jefe.getByRole('dialog', { name: 'Cambiar la moto' });
    await hoja.getByRole('button', { name: otra, exact: true }).click();
    await expect(hoja.getByRole('button', { name: `Cambiar a ${otra}` })).toBeDisabled();
    await hoja.getByLabel('Razón del cambio').selectOption({ label: 'FALLA MECÁNICA' });
    const mantenimiento = hoja.getByRole('checkbox', { name: /en mantenimiento/ });
    await expect(mantenimiento).toBeChecked();
    await mantenimiento.uncheck();
    await hoja.getByLabel('Anotación (opcional)').fill('Se apagó a los cinco minutos');
    await jefe.screenshot({ path: '.tmp/ajustes-cambio-moto.png' });
    // Cerrar con algo escrito pregunta antes.
    await hoja.getByRole('button', { name: 'Cerrar' }).click();
    await jefe.getByRole('button', { name: 'Seguir editando' }).click();
    await hoja.getByRole('button', { name: `Cambiar a ${otra}` }).click();
    await expect(hoja).toHaveCount(0);
    await expect(jefe.getByRole('heading', { name: otra })).toBeVisible();
    await expect(jefe.getByText(/Se apagó a los cinco minutos/)).toBeVisible();

    // Vuelve con minutos de más: se atrasa la salida para no esperar.
    const s = (await estadoJornada(api)).servicios.find(
      (x) => x.cliente_nombre === 'Cliente combinado',
    )!;
    await json(
      await api.patch(`/api/v1/servicios/${s.id}/horas`, {
        data: {
          version: s.version,
          salida_en: new Date(Date.parse(s.salida_en!) - 20 * 60_000).toISOString(),
          motivo: 'La prueba atrasa la salida veinte minutos',
        },
      }),
    );
    await jefe.goto('/playa');
    await tarjeta(jefe, otra).getByRole('button', { name: 'Marcar llegada' }).click();
    await jefe.getByRole('dialog').getByRole('button', { name: 'Marcar llegada' }).click();
    await jefe.getByRole('button', { name: 'No cobrar el exceso' }).click();
    const exceso = jefe.getByRole('dialog', { name: 'No cobrar el exceso' });
    const guardar = exceso.getByRole('button', { name: 'No cobrar el exceso' });
    await expect(guardar).toBeDisabled();
    await exceso.getByLabel('Por qué no se cobra').fill('Se demoró por la falla de la moto');
    await jefe.screenshot({ path: '.tmp/ajustes-exceso.png' });
    await guardar.click();
    await expect(jefe).toHaveURL(/\/playa(\?|$)/);

    // Queda a la vista en el detalle, y ya no se puede cambiar la moto.
    await jefe.goto(`/playa/servicios/${s.id}`);
    await expect(jefe.getByText(/Se demoró por la falla de la moto/)).toBeVisible();
    await expect(jefe.getByRole('button', { name: 'Volver a cobrar el exceso' })).toBeVisible();
    await expect(jefe.getByRole('button', { name: 'Cambiar la moto' })).toHaveCount(0);
    await jefe.screenshot({ path: '.tmp/ajustes-detalle.png', fullPage: true });
  });

  test('editar una moto no se cierra al arrastrar o tocar afuera', async ({ browser }) => {
    const adm = await oficina(browser, 'ADM', '/admin/flota');
    await adm.getByRole('button', { name: 'Editar' }).first().click();
    const panel = adm.getByRole('dialog', { name: 'Editar moto' });
    const nombre = panel.getByLabel('Nombre', { exact: true });
    const antes = await nombre.inputValue();
    // Seleccionar el texto arrastrando hasta soltar fuera del panel.
    const c = (await nombre.boundingBox())!;
    await adm.mouse.move(c.x + c.width - 5, c.y + c.height / 2);
    await adm.mouse.down();
    await adm.mouse.move(80, c.y + c.height / 2, { steps: 8 });
    await adm.mouse.up();
    await adm.mouse.click(80, 400);
    await expect(panel).toBeVisible();
    await nombre.fill(`${antes} X`);
    await adm.keyboard.press('Escape');
    await adm.screenshot({ path: '.tmp/ajustes-flota.png' });
    await adm.getByRole('button', { name: 'Seguir editando' }).click();
    await expect(nombre).toHaveValue(`${antes} X`);
    await panel.getByRole('button', { name: 'Cancelar' }).click();
    await adm.getByRole('button', { name: 'Descartar cambios' }).click();
    await expect(panel).toHaveCount(0);

    // La razón del cambio de moto se administra en Catálogos.
    await adm.goto('/admin/configuracion');
    await adm.getByRole('tab', { name: 'Catálogos' }).click();
    await expect(adm.getByText('FALLA MECÁNICA')).toBeVisible();
    await adm.screenshot({ path: '.tmp/ajustes-catalogos.png', fullPage: true });
  });
});
