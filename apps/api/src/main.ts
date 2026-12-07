import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

/** Arranque de la API. Seguridad, registros y límites se configuran en la fase 2 (T047). */
async function arrancar(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api/v1');
  const puerto = Number(process.env.PUERTO_API ?? 3000);
  await app.listen(puerto);
}

void arrancar();
