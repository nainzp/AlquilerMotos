// T045 · Matriz de permisos del SRS 3.3 como datos, guarda y alcance «propio».
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import type { Rol } from '@malibu/contratos';
import { esPropio, exigirAlcance, filtroPropio, SIN_VINCULO } from '../../src/comun/alcance.js';
import { enmascararCuenta } from '../../src/comun/enmascarar.js';
import {
  alcanceDe,
  interpretarCelda,
  METADATO_PERMISO,
  METADATO_PUBLICO,
  METADATO_SOLO_SESION,
  permisosDeRol,
} from '../../src/comun/permisos.js';
import { PermisosGuard } from '../../src/comun/permisos.guard.js';
import type { UsuarioSesion } from '../../src/comun/sesion.js';

const usuario = (rol: Rol, extra: Partial<UsuarioSesion> = {}): UsuarioSesion => ({
  id: 'u-1',
  rol,
  empleadoId: null,
  duenoId: null,
  sesionId: 's-1',
  ...extra,
});

describe('interpretarCelda', () => {
  it('«—» no da ningún permiso', () => {
    expect(interpretarCelda('—').size).toBe(0);
  });

  it('cada marca aplica a las letras desde la marca anterior', () => {
    expect(Object.fromEntries(interpretarCelda('C L (p) A (p)'))).toEqual({
      C: 'propio',
      L: 'propio',
      A: 'propio',
    });
    expect(Object.fromEntries(interpretarCelda('L A P (p)'))).toEqual({
      L: 'propio',
      A: 'propio',
      P: 'propio',
    });
    expect(Object.fromEntries(interpretarCelda('L (p) E (p)'))).toEqual({
      L: 'propio',
      E: 'propio',
    });
    expect(Object.fromEntries(interpretarCelda('L (tarifas)'))).toEqual({ L: 'tarifas' });
    expect(Object.fromEntries(interpretarCelda('C L A N E'))).toEqual({
      C: 'todo',
      L: 'todo',
      A: 'todo',
      N: 'todo',
      E: 'todo',
    });
  });
});

describe('matriz SRS 3.3', () => {
  it('casos representativos', () => {
    expect(alcanceDe('administrador', 'M19', 'P')).toBe('todo');
    expect(alcanceDe('secretaria', 'M19', 'P')).toBeNull();
    expect(alcanceDe('vendedor', 'M07', 'C')).toBe('propio');
    expect(alcanceDe('planillero', 'M01', 'L')).toBe('tarifas');
    expect(alcanceDe('dueno', 'M17', 'E')).toBe('propio');
    expect(alcanceDe('motorista', 'M02', 'L')).toBeNull();
  });

  it('los permisos efectivos omiten los módulos sin acceso', () => {
    const dueno = permisosDeRol('dueno');
    expect(dueno.M02).toBeUndefined();
    expect(dueno.M03).toEqual({ L: 'propio' });
    expect(Object.keys(permisosDeRol('administrador'))).toHaveLength(19);
  });
});

function contexto(req: Record<string, unknown>, metadatos: Record<string, unknown>, tipo = 'http') {
  const handler = () => undefined;
  for (const [clave, valor] of Object.entries(metadatos))
    Reflect.defineMetadata(clave, valor, handler);
  return {
    getType: () => tipo,
    getHandler: () => handler,
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => req }),
  } as never;
}

function bdFalsa() {
  const values = vi.fn().mockReturnValue({ execute: vi.fn().mockResolvedValue([]) });
  return { bd: { insertInto: vi.fn().mockReturnValue({ values }) }, values };
}

describe('PermisosGuard', () => {
  const peticion = (u: UsuarioSesion) => ({
    usuario: u,
    method: 'POST',
    originalUrl: '/api/v1/x',
    ip: '10.0.0.1',
    header: () => 'agente',
  });

  it('deja pasar lo público, lo de solo sesión y lo que no es HTTP', async () => {
    const { bd } = bdFalsa();
    const guarda = new PermisosGuard(new Reflector(), bd as never);
    expect(await guarda.canActivate(contexto({}, { [METADATO_PUBLICO]: true }))).toBe(true);
    expect(await guarda.canActivate(contexto({}, { [METADATO_SOLO_SESION]: true }))).toBe(true);
    expect(await guarda.canActivate(contexto({}, {}, 'ws'))).toBe(true);
  });

  it('fija el alcance cuando el rol tiene el permiso', async () => {
    const { bd } = bdFalsa();
    const req = peticion(usuario('vendedor'));
    const ok = await new PermisosGuard(new Reflector(), bd as never).canActivate(
      contexto(req, { [METADATO_PERMISO]: { modulo: 'M07', accion: 'C' } }),
    );
    expect(ok).toBe(true);
    expect(req).toMatchObject({ alcance: 'propio' });
  });

  it('niega con 403 SIN_PERMISO y registra acceso_denegado; sin permiso declarado también niega', async () => {
    for (const metadatos of [{ [METADATO_PERMISO]: { modulo: 'M19', accion: 'P' } }, {}]) {
      const { bd, values } = bdFalsa();
      const guarda = new PermisosGuard(new Reflector(), bd as never);
      await expect(
        guarda.canActivate(contexto(peticion(usuario('secretaria')), metadatos)),
      ).rejects.toMatchObject({
        estado: 403,
        codigo: 'SIN_PERMISO',
      });
      expect(values).toHaveBeenCalledWith(
        expect.objectContaining({ tipo: 'acceso_denegado', usuario_id: 'u-1' }),
      );
    }
  });
});

describe('alcance «propio»', () => {
  it('dueño: solo lo de su dueño', () => {
    const d = usuario('dueno', { duenoId: 'd-1' });
    expect(esPropio(d, { duenoId: 'd-1' })).toBe(true);
    expect(esPropio(d, { duenoId: 'd-2' })).toBe(false);
    expect(esPropio(usuario('dueno'), { duenoId: null })).toBe(false);
  });

  it('empleado: lo que creó o lo asignado a él', () => {
    const m = usuario('motorista', { empleadoId: 'e-1' });
    expect(esPropio(m, { usuarioId: 'u-1' })).toBe(true);
    expect(esPropio(m, { empleadoIds: [null, 'e-1'] })).toBe(true);
    expect(esPropio(m, { empleadoIds: ['e-2'] })).toBe(false);
    expect(esPropio(usuario('vendedor'), {})).toBe(false);
  });

  it('exigirAlcance lanza 403 FUERA_DE_ALCANCE solo con alcance propio', () => {
    const m = usuario('motorista', { empleadoId: 'e-1' });
    expect(() => exigirAlcance(m, 'todo', {})).not.toThrow();
    expect(() => exigirAlcance(m, 'propio', { empleadoIds: ['e-1'] })).not.toThrow();
    expect(() => exigirAlcance(m, 'propio', {})).toThrow(
      expect.objectContaining({ codigo: 'FUERA_DE_ALCANCE' }),
    );
  });

  it('filtroPropio elige la columna según el vínculo', () => {
    expect(filtroPropio(usuario('administrador'), 'todo')).toBeNull();
    expect(filtroPropio(usuario('dueno', { duenoId: 'd-1' }), 'propio')).toEqual({
      columna: 'dueno_id',
      valor: 'd-1',
    });
    expect(filtroPropio(usuario('dueno'), 'propio')).toEqual({
      columna: 'dueno_id',
      valor: SIN_VINCULO,
    });
    expect(filtroPropio(usuario('motorista', { empleadoId: 'e-1' }), 'propio')).toEqual({
      columna: 'empleado_id',
      valor: 'e-1',
    });
    expect(filtroPropio(usuario('secretaria'), 'propio')).toEqual({
      columna: 'usuario_id',
      valor: 'u-1',
    });
  });
});

describe('enmascararCuenta', () => {
  it('muestra la cuenta completa solo a ADM y SEC', () => {
    expect(enmascararCuenta('0123456789', 'administrador')).toBe('0123456789');
    expect(enmascararCuenta('0123456789', 'secretaria')).toBe('0123456789');
    expect(enmascararCuenta('0123456789', 'dueno')).toBe('••••6789');
    expect(enmascararCuenta(null, 'dueno')).toBeNull();
  });
});
