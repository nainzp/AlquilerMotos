// O-20 · Empresa y marca: nombre y URL del logo en la PWA y validación del archivo antes de procesarlo.
import { describe, expect, it } from 'vitest';
import type { EmpresaRespuesta } from '@malibu/contratos';
import { NOMBRE_PREDETERMINADO, nombreEmpresa, urlLogo } from '../src/comun/empresa.js';
import { problemaArchivoLogo, TAMANO_MAXIMO_ORIGINAL } from '../src/oficina/configuracion/logo.js';

const empresa = (cambios: Partial<EmpresaRespuesta> = {}): EmpresaRespuesta => ({
  nombre_comercial: 'Sky Náutica',
  eslogan: '',
  razon_social: '',
  nit: '',
  direccion: '',
  telefono: '',
  correo: '',
  contacto_datos: '',
  version: 3,
  logo_version: 2,
  tiene_logo: true,
  actualizado_en: '2026-12-19T15:00:00.000-05:00',
  ...cambios,
});

describe('marca de la empresa en la PWA', () => {
  it('usa el nombre comercial y, sin datos, el nombre con que se entregó el sistema', () => {
    expect(nombreEmpresa(empresa())).toBe('Sky Náutica');
    expect(nombreEmpresa(undefined)).toBe(NOMBRE_PREDETERMINADO);
  });

  it('pide el logo con su versión para que la caché cambie con cada logo', () => {
    expect(urlLogo(empresa())).toBe('/api/v1/empresa/logo?v=2');
    expect(urlLogo(empresa({ tiene_logo: false }))).toBeNull();
    expect(urlLogo(undefined)).toBeNull();
  });
});

describe('archivo del logo', () => {
  it('acepta PNG, JPEG y WebP de hasta 5 MB', () => {
    for (const type of ['image/png', 'image/jpeg', 'image/webp']) {
      expect(problemaArchivoLogo({ type, size: 1000 })).toBeNull();
    }
  });

  it('rechaza SVG y otros tipos, y los archivos demasiado grandes', () => {
    expect(problemaArchivoLogo({ type: 'image/svg+xml', size: 100 })).toMatch(/PNG, JPEG o WebP/);
    expect(problemaArchivoLogo({ type: 'application/pdf', size: 100 })).toMatch(/PNG/);
    expect(problemaArchivoLogo({ type: 'image/png', size: TAMANO_MAXIMO_ORIGINAL + 1 })).toMatch(
      /5 MB/,
    );
  });
});

describe('consultas de la sesión', () => {
  it('al salir se borran todas menos las de la empresa', async () => {
    const { QueryClient } = await import('@tanstack/react-query');
    const { olvidarConsultasDeSesion, CLAVE_EMPRESA } = await import('../src/comun/empresa.js');
    const consultas = new QueryClient();
    consultas.setQueryData(CLAVE_EMPRESA, empresa());
    consultas.setQueryData(['jornada', 'estado'], { algo: 1 });
    olvidarConsultasDeSesion(consultas);
    expect(consultas.getQueryData(CLAVE_EMPRESA)).toMatchObject({
      nombre_comercial: 'Sky Náutica',
    });
    expect(consultas.getQueryData(['jornada', 'estado'])).toBeUndefined();
  });
});
