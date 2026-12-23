// T058, T059, T061 · Experiencias por rol, menú filtrado por la matriz, paginación y versiones de
// eventos en tiempo real.
import { describe, expect, it, vi } from 'vitest';
import type { YoRespuesta } from '@malibu/contratos';
import { iniciales } from '../src/comun/componentes/Perfil.js';
import { paginasVisibles } from '../src/comun/componentes/Tabla.js';
import { permite } from '../src/comun/sesion/ContextoSesion.js';
import {
  destinoTrasIngreso,
  estadoDeIngreso,
  experienciaDeRol,
  puedeEntrar,
} from '../src/comun/sesion/experiencias.js';
import { CLAVE_JORNADA, RegistroVersiones, TiempoReal } from '../src/comun/tiempo-real.js';
import { entradaActiva, menuVisible } from '../src/oficina/menu.js';

describe('experiencias', () => {
  it('cada rol entra a la suya', () => {
    expect(experienciaDeRol('administrador')).toBe('admin');
    expect(experienciaDeRol('jefe_playa')).toBe('playa');
    expect(experienciaDeRol('dueno')).toBe('dueno');
    expect(puedeEntrar('motorista', 'admin')).toBe(false);
    expect(puedeEntrar('jefe_playa', 'admin')).toBe(true);
    expect(puedeEntrar('dueno', 'playa')).toBe(false);
  });

  it('tras ingresar vuelve a la ruta pedida solo si el rol entra a esa experiencia', () => {
    // El jefe de playa que abrió /admin vuelve a la oficina (React Router 7 no debe mandarlo a /playa).
    expect(destinoTrasIngreso({ id: 'u1', rol: 'jefe_playa' }, { desde: '/admin/cierre' })).toBe(
      '/admin/cierre',
    );
    expect(destinoTrasIngreso({ id: 'u1', rol: 'jefe_playa' }, null)).toBe('/playa');
    expect(destinoTrasIngreso({ id: 'u1', rol: 'motorista' }, { desde: '/admin' })).toBe('/playa');
    expect(destinoTrasIngreso({ id: 'u1', rol: 'dueno' }, { desde: '/dueno?x=1' })).toBe(
      '/dueno?x=1',
    );
    // Nada fuera de las tres experiencias (ni otro sitio, ni rutas parecidas).
    expect(
      destinoTrasIngreso({ id: 'u1', rol: 'administrador' }, { desde: '//otro.sitio/admin' }),
    ).toBe('/admin');
    expect(destinoTrasIngreso({ id: 'u1', rol: 'administrador' }, { desde: '/administrar' })).toBe(
      '/admin',
    );
  });

  it('no hereda la página que dejó abierta otro usuario', () => {
    const jefe = { id: 'jefe', rol: 'jefe_playa' } as const;
    // La secretaria salió de la oficina a propósito: no queda página pendiente para nadie.
    const salida = estadoDeIngreso({ anterior: 'secretaria', salio: true }, '/admin/caja');
    expect(salida).toBeNull();
    expect(destinoTrasIngreso(jefe, salida)).toBe('/playa');
    // La sesión venció: quien vuelve sigue donde iba; otro usuario entra a su vista de inicio.
    const vencida = (anterior: string) => estadoDeIngreso({ anterior }, '/admin/cierre');
    expect(destinoTrasIngreso(jefe, vencida('jefe'))).toBe('/admin/cierre');
    expect(destinoTrasIngreso(jefe, vencida('secretaria'))).toBe('/playa');
    // Un enlace abierto sin sesión previa se respeta.
    expect(destinoTrasIngreso(jefe, estadoDeIngreso({}, '/admin/cierre'))).toBe('/admin/cierre');
  });
});

describe('menú de la oficina', () => {
  const secretaria: Pick<YoRespuesta, 'rol' | 'permisos'> = {
    rol: 'secretaria',
    permisos: {
      M01: { L: 'todo' },
      M03: { L: 'todo' },
      M06: { L: 'todo' },
      M07: { L: 'todo' },
      M14: { C: 'todo', L: 'todo' },
      M17: { L: 'todo' },
    },
  };

  it('muestra solo las entradas de los módulos que el rol puede leer', () => {
    const menu = menuVisible(secretaria);
    const entradas = menu.flatMap((g) => g.entradas.map((e) => e.etiqueta));
    expect(entradas).toEqual([
      'Tablero',
      'Operación en vivo',
      'Servicios',
      'Caja',
      'Flota',
      'Reportes',
      'Jornadas',
      'Tarifas y parámetros',
      'Empresa y marca',
      'Contrato',
    ]);
    expect(
      menu.find((g) => g.titulo === 'Administración')?.entradas.map((e) => e.etiqueta),
    ).toEqual(['Tarifas y parámetros', 'Empresa y marca', 'Contrato']);
  });

  it('«Jornadas» es solo de ADM y SEC; un grupo vacío no aparece', () => {
    const jp = menuVisible({ rol: 'jefe_playa', permisos: { M17: { L: 'todo' } } });
    expect(jp.flatMap((g) => g.entradas.map((e) => e.etiqueta))).toEqual(['Tablero', 'Reportes']);
    expect(jp.map((g) => g.titulo)).toEqual(['Principal', 'Reportes']);
  });

  it('la entrada activa es la más específica', () => {
    expect(entradaActiva('/admin')?.entrada.etiqueta).toBe('Tablero');
    expect(entradaActiva('/admin/caja/arqueo')).toMatchObject({
      grupo: 'Caja y cierre',
      entrada: { etiqueta: 'Caja' },
    });
    expect(entradaActiva('/admin/otra')).toBeNull();
  });

  it('permite revisa cualquier alcance', () => {
    expect(permite({ M07: { C: 'propio' } }, 'M07', 'C')).toBe(true);
    expect(permite({ M07: { C: 'propio' } }, 'M07', 'N')).toBe(false);
    expect(permite({}, 'M19', 'P')).toBe(false);
  });
});

describe('componentes: utilidades', () => {
  it('paginasVisibles centra la página actual', () => {
    expect(paginasVisibles(1, 3)).toEqual([1, 2, 3]);
    expect(paginasVisibles(5, 10)).toEqual([3, 4, 5, 6, 7]);
    expect(paginasVisibles(10, 10)).toEqual([6, 7, 8, 9, 10]);
    expect(paginasVisibles(1, 0)).toEqual([1]);
  });

  it('iniciales del avatar', () => {
    expect(iniciales('Nain Zuñiga Pérez')).toBe('NP');
    expect(iniciales('admin')).toBe('A');
  });
});

describe('tiempo real', () => {
  it('descarta eventos con versión menor o igual a la conocida', () => {
    const r = new RegistroVersiones();
    expect(r.aceptar('servicio', { id: 's1', version: 2 })).toBe(true);
    expect(r.aceptar('servicio', { id: 's1', version: 2 })).toBe(false);
    expect(r.aceptar('servicio', { id: 's1', version: 1 })).toBe(false);
    expect(r.aceptar('servicio', { id: 's1', version: 3 })).toBe(true);
    expect(r.aceptar('servicio', { id: 's2', version: 1 })).toBe(true);
    expect(r.aceptar('caja', {})).toBe(true);
    r.conocer('jornada', 'j1', 5);
    expect(r.aceptar('jornada', { id: 'j1', version: 5 })).toBe(false);
  });

  function socketFalso() {
    const manejadores = new Map<string, ((...a: unknown[]) => void)[]>();
    return {
      connected: true,
      on: vi.fn(
        (ev: string, fn: (...a: unknown[]) => void) =>
          void manejadores.set(ev, [...(manejadores.get(ev) ?? []), fn]),
      ),
      off: vi.fn(),
      connect: vi.fn(),
      disconnect: vi.fn(),
      disparar: (ev: string, ...args: unknown[]) =>
        manejadores.get(ev)?.forEach((fn) => fn(...args)),
    };
  }

  it('al conectar invalida las consultas de la jornada y al vencer el token renueva y reconecta', async () => {
    const socket = socketFalso();
    const consultas = { invalidateQueries: vi.fn(async () => undefined) };
    const renovar = vi.fn(async () => true);
    const tr = new TiempoReal({
      obtenerToken: () => 't',
      renovar,
      consultas,
      crearSocket: () => socket as never,
    });
    tr.conectar();
    tr.conectar();
    expect(tr.conectado).toBe(true);
    socket.disparar('connect');
    expect(consultas.invalidateQueries).toHaveBeenCalledWith({ queryKey: CLAVE_JORNADA });

    socket.disparar('desconexion', { motivo: 'token_vencido' });
    await vi.waitFor(() => expect(socket.connect).toHaveBeenCalled());
    socket.disparar('desconexion', { motivo: 'no_autenticado' });
    expect(renovar).toHaveBeenCalledTimes(1);

    const recibidos: unknown[] = [];
    const dejar = tr.escuchar('servicio.actualizado', (c) => recibidos.push(c));
    socket.disparar('servicio.actualizado', { id: 's1', version: 1 });
    socket.disparar('servicio.actualizado', { id: 's1', version: 1 });
    expect(recibidos).toHaveLength(1);
    dejar();
    expect(socket.off).toHaveBeenCalled();
    tr.desconectar();
    expect(socket.disconnect).toHaveBeenCalled();
    expect(tr.conectado).toBe(false);
  });
});
