// RF-074 y RF-029 en la aplicación real: desde el cierre se abre el caso, se registra la devolución y se vuelve al
// cierre; una novedad que no puede aprobar quien la reportó se avisa al jefe de playa o la aprueba él con su
// contraseña en ese equipo. El jefe la ve en «Por aprobar» y va a la oficina con un botón.
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import {
  apiComo,
  contratoDePrueba,
  credenciales,
  dejarLista,
  dispositivo,
  estadoJornada,
  exigirCredenciales,
  json,
  oficina,
  type ServicioE2E,
} from './apoyo.js';

test.describe('devolución y aprobaciones', () => {
  test.beforeEach(async ({ browserName }) => {
    exigirCredenciales('JP', 'ADM');
    test.skip(browserName !== 'chromium', 'Devolución: Chromium');
    await dejarLista();
  });
  test.afterAll(() => dejarLista());

  test('el cierre lleva a cada caso y vuelve, sin escribir direcciones', async ({ browser }) => {
    test.setTimeout(120_000);
    const api = await apiComo('JP');
    const admApi = await apiComo('ADM');
    const estado = await estadoJornada(api);
    const moto = estado.motos.find((m) => m.estado === 'disponible')!;
    const planes = await json<{ id: number; minutos: number }[]>(await api.get('/api/v1/planes'));

    // Pagó 25 minutos y al final eran 15: $80.000 de más.
    const id = randomUUID();
    await json(
      await api.post('/api/v1/servicios', {
        data: {
          id,
          plan_tarifa_id: planes.find((p) => p.minutos === 15)!.id,
          minutos_adicionales: 10,
          contrato: contratoDePrueba(estado.contrato_plantilla.id),
        },
      }),
    );
    await json(
      await api.post('/api/v1/pagos', {
        data: {
          id: randomUUID(),
          servicio_id: id,
          concepto: 'plan',
          medio_pago_id: estado.medios_pago.find((m) => m.es_efectivo)!.id,
          valor: '200000',
        },
      }),
    );
    let s = await json<ServicioE2E>(await api.get(`/api/v1/servicios/${id}`));
    s = await json<ServicioE2E>(
      await admApi.patch(`/api/v1/servicios/${id}`, {
        data: { version: s.version, minutos_adicionales: 0 },
      }),
    );
    s = await json<ServicioE2E>(
      await api.post(`/api/v1/servicios/${id}/salida`, {
        data: { version: s.version, moto_id: moto.moto_id },
      }),
    );
    await json(await api.post(`/api/v1/servicios/${id}/llegada`, { data: { version: s.version } }));
    await json(
      await admApi.post('/api/v1/novedades', {
        data: {
          id: randomUUID(),
          tipo_novedad_id: estado.tipos_novedad.find((t) => t.nombre === 'Otro')!.id,
          descripcion: 'Faltan dos chalecos en la caseta',
        },
      }),
    );

    // Del cierre al servicio, con el valor ya calculado, y de vuelta al cierre.
    const adm = await oficina(browser, 'ADM', '/admin/cierre');
    const saldos = adm.getByRole('listitem').filter({ hasText: 'con saldo distinto de $0' });
    await expect(saldos).toBeVisible();
    await adm.screenshot({ path: '.tmp/devolucion-cierre.png', fullPage: true });
    await saldos.getByRole('link', { name: 'Resolver' }).click();
    await expect(adm.getByRole('link', { name: /Volver al cierre del/ })).toBeVisible();
    const panel = adm.getByRole('dialog', { name: 'Detalle del servicio' });
    await expect(panel.getByText(/El cliente pagó \$\s?80\.000 de más/)).toBeVisible();
    await panel.getByRole('button', { name: 'Registrar devolución' }).click();
    const hoja = adm.getByRole('dialog', { name: 'Registrar devolución' });
    const guardar = hoja.getByRole('button', { name: /Registrar devolución de \$\s?80\.000/ });
    await expect(guardar).toBeDisabled();
    await hoja.getByLabel('Por qué se devuelve').fill('Usó menos tiempo del que pagó');
    await adm.screenshot({ path: '.tmp/devolucion-formulario.png' });
    await guardar.click();
    await expect(adm).toHaveURL(/\/admin\/cierre\?fecha=/);
    await expect(saldos).toHaveCount(0);

    // La otra novedad la reportó el administrador: dice quién la aprueba y le avisa.
    const novedades = adm.getByRole('listitem').filter({ hasText: /sin resolver/ });
    await expect(novedades).toContainText('1 novedad sin resolver');
    await novedades.getByRole('link', { name: 'Resolver' }).click();
    const caso = adm.getByRole('dialog', { name: /^Novedad: Otro/ });
    await expect(
      caso.getByText(/La reportó usted\. Debe aprobarla el jefe de playa/),
    ).toBeVisible();
    await caso.getByRole('button', { name: 'Enviarle un aviso' }).click();
    await expect(caso.getByText(/Aviso enviado a/)).toBeVisible();
    await adm.screenshot({ path: '.tmp/devolucion-novedad.png' });

    // El jefe la encuentra en la playa y tiene cómo pasar a la oficina.
    const jefe = await dispositivo(browser, 'JP');
    await jefe.setViewportSize({ width: 390, height: 844 });
    await jefe.getByRole('link', { name: /1 novedad por aprobar/ }).click();
    await jefe.getByRole('button', { name: /Faltan dos chalecos en la caseta/ }).click();
    await expect(jefe.getByRole('dialog').getByRole('button', { name: 'Aprobar' })).toBeVisible();
    await jefe.screenshot({ path: '.tmp/devolucion-por-aprobar.png' });
    await jefe.getByRole('dialog').getByRole('button', { name: 'Cerrar' }).click();
    await jefe.getByRole('navigation', { name: 'Playa' }).getByText('Más').click();
    await jefe.screenshot({ path: '.tmp/devolucion-mas.png', fullPage: true });
    await jefe.getByRole('link', { name: 'Ir a la oficina' }).click();
    await expect(jefe).toHaveURL(/\/admin$/);

    // O la aprueba en el equipo del administrador, que sigue con su sesión.
    await caso.getByRole('button', { name: 'Aprobar aquí con su contraseña' }).click();
    await caso.getByLabel('Comentario').fill('Ya se repusieron');
    await caso.getByLabel('Usuario de quien aprueba').fill(credenciales('JP')!.usuario);
    await caso.getByLabel('Contraseña de quien aprueba').fill(credenciales('JP')!.clave);
    await adm.screenshot({ path: '.tmp/devolucion-aqui.png' });
    await caso.getByRole('button', { name: 'Aprobar' }).click();
    await expect(adm).toHaveURL(/\/admin\/cierre\?fecha=/);
    await expect(novedades).toHaveCount(0);
  });
});
