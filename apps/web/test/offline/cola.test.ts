// T145 · Cola sin conexión: cifrado AES-GCM, orden por registro, dependientes en espera, borrado solo tras
// `aplicada` o `duplicada`, y reintentos con espera de 1, 2, 4… hasta 60 s (contracts/sincronizacion.md §5).
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LoteSync, ResultadoOperacion, TipoOperacion } from '@malibu/contratos';
import { ErrorApi, SIN_RED } from '../../src/comun/api/cliente.js';
import { AlmacenEstado, BaseSinConexion } from '../../src/offline/bd.js';
import { Cifrador } from '../../src/offline/cifrado.js';
import { cercaDelLimite, Cola, esperaReintento, nuevoId } from '../../src/offline/cola.js';
import { AlmacenFotos } from '../../src/offline/fotos.js';
import { INTENTOS_PIN, PinSinConexion } from '../../src/offline/pin.js';
import { Sincronizador } from '../../src/offline/sincronizador.js';

const USUARIO = nuevoId();
let n = 0;
let bd: BaseSinConexion;
let cifrador: Cifrador;
let cola: Cola;

beforeEach(() => {
  bd = new BaseSinConexion(`prueba-${++n}`);
  cifrador = new Cifrador(bd);
  cola = new Cola(bd, cifrador);
});
afterEach(async () => {
  vi.useRealTimers();
  await bd.delete();
});

const encolar = async (
  tipo: TipoOperacion,
  entidadId: string,
  carga: Record<string, unknown> = {},
  extra: Partial<Parameters<Cola['encolar']>[0]> = {},
) => {
  const id = nuevoId();
  await cola.encolar({
    id,
    tipo,
    entidadId,
    carga,
    usuarioId: USUARIO,
    creadaEn: new Date('2026-12-16T15:00:00Z'),
    desfaseMs: 0,
    ...extra,
  });
  return id;
};

const bytes = (b: ArrayBuffer | Uint8Array) => Buffer.from(b as Uint8Array).toString('latin1');

describe('cifrado en el dispositivo', () => {
  it('la carga, el estado y las fotos no quedan legibles en IndexedDB', async () => {
    await encolar('servicio.crear', nuevoId(), { cliente_nombre: 'Persona Secreta' });
    await new AlmacenEstado(bd, cifrador).guardar('jornada', { dato: 'Persona Secreta' });
    const fotos = new AlmacenFotos(bd, cifrador, vi.fn());
    await fotos.guardar(
      new File(['Persona Secreta'], 'f.jpg', { type: 'image/jpeg' }),
      'foto_novedad',
    );

    const filas = [
      ...(await bd.cola.toArray()),
      ...(await bd.estado.toArray()),
      ...(await bd.archivos.toArray()),
    ];
    expect(filas).toHaveLength(3);
    for (const f of filas) {
      expect(bytes(f.datos as ArrayBuffer)).not.toContain('Secreta');
      expect(f.iv.byteLength).toBe(12);
    }
    expect((await cola.listar())[0]!.carga).toEqual({ cliente_nombre: 'Persona Secreta' });
  });

  it('la clave es AES-GCM y no se puede exportar', async () => {
    await encolar('gasto.crear', nuevoId());
    const { clave } = (await bd.claves.get('cola'))!;
    expect(clave.algorithm.name).toBe('AES-GCM');
    expect(clave.extractable).toBe(false);
    await expect(crypto.subtle.exportKey('raw', clave)).rejects.toThrow();
  });

  it('cada registro usa un vector distinto', async () => {
    await encolar('gasto.crear', nuevoId(), { valor: '1' });
    await encolar('gasto.crear', nuevoId(), { valor: '1' });
    const [a, b] = await bd.cola.toArray();
    expect(bytes(a!.iv)).not.toBe(bytes(b!.iv));
  });
});

/** Servidor de prueba: responde por operación y guarda los lotes recibidos. */
function montar(
  responder: (lote: LoteSync) => ResultadoOperacion[] | Promise<ResultadoOperacion[]>,
  extra: Partial<ConstructorParameters<typeof Sincronizador>[0]> = {},
) {
  const lotes: LoteSync[] = [];
  const enviarLatido = vi.fn(async () => undefined);
  const s = new Sincronizador({
    cola,
    fotos: new AlmacenFotos(bd, cifrador, vi.fn()),
    dispositivoId: () => '0193d2d0-0000-7000-8000-000000000001',
    versionApp: 'prueba',
    enviarLatido,
    enviarLote: async (lote) => {
      lotes.push(lote);
      return {
        servidor_en: new Date().toISOString(),
        resultados: await responder(lote),
      };
    },
    conExclusion: async (t) => {
      await t();
      return true;
    },
    ...extra,
  });
  return { s, lotes, enviarLatido };
}
const todas =
  (resultado: ResultadoOperacion['resultado'], resto: Partial<ResultadoOperacion> = {}) =>
  (lote: LoteSync): ResultadoOperacion[] =>
    lote.operaciones.map((o) => ({ id: o.id, resultado, ...resto }));

describe('envío de la cola', () => {
  it('envía en el orden en que se hicieron y borra al confirmar (aplicada o duplicada)', async () => {
    const servicio = nuevoId();
    const ids = [
      await encolar('servicio.crear', servicio),
      await encolar('pago.crear', servicio),
      await encolar('servicio.salida', servicio),
    ];
    const { s, lotes } = montar((l) =>
      l.operaciones.map((o, i) => ({ id: o.id, resultado: i === 0 ? 'duplicada' : 'aplicada' })),
    );
    s.iniciar();
    await vi.waitFor(async () => expect(await bd.cola.count()).toBe(0));
    expect(lotes.flatMap((l) => l.operaciones.map((o) => o.id))).toEqual(ids);
    s.detener();
  });

  it('parte la cola en lotes de 50', async () => {
    for (let i = 0; i < 120; i++) await encolar('gasto.crear', nuevoId());
    const { s, lotes } = montar(todas('aplicada'));
    s.iniciar();
    await vi.waitFor(async () => expect(await bd.cola.count()).toBe(0));
    expect(lotes.map((l) => l.operaciones.length)).toEqual([50, 50, 20]);
    s.detener();
  });

  it('un conflicto se queda en la cola, detiene lo que depende de él y deja seguir a lo demás', async () => {
    const servicio = nuevoId();
    const venta = await encolar('servicio.crear', servicio);
    const cobro = await encolar('pago.crear', servicio);
    const novedad = await encolar('novedad.crear', nuevoId(), { servicio_id: servicio });
    const gasto = await encolar('gasto.crear', nuevoId());
    await cola.registrar([
      {
        id: venta,
        resultado: 'conflicto',
        codigo: 'MOTO_NO_DISPONIBLE',
        mensaje: 'La moto ya salió',
        opciones: ['cambiar_moto', 'anular'],
      },
      { id: cobro, resultado: 'rechazada', codigo: 'OPERACION_PREVIA_FALLIDA' },
    ]);
    const { s, lotes } = montar(todas('aplicada'));
    s.iniciar();
    await vi.waitFor(async () => expect(await bd.cola.count()).toBe(3));
    expect(lotes.flatMap((l) => l.operaciones.map((o) => o.id))).toEqual([gasto]);

    const ops = await cola.listar();
    expect(ops.map((o) => [o.id, o.situacion, o.en_espera])).toEqual([
      [venta, 'conflicto', false],
      [cobro, 'pendiente', true],
      [novedad, 'pendiente', true],
    ]);
    expect(ops[0]).toMatchObject({ mensaje: 'La moto ya salió' });

    // Al cambiar la moto se vuelve a enviar con el mismo identificador, y detrás va lo que esperaba.
    const otra = nuevoId();
    await cola.resolver(venta, { moto_id: otra });
    await s.ahora();
    await vi.waitFor(async () => expect(await bd.cola.count()).toBe(0));
    expect(lotes[1]!.operaciones.map((o) => o.id)).toEqual([venta, cobro, novedad]);
    expect(lotes[1]!.operaciones[0]!.carga).toMatchObject({ moto_id: otra });
    s.detener();
  });

  it('descartar una venta se lleva su cobro, sus marcas y sus novedades', async () => {
    const servicio = nuevoId();
    const venta = await encolar('servicio.crear', servicio);
    await encolar('pago.crear', servicio);
    await encolar('servicio.salida', servicio);
    await encolar('novedad.crear', nuevoId(), { servicio_id: servicio });
    const ajeno = await encolar('gasto.crear', nuevoId());
    expect(await cola.descartar(venta)).toBe(4);
    expect((await cola.listar()).map((o) => o.id)).toEqual([ajeno]);
  });

  it('al reintentar sobre la versión del servidor corre también las marcas siguientes', async () => {
    const servicio = nuevoId();
    const salida = await encolar('servicio.salida', servicio, { version: 2 }, { versionPrevia: 2 });
    await encolar('servicio.llegada', servicio, { version: 3 }, { versionPrevia: 3 });
    await cola.registrar([
      { id: salida, resultado: 'conflicto', codigo: 'VERSION_DESACTUALIZADA' },
    ]);
    await cola.alinearVersion(salida, 4);
    const ops = await cola.listar();
    expect(ops.map((o) => [o.carga.version, o.version_previa, o.situacion])).toEqual([
      [4, 4, 'pendiente'],
      [5, 5, 'pendiente'],
    ]);
  });

  it('una operación que la API no admite no detiene a las demás', async () => {
    const mala = await encolar('gasto.crear', nuevoId(), { mala: true });
    const buena = await encolar('gasto.crear', nuevoId());
    const { s } = montar((l) => {
      if (l.operaciones.some((o) => o.carga.mala))
        throw new ErrorApi(400, 'VALIDACION', 'Datos no válidos');
      return todas('aplicada')(l);
    });
    s.iniciar();
    await vi.waitFor(async () => {
      const ops = await cola.listar();
      expect(ops.map((o) => [o.id, o.situacion])).toEqual([[mala, 'rechazada']]);
    });
    expect(await bd.cola.where('id').equals(buena).count()).toBe(0);
    s.detener();
  });

  it('sin señal conserva todo y reintenta a 1, 2 y 4 s; al volver envía de inmediato', async () => {
    await encolar('gasto.crear', nuevoId());
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    let conSenal = false;
    const { s, lotes } = montar((l) => {
      if (!conSenal) throw SIN_RED();
      return todas('aplicada')(l);
    });
    s.iniciar();
    const proximo = () => Math.round((s.instantanea().proximoEn! - Date.now()) / 1000);
    for (const [intentos, espera] of [
      [1, 1],
      [2, 2],
      [3, 4],
    ] as const) {
      await vi.waitFor(() => {
        expect(lotes).toHaveLength(intentos);
        expect(s.instantanea().proximoEn).not.toBeNull();
        expect(s.instantanea().enviando).toBe(false);
      });
      expect(proximo()).toBe(espera);
      expect(await bd.cola.count()).toBe(1);
      await vi.advanceTimersByTimeAsync(espera * 1000);
    }
    conSenal = true;
    await s.ahora();
    await vi.waitFor(async () => expect(await bd.cola.count()).toBe(0));
    s.detener();
  });

  it('la espera crece al doble y se queda en 60 s', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 20].map((i) => esperaReintento(i) / 1000)).toEqual([
      1, 2, 4, 8, 16, 32, 60, 60, 60,
    ]);
  });

  it('no insiste sin pausa con un lote que espera a otra operación', async () => {
    await encolar('gasto.crear', nuevoId());
    const { s, lotes } = montar(todas('rechazada', { codigo: 'OPERACION_PREVIA_FALLIDA' }));
    s.iniciar();
    await vi.waitFor(() => expect(s.instantanea().proximoEn).not.toBeNull());
    expect(lotes).toHaveLength(1);
    s.detener();
  });

  it('reporta los pendientes del dispositivo al arrancar y cuando cambian', async () => {
    await encolar('gasto.crear', nuevoId());
    const { s, enviarLatido } = montar(todas('aplicada'));
    s.iniciar();
    await vi.waitFor(() =>
      expect(enviarLatido).toHaveBeenLastCalledWith(expect.objectContaining({ pendientes: 0 })),
    );
    s.detener();
  });
});

describe('fotos', () => {
  it('se suben antes que la operación, una sola vez, y se borran al confirmarla', async () => {
    const subir = vi.fn(async () => 'a-servidor');
    const fotos = new AlmacenFotos(bd, cifrador, subir);
    const local = await fotos.guardar(
      new File(['foto'], 'r.jpg', { type: 'image/jpeg' }),
      'recibo_tanqueo',
    );
    await encolar('tanqueo.crear', nuevoId(), { recibo_id: local }, { archivos: [local] });
    let falla = true;
    const { s, lotes } = montar(
      (l) => {
        if (falla) throw SIN_RED();
        return todas('aplicada')(l);
      },
      { fotos },
    );
    s.iniciar();
    await vi.waitFor(() => expect(s.instantanea().proximoEn).not.toBeNull());
    expect(await bd.archivos.count()).toBe(1);
    falla = false;
    await s.ahora();
    await vi.waitFor(async () => expect(await bd.cola.count()).toBe(0));
    expect(subir).toHaveBeenCalledTimes(1);
    expect(lotes.at(-1)!.operaciones[0]).toMatchObject({
      archivos: ['a-servidor'],
      carga: { recibo_id: 'a-servidor' },
    });
    expect(await bd.archivos.count()).toBe(0);
    s.detener();
  });
});

describe('capacidad (RNF-21)', () => {
  it('suma el tamaño de las fotos y limpia las que nadie cita', async () => {
    const fotos = new AlmacenFotos(bd, cifrador, vi.fn());
    const foto = (b: string) => new File([b], 'f.jpg', { type: 'image/jpeg' });
    const citada = await fotos.guardar(foto('123'), 'foto_novedad');
    await fotos.guardar(foto('1234'), 'foto_novedad');
    await encolar('novedad.crear', nuevoId(), { archivos: [citada] }, { archivos: [citada] });
    expect((await cola.refrescar()).bytesFotos).toBe(7);
    await fotos.limpiarHuerfanas(Date.now() + 25 * 60 * 60_000);
    expect(await fotos.locales([citada, nuevoId()])).toEqual([citada]);
    expect((await cola.refrescar()).bytesFotos).toBe(3);
  });

  it('avisa desde el 80 % de 500 operaciones o 200 MB de fotos', () => {
    const ops = (cuantas: number) => Array.from({ length: cuantas }) as never[];
    expect(cercaDelLimite({ operaciones: ops(399), bytesFotos: 0 })).toBe(false);
    expect(cercaDelLimite({ operaciones: ops(400), bytesFotos: 0 })).toBe(true);
    expect(cercaDelLimite({ operaciones: [], bytesFotos: 160 * 1024 * 1024 })).toBe(true);
  });
});

describe('PIN sin señal', () => {
  it('solo desbloquea al mismo usuario y se anula tras cinco errores', async () => {
    const pin = new PinSinConexion(new AlmacenEstado(bd, cifrador), 1000);
    expect(await pin.verificar(USUARIO, '482913')).toEqual({ resultado: 'sin_verificador' });
    await pin.recordar(USUARIO, '482913');
    expect(await pin.verificar(nuevoId(), '482913')).toEqual({ resultado: 'sin_verificador' });
    expect(await pin.verificar(USUARIO, '111111')).toEqual({ resultado: 'incorrecto', quedan: 4 });
    expect(await pin.verificar(USUARIO, '482913')).toEqual({ resultado: 'correcto' });
    for (let i = 1; i < INTENTOS_PIN; i++) await pin.verificar(USUARIO, '111111');
    expect(await pin.verificar(USUARIO, '111111')).toEqual({ resultado: 'bloqueado' });
    expect(await pin.verificar(USUARIO, '482913')).toEqual({ resultado: 'bloqueado' });
  });
});
