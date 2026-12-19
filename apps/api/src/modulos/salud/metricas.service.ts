// T174 · Métricas de latencia y errores por ruta (RNF-19) con prom-client. Cada aplicación tiene su
// propio registro (las pruebas levantan varias en el mismo proceso). La ruta se toma de la plantilla de
// Express (`/api/v1/servicios/:id`), nunca de la URL real, para no crear una serie por identificador.
import { Injectable } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { collectDefaultMetrics, Counter, Histogram, Registry } from 'prom-client';

@Injectable()
export class MetricasService {
  readonly registro = new Registry();

  private readonly duracion = new Histogram({
    name: 'malibu_http_peticiones_duracion_segundos',
    help: 'Duración de las peticiones HTTP por método, ruta y código',
    labelNames: ['metodo', 'ruta', 'codigo'] as const,
    // Las metas de RNF-01 (300 y 500 ms) caen en el límite de un cubo.
    buckets: [0.025, 0.05, 0.1, 0.2, 0.3, 0.5, 1, 2, 5, 10],
    registers: [this.registro],
  });

  private readonly errores = new Counter({
    name: 'malibu_http_peticiones_errores_total',
    help: 'Respuestas con error del servidor (5xx) por método, ruta y código',
    labelNames: ['metodo', 'ruta', 'codigo'] as const,
    registers: [this.registro],
  });

  constructor() {
    collectDefaultMetrics({ register: this.registro, prefix: 'malibu_' });
  }

  /** Middleware de Express: mide cada petición al terminar la respuesta. */
  medir() {
    return (req: Request, res: Response, siguiente: NextFunction) => {
      const inicio = process.hrtime.bigint();
      res.once('finish', () => {
        const segundos = Number(process.hrtime.bigint() - inicio) / 1e9;
        const plantilla = (req.route as { path?: unknown } | undefined)?.path;
        const ruta =
          // La ruta comodín de Nest (404) también cuenta como «sin_ruta».
          typeof plantilla === 'string' && !plantilla.includes('*')
            ? `${req.baseUrl ?? ''}${plantilla}`
            : 'sin_ruta';
        const etiquetas = { metodo: req.method, ruta, codigo: String(res.statusCode) };
        this.duracion.observe(etiquetas, segundos);
        if (res.statusCode >= 500) this.errores.inc(etiquetas);
      });
      siguiente();
    };
  }

  texto(): Promise<string> {
    return this.registro.metrics();
  }
}
