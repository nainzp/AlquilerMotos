// T174 · `GET /metricas` en formato de Prometheus (RNF-19). Protegido con un token propio del
// recolector (METRICAS_TOKEN, en `Authorization: Bearer`); sin token configurado, el endpoint no existe.
import { createHash, timingSafeEqual } from 'node:crypto';
import { Controller, Get, Header, Inject, Req } from '@nestjs/common';
import type { Request } from 'express';
import { TextoMetricas } from '@malibu/contratos';
import { CONFIG, type Configuracion } from '../../config.js';
import { ErrorNegocio } from '../../comun/errores.js';
import { Publico } from '../../comun/permisos.js';
import { Respuesta } from '../../comun/respuesta.decorator.js';
import { MetricasService } from './metricas.service.js';

const huella = (texto: string) => createHash('sha256').update(texto).digest();

@Controller('metricas')
export class MetricasController {
  constructor(
    private readonly metricas: MetricasService,
    @Inject(CONFIG) private readonly config: Configuracion,
  ) {}

  @Get()
  @Publico()
  @Header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  @Respuesta(TextoMetricas)
  async exportar(@Req() req: Request): Promise<string> {
    const esperado = this.config.METRICAS_TOKEN;
    if (!esperado) throw new ErrorNegocio(404, 'NO_ENCONTRADO', 'Recurso no encontrado');
    const recibido = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1] ?? '';
    if (!timingSafeEqual(huella(recibido), huella(esperado))) {
      throw new ErrorNegocio(401, 'NO_AUTENTICADO', 'Token de métricas inválido');
    }
    return this.metricas.texto();
  }
}
