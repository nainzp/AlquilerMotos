// T130 · Flujo C (V-9, CP-18, RF-038): corrección después del cierre. El administrador reabre la
// jornada cerrada en O-10 con motivo y contraseña, la devuelve a operación, corrige un tanqueo con un
// galón menos y la cadena de firmas se repite. La aprobación crea la «Definitiva v2» con deltas, la v1
// sigue consultable y la firma del motorista de esa moto queda sin efecto.
//
// Requisitos: la jornada de hoy cerrada por flujo-b.spec.ts con al menos un tanqueo aprobado de 2
// galones o más, variables E2E_JP_*, E2E_SEC_* y E2E_ADM_*, y E2E_CIERRE=1 (solo en una base de pruebas).
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import {
  apiComo,
  exigirCierre,
  exigirCredenciales,
  firmarEtapa,
  json,
  oficina,
  verificacion,
} from './apoyo.js';

interface Tanqueo {
  id: string;
  moto: { id: string };
  galones: string;
}

test.describe('flujo C: corrección tras el cierre', () => {
  test.beforeEach(({ browserName }) => {
    exigirCredenciales('JP', 'SEC', 'ADM', 'MOT');
    exigirCierre();
    test.skip(browserName !== 'chromium', 'Flujo C: Chromium');
  });

  test('reabrir, corregir el tanqueo y aprobar la v2 con deltas', async ({ browser }) => {
    const adm = await apiComo('ADM');
    const sec = await apiComo('SEC');
    const jefe = await apiComo('JP');
    const { datos } = await json<{ datos: { id: string; estado: string }[] }>(
      await adm.get(`/api/v1/jornadas?tamano=10`),
    );
    const jornada = datos[0]!;
    expect(jornada.estado, 'Corra antes flujo-b.spec.ts').toBe('cerrada');
    const id = jornada.id;
    const mot = await apiComo('MOT');
    const { empleado_id } = await json<{ empleado_id: string }>(await mot.get('/api/v1/auth/yo'));
    const firmaDelMotorista = async () => {
      const l = await json<{
        motoristas: { motorista: { id: string }; firma: { estado: string } }[];
      }>(await adm.get(`/api/v1/jornadas/${id}/liquidacion`));
      return l.motoristas.find((m) => m.motorista.id === empleado_id)?.firma.estado;
    };
    expect(await firmaDelMotorista(), 'flujo-b deja firmado el día').toBe('firmada');

    // Reapertura en O-10 con motivo ≥ 30 y contraseña.
    const admin = await oficina(browser, 'ADM', '/admin/cierre');
    await admin.getByRole('button', { name: 'Reabrir jornada' }).click();
    await admin
      .getByLabel('Motivo (al menos 30 caracteres)')
      .fill('El tanqueo se registró con un galón de más; se corrige la cifra');
    await admin.getByLabel('Contraseña', { exact: true }).fill(process.env.E2E_ADM_CLAVE!);
    await admin.getByRole('button', { name: 'Reabrir', exact: true }).click();
    await expect(admin.getByRole('main').getByText('En cierre', { exact: true })).toBeVisible();

    // Devolver a operación para corregir el tanqueo (los tanqueos exigen la jornada abierta).
    await json(
      await adm.post(`/api/v1/jornadas/${id}/cierre/devolver`, {
        data: { destino: 'abierta', motivo: 'Corregir el tanqueo del día' },
      }),
    );
    const tanqueos = await json<{ datos: Tanqueo[] }>(
      await adm.get(`/api/v1/tanqueos?jornada_id=${id}&estado=aprobado&tamano=50`),
    );
    const t = tanqueos.datos.find((x) => Number(x.galones) >= 2);
    expect(t, 'Se necesita un tanqueo aprobado de 2 galones o más').toBeTruthy();
    await json(
      await adm.post(`/api/v1/tanqueos/${t!.id}/anular`, {
        data: { motivo: 'Fue un galón menos de lo registrado' },
      }),
    );
    const nuevo = await json<{ id: string }>(
      await adm.post('/api/v1/tanqueos', {
        data: { id: randomUUID(), moto_id: t!.moto.id, galones: String(Number(t!.galones) - 1) },
      }),
    );
    // Lo aprueba otro usuario: quien registra un tanqueo no puede aprobarlo.
    await json(await jefe.post(`/api/v1/tanqueos/${nuevo.id}/aprobar`));

    // Cadena de firmas de nuevo.
    const v = await verificacion(sec, id);
    await json(
      await sec.post(`/api/v1/jornadas/${id}/cierre/iniciar`, {
        data: { version: v.jornada.version },
      }),
    );
    await firmarEtapa(jefe, 'JP', id, 'revision_jefe');
    await firmarEtapa(sec, 'SEC', id, 'conciliacion');
    const final = await verificacion(adm, id);
    const aprob = await json<{ version: number }>(
      await adm.post(`/api/v1/jornadas/${id}/cierre/aprobar`, {
        data: { contrasena: process.env.E2E_ADM_CLAVE, hash_resumen: final.hash_resumen },
      }),
    );
    expect(aprob.version).toBe(2);

    // O-11: «Definitiva v2» vigente con deltas; la v1 sigue consultable.
    await admin.goto('/admin/liquidaciones');
    await expect(admin.locator('main span').filter({ hasText: /^Definitiva v2$/ })).toBeVisible();
    await admin.getByRole('tab', { name: 'Por beneficiario' }).click();
    // Un galón menos (fijo $17.500, real $16.500): CP-18. Los deltas suman $0.
    const v2 = await json<{
      beneficiarios: { tipo: string; delta_version_anterior: string }[];
    }>(await adm.get(`/api/v1/jornadas/${id}/liquidacion`));
    const deltas: Record<string, number> = {};
    for (const b of v2.beneficiarios) {
      deltas[b.tipo] = (deltas[b.tipo] ?? 0) + Number(b.delta_version_anterior);
    }
    expect(deltas).toMatchObject({
      motorista: 3150,
      fondo_mantenimiento: 350,
      dueno: 14000,
      costos_operacion: -16500,
      diferencia_gasolina: -1000,
    });
    expect(Object.values(deltas).reduce((a, b) => a + b, 0)).toBe(0);
    await expect(admin.getByRole('cell', { name: '$14.000', exact: true })).toBeVisible();
    const v1 = await json<{ version: number; vigente: boolean }>(
      await adm.get(`/api/v1/jornadas/${id}/liquidacion?version=1`),
    );
    expect(v1).toMatchObject({ version: 1, vigente: false });

    // La firma del motorista de esa moto quedó sin efecto (su comisión cambió).
    expect(await firmaDelMotorista()).toBe('pendiente');
  });
});
