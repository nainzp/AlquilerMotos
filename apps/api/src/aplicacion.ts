// T047 · Construye la aplicación Nest con su configuración de seguridad. La usan main.ts y las pruebas.
import type { INestApplication, INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { IoAdapter } from '@nestjs/platform-socket.io';
import type { Server, ServerOptions } from 'socket.io';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import type { Configuracion } from './config.js';
import type { OpcionesInfra } from './infra/infra.module.js';
import { MetricasService } from './modulos/salud/metricas.service.js';

export const PREFIJO_API = 'api/v1';

/** Socket.IO con CORS limitado al origen de la PWA (en producción es el mismo origen, R-19). */
class AdaptadorSocket extends IoAdapter {
  constructor(
    app: INestApplicationContext,
    private readonly origen: string,
  ) {
    super(app);
  }

  override createIOServer(puerto: number, opciones?: ServerOptions): Server {
    const conCors = {
      ...opciones,
      cors: { origin: this.origen, credentials: true },
    } as ServerOptions;
    return super.createIOServer(puerto, conCors) as Server;
  }
}

export async function crearAplicacion(
  config: Configuracion,
  opciones: OpcionesInfra = {},
): Promise<INestApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.con(config, opciones), {
    bufferLogs: true,
  });
  app.useWebSocketAdapter(new AdaptadorSocket(app, config.ORIGEN_APP));
  app.useLogger(app.get(Logger));
  app.setGlobalPrefix(PREFIJO_API);
  // La API corre detrás de Caddy (R-19): la IP real llega en X-Forwarded-For según CONFIAR_PROXY.
  const proxy = /^\d+$/.test(config.CONFIAR_PROXY)
    ? Number(config.CONFIAR_PROXY)
    : config.CONFIAR_PROXY;
  app.set('trust proxy', proxy);
  app.disable('x-powered-by');
  // Un lote de /sync trae hasta 50 operaciones con descripciones: 100 KB (por defecto) no alcanza.
  app.useBodyParser('json', { limit: '2mb' });
  // T174: latencia y errores por ruta (RNF-19), medidos desde que llega la petición.
  app.use(app.get(MetricasService).medir());
  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({ origin: config.ORIGEN_APP, credentials: true });
  app.enableShutdownHooks();
  return app;
}
