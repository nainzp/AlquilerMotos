// Doble del generador de PDF: no abre un navegador; guarda el HTML y devuelve un PDF mínimo.
import type { GeneradorPdf } from '../../src/infra/pdf.js';

export class GeneradorPdfFalso implements GeneradorPdf {
  readonly paginas: string[] = [];

  async generar(html: string): Promise<Uint8Array> {
    this.paginas.push(html);
    return new TextEncoder().encode(`%PDF-1.7\n% prueba ${html.length}\n%%EOF`);
  }
}
