// T146 · Volumen de la sincronización (RNF-21, SC-008): 100 operaciones en ≤ 60 s con una red 4G simulada, y
// una cola de 500 operaciones con 200 MB de fotos se guarda y se envía sin errores.
//
// Las operaciones se ponen en la cola con el mismo código de la aplicación (el servidor de desarrollo de
// Vite entrega el módulo): registrarlas una a una por pantalla tomaría más de una hora. Son gastos sin
// medio de pago que no entran en la liquidación (insumos) y novedades de tipo «otro», así que no cambian las
// cuentas de las pruebas del cierre.
import { expect, type Page, test } from '@playwright/test';
import {
  apiComo,
  dejarLista,
  dispositivo,
  estadoJornada,
  exigirCredenciales,
  json,
} from './apoyo.js';

interface Pedido {
  operaciones: number;
  /** Una de cada `cada` operaciones es una novedad con foto. */
  cada: number;
  bytesFoto: number;
  jornadaId: string;
  insumos: number;
  otro: number;
  usuarioId: string;
}

/** Corre en la página: usa la cola y el almacén de fotos de la aplicación. */
async function encolar(page: Page, pedido: Pedido): Promise<void> {
  await page.evaluate(`(async (p) => {
    const { cola, fotos } = await import('/src/offline/offline.ts');
    const { nuevoId } = await import('/src/offline/cola.ts');
    const { reloj } = await import('/src/offline/reloj.ts');
    const jpeg = () => {
      const b = new Uint8Array(p.bytesFoto);
      for (let i = 0; i < b.length; i += 65536) crypto.getRandomValues(b.subarray(i, i + 65536));
      b.set([0xff, 0xd8, 0xff, 0xe0]);
      return new File([b], 'foto.jpg', { type: 'image/jpeg' });
    };
    for (let i = 0; i < p.operaciones; i++) {
      const id = nuevoId();
      const conFoto = i % p.cada === 0;
      const foto = conFoto ? await fotos.guardar(jpeg(), 'foto_novedad', p.jornadaId) : null;
      await cola.encolar({
        id,
        tipo: conFoto ? 'novedad.crear' : 'gasto.crear',
        entidadId: id,
        carga: conFoto
          ? { id, tipo_novedad_id: p.otro, descripcion: 'Prueba de volumen ' + i, archivos: [foto] }
          : { id, tipo_gasto_id: p.insumos, valor: '100', descripcion: 'Volumen ' + i },
        usuarioId: p.usuarioId,
        creadaEn: reloj.ahoraCorregido(),
        desfaseMs: reloj.desfaseConocido,
        archivos: foto ? [foto] : [],
      });
    }
  })(${JSON.stringify(pedido)})`);
}

async function preparar(page: Page): Promise<Omit<Pedido, 'operaciones' | 'cada' | 'bytesFoto'>> {
  const api = await apiComo('JP');
  const e = await estadoJornada(api);
  const yo = await json<{ id: string }>(await api.get('/api/v1/auth/yo'));
  await expect(page.getByRole('button', { name: 'Nuevo alquiler' })).toBeVisible();
  return {
    jornadaId: e.jornada.id,
    insumos: e.tipos_gasto.find((t) => t.nombre === 'Insumos')!.id,
    otro: e.tipos_novedad.find((t) => t.nombre === 'Otro')!.id,
    usuarioId: yo.id,
  };
}

const cuantas = async (que: 'gastos' | 'novedades'): Promise<number> => {
  const r = await json<{ total: number }>(
    await (
      await apiComo('JP')
    ).get(`/api/v1/${que}?tamano=10${que === 'novedades' ? '&estado=todas' : ''}`),
  );
  return r.total;
};

test.describe('volumen de la sincronización', () => {
  test.beforeEach(({ browserName }) => {
    exigirCredenciales('JP', 'ADM');
    test.skip(browserName !== 'chromium', 'Volumen: Chromium');
  });
  test.afterEach(() => dejarLista());

  test('100 operaciones en ≤ 60 s con red 4G', async ({ browser }) => {
    test.setTimeout(180_000);
    const jefe = await dispositivo(browser, 'JP');
    const datos = await preparar(jefe);
    const gastos = await cuantas('gastos');
    await jefe.context().setOffline(true);
    // Diez fotos del tamaño habitual tras comprimir.
    await encolar(jefe, { ...datos, operaciones: 100, cada: 10, bytesFoto: 300_000 });
    const indicador = jefe.getByRole('link', { name: 'Ver la sincronización' });
    await expect(indicador).toContainText('100');

    const cdp = await jefe.context().newCDPSession(jefe);
    await cdp.send('Network.enable');
    await jefe.context().setOffline(false);
    const inicio = Date.now();
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 150,
      downloadThroughput: (9 * 1024 * 1024) / 8,
      uploadThroughput: (3 * 1024 * 1024) / 8,
      connectionType: 'cellular4g',
    });
    await expect(indicador).toContainText('En línea', { timeout: 60_000 });
    const segundos = (Date.now() - inicio) / 1000;
    test.info().annotations.push({ type: 'tiempo', description: `${segundos.toFixed(1)} s` });
    console.log(`100 operaciones con 10 fotos en 4G: ${segundos.toFixed(1)} s`);
    expect(segundos).toBeLessThanOrEqual(60);
    expect(await cuantas('gastos')).toBe(gastos + 90);
  });

  test('500 operaciones y 200 MB de fotos se guardan y se envían', async ({ browser }) => {
    test.setTimeout(480_000);
    const jefe = await dispositivo(browser, 'JP');
    const datos = await preparar(jefe);
    const [gastos, novedades] = [await cuantas('gastos'), await cuantas('novedades')];
    await jefe.context().setOffline(true);
    // 100 fotos de 2 MB (200 MB) y 400 gastos.
    await encolar(jefe, { ...datos, operaciones: 500, cada: 5, bytesFoto: 2 * 1024 * 1024 });
    const indicador = jefe.getByRole('link', { name: 'Ver la sincronización' });
    await expect(indicador).toContainText('500');
    await expect(jefe.getByText(/muchas operaciones o fotos sin enviar/)).toBeVisible();

    const inicio = Date.now();
    await jefe.context().setOffline(false);
    await expect(indicador).toContainText('En línea', { timeout: 300_000 });
    console.log(`500 operaciones con 200 MB: ${((Date.now() - inicio) / 1000).toFixed(1)} s`);
    expect(await cuantas('gastos')).toBe(gastos + 400);
    expect(await cuantas('novedades')).toBe(novedades + 100);
  });
});
