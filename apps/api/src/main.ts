import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { crearAplicacion } from './aplicacion.js';
import { leerConfiguracion } from './config.js';

/** En desarrollo, lee el .env de la raíz del monorepo; en producción las variables vienen del entorno. */
function cargarEnvDesarrollo(): void {
  if (process.env.NODE_ENV === 'production') return;
  const ruta = fileURLToPath(new URL('../../../.env', import.meta.url));
  if (existsSync(ruta)) process.loadEnvFile(ruta);
}

/** Arranque de la API con la configuración del entorno. */
async function arrancar(): Promise<void> {
  cargarEnvDesarrollo();
  const config = leerConfiguracion();
  const app = await crearAplicacion(config);
  await app.listen(config.PUERTO_API);
}

void arrancar();
