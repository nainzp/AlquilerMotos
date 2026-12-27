// Fila de espera (27-dic-2026): la reserva queda sin moto y sin pagar; al registrar una llegada el sistema
// propone al primero de la fila para la moto que quedó libre, avisa que el tiempo va a correr y, si debe,
// cobra antes. También el retiro de la fila, las horas y el uso en Servicios, y el horómetro del cierre.
import { expect, test } from '@playwright/test';
import {
  apiComo,
  darSalida,
  dejarLista,
  dispositivo,
  enFila,
  estadoJornada,
  exigirCredenciales,
  llenarContrato,
  nuevoAlquiler,
  oficina,
  PNG_SOPORTE,
  venderYCobrar,
} from './apoyo.js';

test.describe('fila de espera', () => {
  test.beforeEach(async ({ browserName }) => {
    exigirCredenciales('JP', 'SEC', 'ADM');
    test.skip(browserName !== 'chromium', 'Fila: Chromium');
    await dejarLista();
  });
  test.afterAll(() => dejarLista());

  test('la llegada propone el turno, cobra si falta y pone a correr el tiempo', async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const moto = (await estadoJornada(await apiComo('JP'))).motos.find(
      (m) => m.estado === 'disponible',
    )!.nombre;
    const jefe = await dispositivo(browser, 'JP');
    const tarjeta = jefe.locator('article[data-moto]', {
      has: jefe.getByRole('heading', { name: moto }),
    });

    await venderYCobrar(jefe, 'Primera clienta', /15 min/);
    await darSalida(jefe, 'Primera clienta', moto);
    await expect(tarjeta.getByText('En el agua')).toBeVisible();

    // Dos reservas sin pagar.
    for (const c of ['Reserva uno', 'Reserva dos']) {
      await nuevoAlquiler(jefe, /15 min/);
      await llenarContrato(jefe, c, 'Dejar en la fila');
      await expect(enFila(jefe, c)).toBeVisible();
    }
    await expect(enFila(jefe, 'Reserva uno')).toHaveAttribute('data-turno', '1');
    await expect(enFila(jefe, 'Reserva uno').getByText(/debe/)).toBeVisible();
    await jefe.screenshot({ path: '.tmp/fila-playa.png', fullPage: true });

    // Llega la moto: sigue el turno 1, en esa moto.
    await tarjeta.getByRole('button', { name: 'Marcar llegada' }).click();
    await jefe.getByRole('dialog').getByRole('button', { name: 'Marcar llegada' }).click();
    const ventana = jefe.getByRole('dialog', { name: 'Sigue el turno de la fila' });
    await expect(ventana.getByText(/Reserva uno/).first()).toBeVisible();
    await expect(ventana.getByRole('button', { name: moto, exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await jefe.screenshot({ path: '.tmp/fila-turno.png' });
    await ventana.getByRole('button', { name: 'Cobrar y dar salida' }).click();
    await jefe.getByRole('button', { name: 'Confirmar cobro' }).click();

    // Ya pagada, avisa que el tiempo empieza y sale en la moto que quedó libre.
    const salida = jefe.getByRole('dialog');
    await expect(salida.getByText(/el tiempo empieza a correr/)).toBeVisible();
    await salida.getByRole('button', { name: 'Marcar salida' }).click();
    await expect(tarjeta.getByText('En el agua')).toBeVisible();
    await expect(enFila(jefe, 'Reserva uno')).toHaveCount(0);

    // La segunda se retira con motivo, sin autorización porque no ha pagado.
    await enFila(jefe, 'Reserva dos').getByText('Reserva dos').click();
    await jefe.getByRole('button', { name: 'Retirar de la fila' }).click();
    const retiro = jefe.getByRole('dialog');
    await retiro.getByRole('textbox').fill('El cliente no quiso esperar más');
    await retiro.getByRole('button', { name: /Retirar/ }).click();
    await expect(retiro).toHaveCount(0);
    await jefe.goto('/playa');
    await expect(jefe.getByRole('button', { name: 'Nuevo alquiler' })).toBeVisible();
    await expect(enFila(jefe, 'Reserva dos')).toHaveCount(0);

    // Servicios: horas y tiempo de uso de la moto.
    await jefe.goto('/playa/servicios');
    await expect(jefe.getByText(/Uso de las motos|Tiempo de uso/i).first()).toBeVisible();
    await jefe.screenshot({ path: '.tmp/fila-servicios.png', fullPage: true });
    const sec = await oficina(browser, 'SEC', '/admin/servicios');
    await expect(sec.getByRole('columnheader', { name: 'Dron' }).first()).toBeVisible();
    await sec.screenshot({ path: '.tmp/fila-servicios-oficina.png', fullPage: true });
  });

  test('el horómetro del cierre se anota con su foto y da el recorrido', async ({ browser }) => {
    const { motos } = await estadoJornada(await apiComo('JP'));
    const moto = motos.find((m) => m.horometro?.inicial && !m.horometro.final)!;
    const jefe = await dispositivo(browser, 'JP');
    await jefe.getByRole('button', { name: /^Horómetros/ }).click();
    const seccion = jefe.getByRole('dialog').getByRole('region', { name: moto.nombre });
    const guardar = seccion.getByRole('button', { name: 'Guardar horómetro final' });
    await seccion
      .getByLabel(`Horómetro de ${moto.nombre}`, { exact: true })
      .fill(String(Number(moto.horometro!.inicial) + 1.5).replace('.', ','));
    await expect(guardar).toBeDisabled();
    await seccion.locator('input[type="file"]').setInputFiles(PNG_SOPORTE);
    await expect(guardar).toBeEnabled();
    await guardar.click();
    // 1,5 horas por 60 = 90 minutos.
    await expect(seccion.getByText('1 h 30 min')).toBeVisible();
    await jefe.screenshot({ path: '.tmp/fila-horometro.png' });
  });
});
