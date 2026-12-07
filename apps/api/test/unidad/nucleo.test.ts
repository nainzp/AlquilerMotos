// Configuración, reintentos SERIALIZABLE, límites y vida de las sesiones.
import { describe, expect, it, vi } from 'vitest';
import { conReintentoSerializable, contextoDePeticion } from '../../src/bd/unidad-trabajo.js';
import { opcionesLimites } from '../../src/comun/limites.js';
import { leerConfiguracion } from '../../src/config.js';
import { hashToken, vidaSesionMs } from '../../src/modulos/auth/tokens.service.js';

const BASE = { DATABASE_URL: 'postgres://x', JWT_CLAVE: 'k'.repeat(32) };

describe('leerConfiguracion', () => {
  it('aplica los valores por defecto', () => {
    const c = leerConfiguracion(BASE);
    expect(c).toMatchObject({
      PUERTO_API: 3000,
      TZ_NEGOCIO: 'America/Bogota',
      LIMITE_INGRESO_MIN: 10,
      LIMITE_API_MIN: 300,
    });
  });

  it('rechaza una clave JWT corta sin mostrar su valor', () => {
    expect(() => leerConfiguracion({ ...BASE, JWT_CLAVE: 'corta' })).toThrow(/JWT_CLAVE/);
    expect(() => leerConfiguracion({ ...BASE, JWT_CLAVE: 'corta' })).not.toThrow(/corta/);
  });
});

describe('conReintentoSerializable', () => {
  it('reintenta los fallos de serialización hasta el máximo', async () => {
    const fallo = Object.assign(new Error('serialización'), { code: '40001' });
    const fn = vi.fn().mockRejectedValueOnce(fallo).mockResolvedValueOnce('ok');
    await expect(conReintentoSerializable(fn)).resolves.toBe('ok');
    const siempre = vi.fn().mockRejectedValue(fallo);
    await expect(conReintentoSerializable(siempre, 3)).rejects.toBe(fallo);
    expect(siempre).toHaveBeenCalledTimes(3);
  });

  it('no reintenta otros errores', async () => {
    const fn = vi.fn().mockRejectedValue(new Error('otro'));
    await expect(conReintentoSerializable(fn)).rejects.toThrow('otro');
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('contextoDePeticion', () => {
  it('toma usuario, dispositivo válido, IP y motivo', () => {
    const disp = '0190f2a0-0000-7000-8000-000000000001';
    const req = {
      usuario: { id: 'u-1' },
      ip: '10.0.0.9',
      body: { motivo: 'Corrección autorizada' },
      header: (n: string) => (n === 'x-dispositivo-id' ? disp : undefined),
    };
    expect(contextoDePeticion(req as never)).toEqual({
      usuarioId: 'u-1',
      dispositivoId: disp,
      ip: '10.0.0.9',
      motivo: 'Corrección autorizada',
    });
    const otro = { body: undefined, header: () => 'no-es-uuid' };
    expect(contextoDePeticion(otro as never)).toEqual({
      usuarioId: null,
      dispositivoId: null,
      ip: null,
      motivo: null,
    });
  });
});

describe('límites', () => {
  it('el de ingreso cuenta por IP y el general por usuario', async () => {
    const opciones = opcionesLimites(leerConfiguracion(BASE));
    const [ingreso, api] = (
      opciones as unknown as { throttlers: { getTracker: (r: unknown) => string; limit: number }[] }
    ).throttlers;
    expect(ingreso!.limit).toBe(10);
    expect(api!.limit).toBe(300);
    expect(ingreso!.getTracker({ ip: '1.2.3.4' })).toBe('1.2.3.4');
    expect(api!.getTracker({ usuario: { id: 'u-1' }, ip: '1.2.3.4' })).toBe('u:u-1');
    expect(api!.getTracker({ ip: '1.2.3.4' })).toBe('ip:1.2.3.4');
  });
});

describe('sesiones', () => {
  it('vida: 30 días dueño, 12 h playa, 8 h oficina', () => {
    const h = 3_600_000;
    expect(vidaSesionMs('dueno')).toBe(720 * h);
    expect(vidaSesionMs('motorista')).toBe(12 * h);
    expect(vidaSesionMs('secretaria')).toBe(8 * h);
  });

  it('el token se guarda como SHA-256 en hexadecimal', () => {
    expect(hashToken('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});
