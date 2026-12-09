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
  try {
    await app.listen(config.PUERTO_API);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EADDRINUSE') {
      console.error(
        `El puerto ${config.PUERTO_API} ya lo usa otro programa. Ciérrelo o cambie PUERTO_API en el .env de la raíz (la web de desarrollo lo toma de ahí).`,
      );
      process.exit(1);
    }
    throw error;
  }
}

void arrancar();
