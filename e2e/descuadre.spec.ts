// T130 · Descuadre (V-8, CP-07): con el efectivo $5.000 por debajo de lo esperado, la caja queda con
// «descuadre sin novedad» y la conciliación se bloquea; la secretaria registra la novedad de descuadre
// con responsable y, cuando el administrador la aprueba, la caja queda «conciliada con novedades».
//
// Requisitos: API y web en marcha, jornada de hoy con cobros en efectivo de al menos $5.000, variables
// E2E_SEC_* y E2E_ADM_*, y E2E_CIERRE=1 (la prueba reescribe el arqueo de hoy: solo en una base de pruebas).
import { expect, test } from '@playwright/test';
import {
  apiComo,
  exigirCierre,
  exigirCredenciales,
  json,
  oficina,
  PNG_SOPORTE,
  verificacion,
} from './apoyo.js';

interface Caja {
  medios: {
    medio_pago: { nombre: string; es_efectivo: boolean; requiere_soporte_cierre: boolean };
    con_movimiento: boolean;
    esperado: string;
    novedad: { id: string } | null;
  }[];
}

test.describe('descuadre de caja', () => {
  test.beforeEach(({ browserName }) => {
    exigirCredenciales('SEC', 'ADM');
    exigirCierre();
    test.skip(browserName !== 'chromium', 'Descuadre: Chromium');
  });

  test('efectivo $5.000 por debajo exige la novedad y, aprobada, concilia', async ({ browser }) => {
    const adm = await apiComo('ADM');
    const { id } = await json<{ id: string }>(await adm.get('/api/v1/jornadas/actual'));
    const caja = await json<Caja>(await adm.get(`/api/v1/jornadas/${id}/caja`));
    const efectivo = caja.medios.find((m) => m.medio_pago.es_efectivo)!;
    expect(Number(efectivo.esperado), 'Se necesitan cobros en efectivo').toBeGreaterThanOrEqual(
      5000,
    );

    const sec = await oficina(browser, 'SEC', '/admin/caja');
    for (const m of caja.medios.filter((x) => x.con_movimiento)) {
      const valor = Math.round(Number(m.esperado)) - (m === efectivo ? 5000 : 0);
      await sec.getByLabel(`Contado en ${m.medio_pago.nombre}`).fill(String(valor));
      if (m.medio_pago.requiere_soporte_cierre) {
        await sec.locator('input[type="file"]').first().setInputFiles(PNG_SOPORTE);
        await expect(sec.getByRole('main').getByText('Soporte', { exact: true })).toBeVisible();
      }
    }
    await expect(sec.getByRole('main').getByText('-$5.000', { exact: true })).toBeVisible();
    await sec.getByRole('button', { name: 'Guardar arqueo' }).click();
    await expect(
      sec.getByRole('main').getByText('Descuadre sin novedad', { exact: true }),
    ).toBeVisible();
    expect((await verificacion(adm, id)).bloqueantes.map((b) => b.codigo)).toContain(
      'DESCUADRE_SIN_NOVEDAD',
    );

    // Novedad de descuadre con responsable.
    await sec.getByRole('button', { name: 'Registrar novedad de descuadre' }).click();
    await sec.getByLabel('Responsable').selectOption({ index: 1 });
    await sec.getByLabel('Descripción').fill('Faltaron $5.000 en el efectivo al contar la caja');
    await sec.getByRole('button', { name: 'Registrar novedad', exact: true }).click();
    await expect(
      sec.getByRole('main').getByText('Novedad por aprobar', { exact: true }),
    ).toBeVisible();

    // El administrador la aprueba: la caja queda conciliada con novedades.
    const actual = await json<Caja>(await adm.get(`/api/v1/jornadas/${id}/caja`));
    const novedad = actual.medios.find((m) => m.medio_pago.es_efectivo)!.novedad!;
    await json(
      await adm.post(`/api/v1/novedades/${novedad.id}/resolver`, {
        data: { decision: 'aprobar', comentario: 'Descuadre revisado con la secretaria' },
      }),
    );
    await sec.reload();
    await expect(
      sec.getByRole('main').getByText('Conciliada con novedades', { exact: true }),
    ).toBeVisible();
    expect((await verificacion(adm, id)).bloqueantes.map((b) => b.codigo)).not.toContain(
      'DESCUADRE_SIN_NOVEDAD',
    );
  });
});
