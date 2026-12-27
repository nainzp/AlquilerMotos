// T087 · Flujo A (V-4, SC-006, RNF-08) con dos dispositivos: venta de 60 min, cobro mixto, salida,
// alerta ámbar a los 57 min con reloj simulado (sin conexión: el cronómetro sigue), llegada y cobro.
// Cuenta los toques desde M-02 hasta «Confirmar cobro» en efectivo (≤ 6) y verifica que marcar salida
// la llegada tome 1 toque más la confirmación (la salida suma el de elegir la moto). La tarjeta debe cambiar en el otro navegador en ≤ 2 s.
//
// Requisitos: API y web en marcha, jornada abierta con una moto disponible y las variables
// E2E_JP_* y E2E_PLA_* (ver apoyo.ts). El exceso de 3 minutos y su saldo de $24.000 dependen de la
// hora del servidor, que la prueba no controla: se verifican en apps/api/test/integracion/servicios.test.ts (RF-020).
import { expect, test } from '@playwright/test';
import {
  avanzarMinutos,
  contadorDeToques,
  dispositivo,
  enFila,
  exigirCredenciales,
  nombreDisponible,
  llenarContrato,
} from './apoyo.js';

test.describe('flujo A en la playa', () => {
  test.beforeEach(({ browserName }) => {
    exigirCredenciales('JP', 'PLA');
    // Un solo navegador basta para el flujo con dos contextos.
    test.skip(browserName !== 'chromium', 'Flujo A: Chromium');
  });

  test('venta, cobro, salida, alerta y llegada en ≤ 6 toques hasta cobrar', async ({ browser }) => {
    const jefe = await dispositivo(browser, 'JP', { relojSimulado: true });
    const planillera = await dispositivo(browser, 'PLA');
    const { codigo, nombre } = await nombreDisponible(jefe);
    await planillera.goto('/playa');
    const tarjetaJefe = jefe.locator(`article[data-moto="${codigo}"]`);
    const tarjetaPla = planillera.locator(`article[data-moto="${codigo}"]`);

    // Venta de 60 min y cobro en efectivo: toques desde M-02 hasta «Confirmar cobro».
    const toques = contadorDeToques(jefe);
    await toques.tocar(jefe.getByRole('button', { name: 'Nuevo alquiler' }));
    await toques.tocar(jefe.getByRole('button', { name: /60 min/ }).first());
    // El contrato se llena entre la venta y el cobro: sus datos y la firma no cuentan como toques.
    await llenarContrato(jefe);
    await expect(jefe.getByText('Saldo')).toBeVisible();
    await toques.tocar(jefe.getByRole('button', { name: 'Confirmar cobro' }));
    expect(toques.total).toBeLessThanOrEqual(6);
    await expect(jefe).toHaveURL(/\/playa$/);

    // El otro dispositivo lo ve en la fila en ≤ 2 s.
    await expect(enFila(planillera, 'Cliente de prueba')).toBeVisible({ timeout: 2_000 });

    // Salida: la moto se elige aquí, entre el primer toque y la confirmación.
    toques.reiniciar();
    await toques.tocar(
      enFila(jefe, 'Cliente de prueba').getByRole('button', { name: 'Dar salida' }),
    );
    const ventana = jefe.getByRole('dialog');
    await expect(ventana.getByRole('button', { name: 'Marcar salida' })).toBeDisabled();
    await toques.tocar(ventana.getByRole('button', { name: nombre, exact: true }));
    await toques.tocar(jefe.getByRole('dialog').getByRole('button', { name: 'Marcar salida' }));
    expect(toques.total).toBe(3);
    await expect(tarjetaJefe.getByText('En el agua')).toBeVisible();
    await expect(tarjetaPla.getByText('En el agua')).toBeVisible({ timeout: 2_000 });

    // Sin conexión el cronómetro sigue; a los 57 min pasa a ámbar («Por vencer»).
    await jefe.context().setOffline(true);
    await avanzarMinutos(jefe, 56);
    await expect(tarjetaJefe.getByText('Por vencer')).toHaveCount(0);
    await avanzarMinutos(jefe, 1);
    await expect(tarjetaJefe.getByText('Por vencer')).toBeVisible();
    await jefe.context().setOffline(false);

    // Llegada desde el otro dispositivo: 1 toque más la confirmación; la moto queda disponible.
    const toquesPla = contadorDeToques(planillera);
    await toquesPla.tocar(tarjetaPla.getByRole('button', { name: 'Marcar llegada' }));
    await toquesPla.tocar(
      planillera.getByRole('dialog').getByRole('button', { name: 'Marcar llegada' }),
    );
    expect(toquesPla.total).toBe(2);
    await expect(tarjetaPla.getByText('Disponible')).toBeVisible();
  });
});
