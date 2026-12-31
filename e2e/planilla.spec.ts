// RF-075 a RF-077 en la aplicación real: la oficina corrige la moto de un alquiler terminado y reparte a mano la
// planillera entre las motos sin cambiar el total; el jefe de playa también puede corregirla en su celular.
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import {
  apiComo,
  contratoDePrueba,
  dejarLista,
  dispositivo,
  estadoJornada,
  exigirCredenciales,
  json,
  oficina,
  type ServicioE2E,
} from './apoyo.js';

interface Liquidacion {
  por_moto: { moto: { id: string; nombre: string }; servicios: number; valor_venta: string }[];
  repartos: { planillera: { total: string; estado: string; por_moto: { activa: boolean }[] } };
}

test.describe('como la planilla', () => {
  test.beforeEach(async ({ browserName }) => {
    exigirCredenciales('JP', 'ADM');
    test.skip(browserName !== 'chromium', 'Planilla: Chromium');
    await dejarLista();
  });
  test.afterAll(() => dejarLista());

  test('corrige la moto y ajusta el reparto sin cambiar el total', async ({ browser }) => {
    test.setTimeout(120_000);
    const api = await apiComo('JP');
    const estado = await estadoJornada(api);
    const [una, otra] = estado.motos.filter((m) => m.estado === 'disponible') as [
      (typeof estado.motos)[number],
      (typeof estado.motos)[number],
    ];
    const planes = await json<{ id: number; minutos: number }[]>(await api.get('/api/v1/planes'));
    const jornada = `/api/v1/jornadas/${estado.jornada.id}`;
    const liquidacion = async () => json<Liquidacion>(await api.get(`${jornada}/liquidacion`));
    const venta = (l: Liquidacion, id: string) =>
      Number(l.por_moto.find((m) => m.moto.id === id)!.valor_venta);

    const ids: string[] = [];
    for (let i = 0; i < 2; i++) {
      const id = randomUUID();
      ids.push(id);
      await json(
        await api.post('/api/v1/servicios', {
          data: {
            id,
            plan_tarifa_id: planes.find((p) => p.minutos === 15)!.id,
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
            valor: '120000',
          },
        }),
      );
      let s = await json<ServicioE2E>(await api.get(`/api/v1/servicios/${id}`));
      s = await json<ServicioE2E>(
        await api.post(`/api/v1/servicios/${id}/salida`, {
          data: { version: s.version, moto_id: una.moto_id },
        }),
      );
      await json(
        await api.post(`/api/v1/servicios/${id}/llegada`, { data: { version: s.version } }),
      );
    }
    const antes = await liquidacion();

    // Desde la oficina.
    const adm = await oficina(browser, 'ADM', `/admin/servicios?servicio=${ids[0]}`);
    const panel = adm.getByRole('dialog', { name: 'Detalle del servicio' });
    await panel.getByRole('button', { name: 'Corregir la moto' }).click();
    const hoja = adm.getByRole('dialog', { name: 'Corregir la moto' });
    await hoja.getByRole('button', { name: otra.nombre, exact: true }).click();
    const pasar = hoja.getByRole('button', { name: `Pasar a ${otra.nombre}` });
    await expect(pasar).toBeDisabled();
    await hoja.getByLabel('Motivo').fill('En la salida se marcó otra moto');
    await adm.screenshot({ path: '.tmp/planilla-moto.png' });
    await pasar.click();
    await expect(hoja).toHaveCount(0);
    const despues = await liquidacion();
    expect(venta(antes, una.moto_id) - venta(despues, una.moto_id)).toBe(120_000);
    expect(venta(despues, otra.moto_id) - venta(antes, otra.moto_id)).toBe(120_000);

    // En el celular del jefe de playa está el mismo botón.
    const jefe = await dispositivo(browser, 'JP');
    await jefe.setViewportSize({ width: 390, height: 844 });
    await jefe.goto(`/playa/servicios/${ids[1]}`);
    await jefe.getByRole('button', { name: 'Corregir la moto' }).click();
    await expect(
      jefe.getByRole('dialog', { name: 'Corregir la moto' }).getByText(/Su venta y sus minutos/),
    ).toBeVisible();
    await jefe.screenshot({ path: '.tmp/planilla-moto-playa.png' });

    // El reparto: no deja guardar si no suma el total.
    const { total } = despues.repartos.planillera;
    await adm.goto('/admin/liquidaciones');
    await adm.getByRole('button', { name: 'Ajustar el reparto' }).click();
    const reparto = adm.getByRole('dialog', { name: 'Ajustar el reparto entre las motos' });
    const guardar = reparto.getByRole('button', { name: 'Guardar' });
    const partes = reparto.getByLabel(/^Planillera de/);
    const n = await partes.count();
    expect(n).toBe(despues.repartos.planillera.por_moto.filter((p) => p.activa).length);
    for (let i = 0; i < n; i++) await partes.nth(i).fill(i === 0 ? '1000' : '0');
    await expect(reparto.getByText(/^Faltan \$/)).toBeVisible();
    await adm.screenshot({ path: '.tmp/planilla-reparto-falta.png' });
    await guardar.click();
    await expect(reparto).toBeVisible();
    expect((await liquidacion()).repartos.planillera.estado).toBe('propuesto');
    await partes.nth(0).fill(String(Number(total) - 1000));
    await partes.nth(1).fill('1000');
    await expect(reparto.getByText('La suma es correcta').first()).toBeVisible();
    await adm.screenshot({ path: '.tmp/planilla-reparto.png' });
    await guardar.click();
    await expect(reparto).toHaveCount(0);
    await expect(adm.getByText(/están repartidos a mano/)).toBeVisible();
    await adm.screenshot({ path: '.tmp/planilla-liquidacion.png', fullPage: true });
    expect((await liquidacion()).repartos.planillera).toMatchObject({ total, estado: 'ajustado' });

    // Y se vuelve a lo propuesto.
    await adm.getByRole('button', { name: 'Ajustar el reparto' }).click();
    await reparto.getByRole('button', { name: 'Usar lo propuesto: Planillera' }).click();
    await guardar.click();
    await expect(reparto).toHaveCount(0);
    expect((await liquidacion()).repartos.planillera.estado).toBe('propuesto');
  });
});
