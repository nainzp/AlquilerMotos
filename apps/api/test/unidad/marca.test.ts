// O-20 · Marca de la empresa en el encabezado de los PDF: texto escapado y solo logos embebidos de los
// tipos permitidos (nada que haga salir al navegador que imprime).
import { describe, expect, it } from 'vitest';
import { htmlReporte } from '../../src/modulos/reportes/hojas.js';
import {
  bloqueMarca,
  documento,
  MARCA_PREDETERMINADA,
} from '../../src/modulos/reportes/plantillas/comun.js';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';

describe('bloque de marca de los PDF', () => {
  it('sin marca usa la predeterminada', () => {
    expect(bloqueMarca()).toContain(MARCA_PREDETERMINADA.nombre);
    expect(bloqueMarca()).not.toContain('<img');
  });

  it('escapa el nombre y el eslogan', () => {
    const html = bloqueMarca({ nombre: '<b>Sky</b>', eslogan: '"Mar" & sol', logo: null });
    expect(html).toContain('&lt;b&gt;Sky&lt;/b&gt;');
    expect(html).toContain('&quot;Mar&quot; &amp; sol');
  });

  it('incluye un logo embebido PNG, JPEG o WebP', () => {
    expect(bloqueMarca({ nombre: 'Sky', eslogan: '', logo: PNG })).toContain(`src="${PNG}"`);
  });

  it('descarta logos externos, SVG o con texto inyectado', () => {
    for (const logo of [
      'https://otro.sitio/logo.png',
      'data:image/svg+xml;base64,PHN2Zy8+',
      `${PNG}" onerror="alert(1)`,
    ]) {
      expect(bloqueMarca({ nombre: 'Sky', eslogan: '', logo })).not.toContain('<img');
    }
  });

  it('la política del documento solo admite imágenes embebidas', () => {
    expect(documento('x', '')).toContain('img-src data:;');
  });

  it('el reporte usa la marca de la empresa', () => {
    const html = htmlReporte(
      {
        titulo: 'Resumen',
        subtitulo: 'Hoy',
        preliminar: false,
        hojas: [],
        marca: { nombre: 'Sky Náutica', eslogan: 'Bahía', logo: PNG },
      },
      'America/Bogota',
    );
    expect(html).toContain('Sky Náutica');
    expect(html).toContain(`src="${PNG}"`);
    expect(html).not.toContain('Malibú Sky');
  });
});
