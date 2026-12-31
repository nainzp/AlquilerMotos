// Ayudas de los e2e. Las credenciales NO están en el repositorio: se leen de variables de entorno
// (E2E_JP_USUARIO, E2E_JP_CLAVE, E2E_PLA_USUARIO, E2E_PLA_CLAVE, E2E_SEC_*, E2E_ADM_*, E2E_MOT_*, E2E_DUE_*), con usuarios
// de la semilla de desarrollo. Sin ellas, las pruebas que las necesitan se saltan.
import { createHash } from 'node:crypto';
import {
  type APIRequestContext,
  type Browser,
  expect,
  type Page,
  request,
  test,
} from '@playwright/test';

export type RolE2E = 'JP' | 'PLA' | 'SEC' | 'ADM' | 'MOT' | 'DUE';

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5173';

export function credenciales(rol: RolE2E): { usuario: string; clave: string } | null {
  const usuario = process.env[`E2E_${rol}_USUARIO`];
  const clave = process.env[`E2E_${rol}_CLAVE`];
  return usuario && clave ? { usuario, clave } : null;
}

export function exigirCredenciales(...roles: RolE2E[]): void {
  const faltan = roles.filter((r) => !credenciales(r));
  test.skip(faltan.length > 0, `Faltan las credenciales E2E de ${faltan.join(', ')}`);
}

/**
 * Abre un contexto nuevo (otro «dispositivo») con la sesión del rol, en la playa. Con `relojSimulado`
 * el reloj se instala antes de cargar la página: la app guarda `Date.now` al arrancar y, si se instala
 * después, el cronómetro sigue con la hora real. Con una fecha, el reloj del dispositivo arranca en ella.
 */
export async function dispositivo(
  browser: Browser,
  rol: RolE2E,
  { relojSimulado = false }: { relojSimulado?: boolean | Date } = {},
): Promise<Page> {
  const c = credenciales(rol)!;
  const contexto = await browser.newContext();
  const page = await contexto.newPage();
  if (relojSimulado)
    await page.clock.install(relojSimulado === true ? {} : { time: relojSimulado });
  await page.goto('/playa');
  await page.getByLabel('Usuario').fill(c.usuario);
  await page.getByLabel('Contraseña', { exact: true }).fill(c.clave);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByRole('navigation', { name: 'Playa' })).toBeVisible();
  return page;
}

/** Código de una moto disponible de la jornada abierta (la prueba exige jornada abierta). */
export async function motoDisponible(page: Page): Promise<string> {
  await page.goto('/playa');
  const tarjeta = page.locator('article[data-moto]', { hasText: 'Disponible' }).first();
  await expect(tarjeta, 'Se necesita una jornada abierta con una moto disponible').toBeVisible();
  return (await tarjeta.getAttribute('data-moto'))!;
}

/** Avanza el reloj simulado minuto a minuto con una tecla entre medio para no bloquear por inactividad. */
export async function avanzarMinutos(page: Page, minutos: number): Promise<void> {
  for (let i = 0; i < minutos; i++) {
    await page.clock.runFor(60_000);
    await page.keyboard.press('Shift');
  }
}

/** Cuenta los toques (clics) que da la prueba en una página. */
export function contadorDeToques(page: Page) {
  let toques = 0;
  return {
    async tocar(objetivo: { click: () => Promise<void> }) {
      toques++;
      await objetivo.click();
    },
    get total() {
      return toques;
    },
    reiniciar() {
      toques = 0;
    },
    page,
  };
}

/**
 * Las pruebas del cierre cierran o reabren la jornada de hoy: solo corren con `E2E_CIERRE=1`, en una
 * base de pruebas.
 */
export function exigirCierre(): void {
  test.skip(process.env.E2E_CIERRE !== '1', 'Pruebas del cierre: defina E2E_CIERRE=1');
}

/** Dibuja una firma en el recuadro indicado. */
export async function firmar(page: Page, etiqueta: string): Promise<void> {
  const recuadro = page.getByRole('img', { name: new RegExp(`^${etiqueta}`) });
  // Al centro: el pie fijo con el botón tapa lo que quede abajo.
  await recuadro.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const c = (await recuadro.boundingBox())!;
  await page.mouse.move(c.x + c.width * 0.15, c.y + c.height * 0.6);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) {
    await page.mouse.move(c.x + c.width * (0.15 + i * 0.05), c.y + c.height * (i % 2 ? 0.35 : 0.7));
  }
  await page.mouse.up();
  await expect(page.getByRole('img', { name: `${etiqueta}: firmada` })).toBeVisible();
}

/** Contrato con datos inventados para las ventas que se hacen por la API. */
export const contratoDePrueba = (plantillaId: number) => ({
  plantilla_id: plantillaId,
  titular: {
    nombre: 'Cliente de prueba',
    tipo_documento: 'CC',
    numero_documento: '10203040',
    celular: '3001234567',
    firma: [Array.from({ length: 12 }, (_, i) => [50 + i * 20, i % 2 ? 60 : 140])],
  },
  usa_dron: false,
  instrucciones_recibidas: true,
  firmado_en: new Date().toISOString(),
});

/** Desde la venta: llena y firma el contrato con datos inventados, y queda en el cobro o en la fila. */
export async function llenarContrato(
  page: Page,
  cliente = 'Cliente de prueba',
  boton: 'Guardar y cobrar' | 'Dejar en la fila' = 'Guardar y cobrar',
): Promise<void> {
  await page.getByRole('button', { name: 'Continuar al contrato' }).click();
  const datos = page.getByRole('region', { name: 'Datos del cliente' });
  await datos.getByLabel('Nombre completo').fill(cliente);
  await datos.getByLabel('Número').fill('10203040');
  await datos.getByLabel('Celular').fill('3001234567');
  await page.getByRole('group', { name: '¿Se usará el dron?' }).getByText('No').click();
  await page.getByRole('group', { name: 'Instrucciones recibidas' }).getByText('Sí').click();
  await firmar(page, 'Firma del cliente');
  await page.getByRole('button', { name: boton }).click();
}

/** Abre la venta desde M-02 y elige el bloque. La moto se elige al marcar la salida. */
export async function nuevoAlquiler(page: Page, bloque: RegExp): Promise<void> {
  await page.getByRole('navigation', { name: 'Playa' }).getByText('Playa').click();
  await page.getByRole('button', { name: 'Nuevo alquiler' }).click();
  await page.getByRole('button', { name: bloque }).first().click();
}

/** Vende desde M-02 un bloque, con su contrato, y lo cobra en efectivo, con o sin señal. Queda en la fila. */
export async function venderYCobrar(page: Page, cliente: string, bloque: RegExp): Promise<void> {
  await nuevoAlquiler(page, bloque);
  await llenarContrato(page, cliente);
  await page.getByRole('button', { name: 'Confirmar cobro' }).click();
  await expect(page).toHaveURL(/\/playa$/);
}

/** El cliente en la fila de espera de M-02. */
export const enFila = (page: Page, cliente: string) =>
  page
    .getByRole('region', { name: 'Fila de espera' })
    .getByRole('listitem')
    .filter({ hasText: cliente });

/** Da la salida al cliente de la fila en la moto indicada. */
export async function darSalida(page: Page, cliente: string, moto: string): Promise<void> {
  await page.getByRole('navigation', { name: 'Playa' }).getByText('Playa').click();
  await enFila(page, cliente).getByRole('button', { name: 'Dar salida' }).click();
  const ventana = page.getByRole('dialog');
  await ventana.getByRole('button', { name: moto, exact: true }).click();
  await ventana.getByRole('button', { name: 'Marcar salida' }).click();
  await expect(ventana).toHaveCount(0);
}

/** Nombre de una moto disponible de la jornada abierta. */
export async function nombreDisponible(page: Page): Promise<{ codigo: string; nombre: string }> {
  const codigo = await motoDisponible(page);
  const titulo = page.locator(`article[data-moto="${codigo}"] h2`);
  return { codigo, nombre: (await titulo.textContent())!.trim() };
}

export interface ServicioE2E {
  id: string;
  version: number;
  estado: string;
  moto: { id: string; nombre: string } | null;
  cliente_nombre: string | null;
  saldo: string;
  salida_en: string | null;
  salida_origen: string | null;
}
export interface EstadoE2E {
  jornada: { id: string };
  motos: {
    moto_id: string;
    nombre: string;
    codigo: string;
    estado: string;
    horometro: { inicial: string; final: string | null } | null;
  }[];
  servicios: ServicioE2E[];
  medios_pago: { id: number; es_efectivo: boolean }[];
  contrato_plantilla: { id: number };
  tipos_gasto: { id: number; nombre: string }[];
  tipos_novedad: { id: number; nombre: string }[];
}
export const estadoJornada = async (api: APIRequestContext): Promise<EstadoE2E> =>
  json<EstadoE2E>(await api.get('/api/v1/jornadas/actual/estado'));

/**
 * Deja la jornada lista para las pruebas del cierre: termina y cobra los servicios, aprueba los tanqueos y
 * resuelve las novedades que hayan quedado.
 */
export async function dejarLista(): Promise<void> {
  const jefe = await apiComo('JP');
  const adm = await apiComo('ADM');
  const e = await estadoJornada(jefe);
  const efectivo = e.medios_pago.find((m) => m.es_efectivo)!;
  // Los de la fila salen y vuelven en una moto libre; primero llegan los que siguen en el agua.
  const orden = (s: ServicioE2E) => (s.moto ? 0 : 1);
  e.servicios.sort((a, b) => orden(a) - orden(b));
  for (const s of e.servicios) {
    let actual = s;
    const pagar = async () => {
      if (Number(actual.saldo) < 0 && !['anulado', 'liquidado'].includes(actual.estado)) {
        actual = await json<ServicioE2E>(
          await adm.post(`/api/v1/servicios/${s.id}/devolucion`, {
            data: {
              id: crypto.randomUUID(),
              valor: actual.saldo.replace('-', ''),
              medio_pago_id: efectivo.id,
              nota: 'Devolución de la prueba',
            },
          }),
        );
      }
      if (Number(actual.saldo) <= 0) return;
      await json(
        await jefe.post('/api/v1/pagos', {
          data: {
            id: crypto.randomUUID(),
            servicio_id: s.id,
            medio_pago_id: efectivo.id,
            concepto: actual.estado === 'finalizado' ? 'exceso' : 'plan',
            valor: String(Math.round(Number(actual.saldo))),
            recibido: String(Math.round(Number(actual.saldo))),
          },
        }),
      );
      actual = await json<ServicioE2E>(await jefe.get(`/api/v1/servicios/${s.id}`));
    };
    await pagar();
    for (const [desde, marca] of [
      ['pagado', 'salida'],
      ['en_agua', 'llegada'],
    ] as const) {
      if (actual.estado !== desde) continue;
      actual = await json<ServicioE2E>(
        await jefe.post(`/api/v1/servicios/${s.id}/${marca}`, {
          data: {
            version: actual.version,
            ...(marca === 'salida' && !actual.moto ? { moto_id: await motoLibre(jefe) } : {}),
          },
        }),
      );
    }
    await pagar();
  }
  const tanqueos = await json<{ datos: { id: string; estado: string }[] }>(
    await jefe.get('/api/v1/tanqueos?tamano=50'),
  );
  for (const t of tanqueos.datos.filter((x) => x.estado === 'pendiente'))
    await json(await adm.post(`/api/v1/tanqueos/${t.id}/aprobar`));
  for (;;) {
    const novedades = await json<{ datos: { id: string }[] }>(
      await adm.get('/api/v1/novedades?tamano=50&estado=reportada'),
    );
    if (novedades.datos.length === 0) break;
    for (const n of novedades.datos)
      await json(
        await adm.post(`/api/v1/novedades/${n.id}/resolver`, {
          data: { decision: 'aprobar', comentario: 'Revisada en la prueba sin conexión' },
        }),
      );
  }
}

async function motoLibre(api: APIRequestContext): Promise<string> {
  const { motos } = await estadoJornada(api);
  const libre = motos.find((m) => m.estado === 'disponible' && m.codigo !== 'CEL');
  expect(libre, 'Se necesita una moto disponible').toBeDefined();
  return libre!.moto_id;
}

/** Anota el horómetro del cierre, con foto, de las motos que no lo tengan. */
export async function anotarHorometros(): Promise<void> {
  const jefe = await apiComo('JP');
  const { jornada, motos } = await estadoJornada(jefe);
  for (const [i, m] of motos.filter((x) => !x.horometro?.final).entries()) {
    // Una foto distinta por moto: el final del archivo no afecta la imagen.
    const foto = Buffer.concat([PNG_SOPORTE.buffer, Buffer.from([i])]);
    const s = await json<{
      archivo_id: string;
      url_put: string;
      cabeceras: Record<string, string>;
    }>(
      await jefe.post('/api/v1/archivos/solicitud', {
        data: {
          tipo: 'foto_horometro',
          mime: 'image/png',
          tamano_bytes: foto.length,
          sha256: createHash('sha256').update(foto).digest('hex'),
        },
      }),
    );
    const subida = await fetch(s.url_put, { method: 'PUT', headers: s.cabeceras, body: foto });
    expect(subida.ok).toBe(true);
    await json(await jefe.post(`/api/v1/archivos/${s.archivo_id}/confirmar`));
    await json(
      await jefe.put(`/api/v1/jornadas/${jornada.id}/motos/${m.moto_id}/horometro`, {
        data: {
          momento: 'final',
          lectura: String(Number(m.horometro!.inicial) + 2),
          foto_id: s.archivo_id,
        },
      }),
    );
  }
}

/** Abre la oficina con la sesión del rol en un contexto nuevo. */
export async function oficina(browser: Browser, rol: RolE2E, ruta = '/admin'): Promise<Page> {
  const c = credenciales(rol)!;
  const page = await (await browser.newContext()).newPage();
  await page.goto(ruta);
  await page.getByLabel('Usuario').fill(c.usuario);
  await page.getByLabel('Contraseña', { exact: true }).fill(c.clave);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByRole('navigation', { name: 'Principal' })).toBeVisible();
  if (!page.url().endsWith(ruta)) await page.goto(ruta);
  return page;
}

/** Cliente de la API con la sesión del rol (para preparar datos y firmar desde «otro dispositivo»). */
export async function apiComo(rol: RolE2E): Promise<APIRequestContext> {
  const c = credenciales(rol)!;
  const anonimo = await request.newContext({ baseURL: BASE });
  const r = await anonimo.post('/api/v1/auth/ingresar', {
    data: { usuario: c.usuario, contrasena: c.clave },
  });
  expect(r.ok(), await r.text()).toBe(true);
  const { token_acceso } = (await r.json()) as { token_acceso: string };
  await anonimo.dispose();
  return request.newContext({
    baseURL: BASE,
    extraHTTPHeaders: { Authorization: `Bearer ${token_acceso}` },
  });
}

/** Lee el JSON de una respuesta exigiendo un estado 2xx. */
export async function json<T = Record<string, unknown>>(
  r: Awaited<ReturnType<APIRequestContext['get']>>,
): Promise<T> {
  expect(r.ok(), `${r.status()} ${await r.text()}`).toBe(true);
  return (r.status() === 204 ? null : await r.json()) as T;
}

/** Imagen PNG mínima para los soportes que exige el datáfono. */
export const PNG_SOPORTE = {
  name: 'soporte-datafono.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  ),
};

interface Verificacion {
  jornada: { id: string; version: number; estado: string };
  hash_resumen: string;
  bloqueantes: { codigo: string }[];
}

export async function verificacion(api: APIRequestContext, jornadaId: string) {
  return json<Verificacion>(await api.get(`/api/v1/jornadas/${jornadaId}/cierre/verificacion`));
}

/** Firma la etapa con la contraseña del rol y la huella vigente del resumen. */
export async function firmarEtapa(
  api: APIRequestContext,
  rol: RolE2E,
  jornadaId: string,
  etapa: 'revision_jefe' | 'conciliacion',
): Promise<void> {
  const v = await verificacion(api, jornadaId);
  await json(
    await api.post(`/api/v1/jornadas/${jornadaId}/cierre/firmas`, {
      data: {
        etapa,
        credencial: { contrasena: credenciales(rol)!.clave },
        hash_resumen: v.hash_resumen,
      },
    }),
  );
}
