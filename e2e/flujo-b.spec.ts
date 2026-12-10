// T130 · Flujo B (V-7): cierre del día de punta a punta. Con la jornada de hoy operada (ejemplos 2 y
// 3), fija el precio real del galón si falta, la secretaria inicia el cierre y hace el arqueo cuadrado
// en O-09 (con el soporte del datáfono), el jefe de playa firma la revisión, la secretaria concilia y el
// administrador aprueba en O-10. La jornada queda «cerrada» con la «Definitiva v1» y los PDF del
// cierre y de un dueño se descargan.
//
// Requisitos: API y web en marcha, jornada de hoy sin servicios pendientes, variables E2E_JP_*,
// E2E_SEC_* y E2E_ADM_*, y E2E_CIERRE=1 (la prueba cierra la jornada de hoy: solo en una base de pruebas).
import { expect, test } from '@playwright/test';
import {
  apiComo,
  exigirCierre,
  exigirCredenciales,
  firmarEtapa,
  json,
  oficina,
  PNG_SOPORTE,
  verificacion,
} from './apoyo.js';

interface Caja {
  medios: {
    medio_pago: { nombre: string; requiere_soporte_cierre: boolean };
    con_movimiento: boolean;
    esperado: string;
  }[];
}

test.describe('flujo B: cierre del día', () => {
  test.beforeEach(({ browserName }) => {
    exigirCredenciales('JP', 'SEC', 'ADM');
    exigirCierre();
    test.skip(browserName !== 'chromium', 'Flujo B: Chromium');
  });

  test('iniciar, arqueo cuadrado, tres firmas, jornada cerrada y PDF', async ({ browser }) => {
    const adm = await apiComo('ADM');
    const jefe = await apiComo('JP');
    const { id } = await json<{ id: string }>(await adm.get('/api/v1/jornadas/actual'));

    // Precio real del galón ($16.500) si hubo tanqueos y aún no está fijado.
    const previa = await verificacion(adm, id);
    if (previa.bloqueantes.some((b) => b.codigo === 'PRECIO_REAL_FALTANTE')) {
      await json(
        await adm.put(`/api/v1/jornadas/${id}/precio-real-galon`, { data: { precio: '16500' } }),
      );
    }
    expect(
      (await verificacion(adm, id)).bloqueantes.map((b) => b.codigo),
      'La jornada debe estar lista para el cierre',
    ).toEqual([]);

    // La secretaria inicia el cierre en O-10.
    const sec = await oficina(browser, 'SEC', '/admin/cierre');
    await sec.getByRole('button', { name: 'Iniciar cierre' }).click();
    await expect(sec.getByText('En cierre', { exact: true })).toBeVisible();

    // El jefe de playa revisa y firma desde su dispositivo.
    await firmarEtapa(jefe, 'JP', id, 'revision_jefe');

    // Arqueo cuadrado en O-09: lo contado es lo esperado; el datáfono lleva su soporte.
    const caja = await json<Caja>(await adm.get(`/api/v1/jornadas/${id}/caja`));
    await sec.goto('/admin/caja');
    for (const m of caja.medios.filter((x) => x.con_movimiento)) {
      await sec
        .getByLabel(`Contado en ${m.medio_pago.nombre}`)
        .fill(String(Math.round(Number(m.esperado))));
      if (m.medio_pago.requiere_soporte_cierre) {
        await sec.locator('input[type="file"]').first().setInputFiles(PNG_SOPORTE);
        await expect(sec.getByText('Soporte', { exact: true })).toBeVisible();
      }
    }
    await sec.getByRole('button', { name: 'Guardar arqueo' }).click();
    await expect(sec.getByText('Cuadrada', { exact: true })).toBeVisible();
    await expect(sec.getByText('El resumen cuadra con lo recaudado')).toBeVisible();

    // La secretaria concilia en O-10 con su contraseña.
    await sec.goto('/admin/cierre');
    await expect(sec.getByText('Revisada', { exact: true })).toBeVisible();
    await sec.getByRole('button', { name: 'Firmar conciliación' }).click();
    await sec.getByLabel('Contraseña').fill(process.env.E2E_SEC_CLAVE!);
    await sec.getByRole('button', { name: 'Firmar', exact: true }).click();
    await expect(sec.getByText('Conciliada', { exact: true })).toBeVisible();

    // El administrador aprueba y cierra.
    const admin = await oficina(browser, 'ADM', '/admin/cierre');
    await admin.getByRole('button', { name: 'Aprobar cierre' }).click();
    await admin.getByLabel('Contraseña').fill(process.env.E2E_ADM_CLAVE!);
    await admin.getByRole('button', { name: 'Aprobar y cerrar' }).click();
    await expect(admin.getByText('Cerrada', { exact: true })).toBeVisible();
    await expect(admin.getByText('liquidación definitiva v1')).toBeVisible();

    // Los servicios quedan liquidados y la liquidación es la definitiva v1.
    const liq = await json<{
      tipo: string;
      version: number;
      por_moto: { dueno: { id: string } }[];
    }>(await adm.get(`/api/v1/jornadas/${id}/liquidacion`));
    expect(liq).toMatchObject({ tipo: 'definitiva', version: 1 });

    // PDF del cierre y de un dueño (se generan al pedirlos si el trabajo aún no terminó).
    const cierre = await adm.get(`/api/v1/jornadas/${id}/reportes/cierre.pdf`);
    expect(cierre.headers()['content-type']).toContain('application/pdf');
    expect((await cierre.body()).subarray(0, 4).toString()).toBe('%PDF');
    const [pestana] = await Promise.all([
      admin.waitForEvent('popup'),
      admin.getByRole('button', { name: 'PDF del cierre' }).click(),
    ]);
    expect(pestana.url()).toMatch(/^blob:/);
    await expect(admin.getByRole('heading', { name: 'Liquidación de cada dueño' })).toBeVisible();
    const dueno = await adm.get(
      `/api/v1/jornadas/${id}/reportes/duenos/${liq.por_moto[0]!.dueno.id}.pdf`,
    );
    expect((await dueno.body()).subarray(0, 4).toString()).toBe('%PDF');
  });
});
