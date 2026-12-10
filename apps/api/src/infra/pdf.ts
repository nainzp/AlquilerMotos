// T138 · Generador de PDF (RF-045): imprime una página HTML con un navegador Chromium sin interfaz
// (playwright-core). Usa `PDF_NAVEGADOR` si se configuró; si no, el Chromium de Playwright y, si no
// está instalado, Chrome o Edge del equipo. El navegador se abre una vez y se reutiliza.
import { Logger, type OnModuleDestroy } from '@nestjs/common';
import { type Browser, chromium } from 'playwright-core';
import type { Configuracion } from '../config.js';

export const GENERADOR_PDF = Symbol('GENERADOR_PDF');

export interface GeneradorPdf {
  /** PDF tamaño carta a partir del HTML completo (estilos en línea, sin recursos externos). */
  generar(html: string, opciones?: { horizontal?: boolean }): Promise<Uint8Array>;
}

export class GeneradorChromium implements GeneradorPdf, OnModuleDestroy {
  private readonly log = new Logger(GeneradorChromium.name);
  private navegador: Promise<Browser> | null = null;

  constructor(private readonly ejecutable?: string) {}

  static desdeConfiguracion(config: Configuracion): GeneradorChromium {
    return new GeneradorChromium(config.PDF_NAVEGADOR || undefined);
  }

  private async abrir(): Promise<Browser> {
    if (this.ejecutable) return chromium.launch({ executablePath: this.ejecutable });
    let ultimo: unknown = null;
    for (const channel of [undefined, 'chrome', 'msedge'] as const) {
      try {
        return await chromium.launch(channel ? { channel } : {});
      } catch (error) {
        ultimo = error;
      }
    }
    throw ultimo;
  }

  private async obtener(): Promise<Browser> {
    this.navegador ??= this.abrir().catch((error: unknown) => {
      this.navegador = null;
      this.log.error({ err: error }, 'No se encontró un navegador para generar los PDF');
      throw error;
    });
    const b = await this.navegador;
    if (!b.isConnected()) {
      this.navegador = null;
      return this.obtener();
    }
    return b;
  }

  async generar(html: string, opciones: { horizontal?: boolean } = {}): Promise<Uint8Array> {
    const b = await this.obtener();
    const pagina = await b.newPage();
    try {
      await pagina.setContent(html, { waitUntil: 'load' });
      const pdf = await pagina.pdf({
        format: 'Letter',
        landscape: opciones.horizontal ?? false,
        printBackground: true,
        margin: { top: '12mm', bottom: '14mm', left: '10mm', right: '10mm' },
        displayHeaderFooter: true,
        headerTemplate: '<span></span>',
        footerTemplate:
          '<div style="font-size:8px;width:100%;text-align:center;color:#64748b">' +
          'Página <span class="pageNumber"></span> de <span class="totalPages"></span></div>',
      });
      return new Uint8Array(pdf);
    } finally {
      await pagina.close();
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (!this.navegador) return;
    const b = await this.navegador.catch(() => null);
    this.navegador = null;
    await b?.close();
  }
}
