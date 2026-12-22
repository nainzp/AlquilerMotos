// T138 · Generador de PDF (RF-045): imprime una página HTML con un navegador Chromium sin interfaz
// (playwright-core). Usa `PDF_NAVEGADOR` si se configuró; si no, el Chromium de Playwright y, si no
// está instalado, Chrome o Edge del equipo. Aísla cada impresión en un contexto efímero sin red ni JS,
// limita la concurrencia y cierra el navegador tras inactividad (PERF-02, SEG-11).
import { Logger, type OnModuleDestroy } from '@nestjs/common';
import { type Browser, chromium } from 'playwright-core';
import type { Configuracion } from '../config.js';

export const GENERADOR_PDF = Symbol('GENERADOR_PDF');

const MAX_CONCURRENTES = 2;
const TIMEOUT_CONTENIDO_MS = 25_000;
const INACTIVIDAD_CIERRE_MS = 5 * 60_000;
const ARGS_CHROMIUM = ['--disable-dev-shm-usage', '--disable-gpu', '--no-first-run'];

export interface GeneradorPdf {
  /** PDF tamaño carta a partir del HTML completo (estilos en línea, sin recursos externos). */
  generar(html: string, opciones?: { horizontal?: boolean }): Promise<Uint8Array>;
}

export class GeneradorChromium implements GeneradorPdf, OnModuleDestroy {
  private readonly log = new Logger(GeneradorChromium.name);
  private navegador: Promise<Browser> | null = null;
  private activas = 0;
  private readonly cola: (() => void)[] = [];
  private relojInactividad: NodeJS.Timeout | null = null;

  constructor(private readonly ejecutable?: string) {}

  static desdeConfiguracion(config: Configuracion): GeneradorChromium {
    return new GeneradorChromium(config.PDF_NAVEGADOR || undefined);
  }

  private async abrir(): Promise<Browser> {
    if (this.ejecutable) {
      return chromium.launch({ executablePath: this.ejecutable, args: ARGS_CHROMIUM });
    }
    let ultimo: unknown = null;
    for (const channel of [undefined, 'chrome', 'msedge'] as const) {
      try {
        return await chromium.launch(
          channel ? { channel, args: ARGS_CHROMIUM } : { args: ARGS_CHROMIUM },
        );
      } catch (error) {
        ultimo = error;
      }
    }
    throw ultimo;
  }

  private async obtener(reintento = false): Promise<Browser> {
    this.navegador ??= this.abrir().catch((error: unknown) => {
      this.navegador = null;
      this.log.error({ err: error }, 'No se encontró un navegador para generar los PDF');
      throw error;
    });
    const b = await this.navegador;
    if (!b.isConnected()) {
      this.navegador = null;
      if (reintento) throw new Error('El navegador Chromium se desconectó repetidamente');
      return this.obtener(true);
    }
    return b;
  }

  private adquirir(): Promise<void> {
    if (this.relojInactividad) {
      clearTimeout(this.relojInactividad);
      this.relojInactividad = null;
    }
    if (this.activas < MAX_CONCURRENTES) {
      this.activas += 1;
      return Promise.resolve();
    }
    return new Promise<void>((resolver) => {
      this.cola.push(() => {
        this.activas += 1;
        resolver();
      });
    });
  }

  private liberar(): void {
    this.activas -= 1;
    const siguiente = this.cola.shift();
    if (siguiente) {
      siguiente();
      return;
    }
    if (this.activas === 0 && this.navegador) {
      this.relojInactividad = setTimeout(() => {
        if (this.activas === 0) void this.cerrarNavegador();
      }, INACTIVIDAD_CIERRE_MS);
      this.relojInactividad.unref();
    }
  }

  private async cerrarNavegador(): Promise<void> {
    if (this.relojInactividad) {
      clearTimeout(this.relojInactividad);
      this.relojInactividad = null;
    }
    if (!this.navegador) return;
    const promesa = this.navegador;
    this.navegador = null;
    const b = await promesa.catch(() => null);
    await b?.close().catch(() => undefined);
  }

  async generar(html: string, opciones: { horizontal?: boolean } = {}): Promise<Uint8Array> {
    await this.adquirir();
    try {
      const b = await this.obtener();
      const contexto = await b.newContext({ javaScriptEnabled: false, offline: true });
      try {
        await contexto.route('**/*', (ruta) => ruta.abort());
        const pagina = await contexto.newPage();
        pagina.setDefaultTimeout(TIMEOUT_CONTENIDO_MS);
        await pagina.setContent(html, { waitUntil: 'load', timeout: TIMEOUT_CONTENIDO_MS });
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
        await contexto.close().catch(() => undefined);
      }
    } finally {
      this.liberar();
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.cerrarNavegador();
  }
}
