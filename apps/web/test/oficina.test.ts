// T077 a T083 · Lógica pura de las pantallas de la historia 1: formularios y listados de la oficina,
// parámetros de O-16, cuerpo de usuarios de O-17, bloqueo por inactividad y PIN de la playa.
import { describe, expect, it, vi } from 'vitest';
import { ClaveParametro } from '@malibu/contratos';
import { ClienteApi, ErrorApi } from '../src/comun/api/cliente.js';
import { fijarSilencio, sonidoSilenciado } from '../src/comun/preferencias.js';
import { cuerpoUsuario } from '../src/oficina/administracion/Usuarios.js';
import {
  cambiados,
  consulta,
  diferencias,
  erroresDe,
  lista,
  manana,
  sinVacios,
} from '../src/oficina/comun/formularios.js';
import { mostrarValor, PARAMETROS, valorParaApi } from '../src/oficina/configuracion/parametros.js';
import { problemaPin } from '../src/playa/Mas.js';
import { bloqueoPlaya, debeBloquear, MS_BLOQUEO } from '../src/comun/sesion/bloqueo.js';
import { teclear } from '../src/playa/sesion/inactividad.js';
import { Reloj } from '../src/offline/reloj.js';

describe('formularios de la oficina', () => {
  it('reparte los errores de la API por campo y deja el resto como error general', () => {
    const datos = new ErrorApi(400, 'DATOS_INVALIDOS', 'Datos inválidos', [
      { campo: 'telefono', mensaje: 'Teléfono no válido' },
      { campo: 'telefono', mensaje: 'Repetido' },
    ]);
    expect(erroresDe(datos)).toEqual({ campos: { telefono: 'Teléfono no válido' }, general: null });
    const regla = new ErrorApi(422, 'DUENO_CON_MOTOS_ACTIVAS', 'Reasigne primero sus motos', [
      { campo: 'moto', mensaje: 'DEREK' },
    ]);
    expect(erroresDe(regla).general).toBe('Reasigne primero sus motos');
    expect(erroresDe(new Error('x'))).toEqual({
      campos: {},
      general: 'Error inesperado de la aplicación: x',
    });
  });

  it('convierte vacíos en null y envía solo lo que cambió', () => {
    expect(sinVacios({ a: '  hola ', b: '   ', c: 3 })).toEqual({ a: 'hola', b: null, c: 3 });
    expect(
      cambiados<Record<string, unknown>>({ a: 'x', b: null }, { a: 'x', b: 'y', c: null }),
    ).toEqual({ b: 'y' });
  });

  it('arma la consulta solo con los filtros que tienen valor', () => {
    expect(consulta({ pagina: 1, busqueda: '', estado: 'activos', dueno_id: null })).toBe(
      '?pagina=1&estado=activos',
    );
    expect(consulta({})).toBe('');
  });

  it('propone mañana como inicio de la vigencia', () => {
    expect(manana(new Date(2026, 11, 31, 10))).toBe('2027-01-01');
  });

  it('marca los campos que cambiaron en la auditoría, sin las marcas de tiempo', () => {
    const filas = diferencias(
      { telefono: '300', nombre: 'A', actualizado_en: 'x' },
      { telefono: '310', nombre: 'A', actualizado_en: 'y' },
    );
    expect(filas).toEqual([
      { campo: 'nombre', antes: 'A', despues: 'A', cambio: false },
      { campo: 'telefono', antes: '300', despues: '310', cambio: true },
    ]);
    expect(diferencias(null, { id: 1 })[0]).toMatchObject({ antes: null, cambio: true });
  });

  it('valida listas con el esquema del elemento', () => {
    const numero = { parse: (v: unknown) => Number(v) };
    expect(lista(numero).parse(['1', '2'])).toEqual([1, 2]);
    expect(() => lista(numero).parse({})).toThrow('Se esperaba una lista');
  });
});

describe('parámetros de O-16', () => {
  it('describe todas las claves configurables (los datos del responsable están en Empresa)', () => {
    expect(Object.keys(PARAMETROS).sort()).toEqual([...ClaveParametro.options].sort());
    expect(Object.keys(PARAMETROS)).toHaveLength(22);
  });

  it('convierte el valor escrito al tipo de la API', () => {
    expect(valorParaApi('empresa.porcentaje', ' 25,5 ')).toBe('25.5');
    expect(valorParaApi('motorista.retiene_ahorro', 'false')).toBe(false);
    expect(valorParaApi('alerta.minutos_previos', '3')).toBe(3);
    expect(valorParaApi('alerta.minutos_previos', 'tres')).toBe('tres');
    expect(valorParaApi('planillera.redondeo_hora', 'abajo')).toBe('abajo');
  });

  it('muestra el valor legible', () => {
    expect(mostrarValor('empresa.porcentaje', '20')).toBe('20 %');
    expect(mostrarValor('motorista.retiene_ahorro', true)).toBe('Sí');
    expect(mostrarValor('tarifa.repite_bloque_60', false)).toBe('No');
    expect(mostrarValor('gasolina.precio_fijo_galon', '17500')).toMatch(/^\$17.500$/);
    expect(mostrarValor('liquidacion.base_negativa', 'cargo_dueno')).toBe('La asume el dueño');
    expect(mostrarValor('reapertura.dias_maximos', 30)).toBe('30');
    expect(mostrarValor('otra.clave', 'x')).toBe('x');
  });
});

describe('usuarios de O-17', () => {
  const base = {
    usuario: 'ana.p',
    nombre_completo: 'Ana Pérez',
    rol: 'dueno',
    email: '',
    telefono: '',
    vinculo: 'd-1',
  };
  it('el vínculo va al dueño o al empleado según el rol; el usuario solo al crear', () => {
    expect(cuerpoUsuario(base, true)).toMatchObject({
      usuario: 'ana.p',
      dueno_id: 'd-1',
      empleado_id: null,
      email: null,
    });
    const motorista = cuerpoUsuario({ ...base, rol: 'motorista', vinculo: 'e-1' }, false);
    expect(motorista).toMatchObject({ dueno_id: null, empleado_id: 'e-1' });
    expect(motorista).not.toHaveProperty('usuario');
    expect(cuerpoUsuario({ ...base, rol: 'secretaria' }, false)).toMatchObject({
      dueno_id: null,
      empleado_id: null,
    });
  });
});

describe('playa: bloqueo y PIN', () => {
  it('bloquea a los 5 minutos sin actividad', () => {
    expect(debeBloquear(0, MS_BLOQUEO - 1)).toBe(false);
    expect(debeBloquear(0, MS_BLOQUEO)).toBe(true);
  });

  it('el bloqueo se guarda en el dispositivo y solo lo quita quien lo desbloquea', () => {
    const datos = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (c: string) => datos.get(c) ?? null,
      setItem: (c: string, v: string) => void datos.set(c, v),
      removeItem: (c: string) => void datos.delete(c),
    });
    // Sin uso de la playa no hay nada que bloquear (por ejemplo, un equipo de la oficina).
    expect(bloqueoPlaya.pendiente(MS_BLOQUEO)).toBe(false);

    bloqueoPlaya.anotar(1000);
    expect(bloqueoPlaya.pendiente(1000 + MS_BLOQUEO - 1)).toBe(false);
    // Cerrada más de 5 minutos, o con el reloj atrasado a propósito, abre bloqueada.
    expect(bloqueoPlaya.pendiente(1000 + MS_BLOQUEO)).toBe(true);
    expect(bloqueoPlaya.pendiente(1000 - MS_BLOQUEO)).toBe(true);

    bloqueoPlaya.bloquear(2000);
    bloqueoPlaya.anotar(3000);
    expect(bloqueoPlaya.pendiente(3000)).toBe(true);
    bloqueoPlaya.quitar();
    expect(bloqueoPlaya.pendiente(3000)).toBe(false);
    expect(bloqueoPlaya.ultima()).toBeNull();

    datos.set('malibu.bloqueo_playa', 'no es JSON');
    expect(bloqueoPlaya.pendiente(0)).toBe(false);
    vi.unstubAllGlobals();
  });

  it('el teclado admite hasta 6 dígitos y borra el último', () => {
    expect(teclear('12345', '6')).toBe('123456');
    expect(teclear('123456', '7')).toBe('123456');
    expect(teclear('12', 'borrar')).toBe('1');
    expect(teclear('12', 'x')).toBe('12');
  });

  it('rechaza PIN triviales, incompletos o que no coinciden', () => {
    expect(problemaPin('12345', '12345')).toBe('El PIN tiene 6 dígitos');
    expect(problemaPin('123456', '123456')).toMatch(/trivial/);
    expect(problemaPin('482915', '482916')).toBe('Los dos PIN no coinciden');
    expect(problemaPin('482915', '482915')).toBeNull();
  });

  it('recuerda el silencio del sonido en el dispositivo', () => {
    const datos = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (c: string) => datos.get(c) ?? null,
      setItem: (c: string, v: string) => void datos.set(c, v),
    });
    expect(sonidoSilenciado()).toBe(false);
    fijarSilencio(true);
    expect(sonidoSilenciado()).toBe(true);
    vi.unstubAllGlobals();
  });
});

describe('ClienteApi: PUT y descargas', () => {
  const reloj = new Reloj({ getItem: () => null, setItem: () => undefined }, () => 0);

  it('envía PUT y descarga un archivo con su nombre', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(
        new Response('xlsx', {
          status: 200,
          headers: { 'Content-Disposition': 'attachment; filename="motos-2026-12-09.xlsx"' },
        }),
      );
    const c = new ClienteApi({ fetch, reloj, dispositivoId: () => null });
    await c.put('/auth/pin', { pin: '1' });
    expect(fetch.mock.calls[0]![1].method).toBe('PUT');
    const { blob, nombre } = await c.descargar('/motos?formato=xlsx');
    expect(nombre).toBe('motos-2026-12-09.xlsx');
    expect(await blob.text()).toBe('xlsx');
  });

  it('una descarga negada lanza el error de la API', async () => {
    const fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ codigo: 'SIN_PERMISO', mensaje: 'No tiene permiso' }), {
        status: 403,
      }),
    );
    const c = new ClienteApi({ fetch, reloj, dispositivoId: () => null });
    await expect(c.descargar('/empleados?formato=xlsx')).rejects.toMatchObject({
      estado: 403,
      codigo: 'SIN_PERMISO',
    });
  });
});
