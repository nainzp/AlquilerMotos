// Archivos que entrega la API con la sesión: guardarlos en el dispositivo o abrirlos en otra pestaña.
import { api } from './api/cliente.js';

export function guardarArchivo({ blob, nombre }: { blob: Blob; nombre: string }): void {
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Descarga un archivo de la API y lo guarda con el nombre que trae. */
export async function descargarArchivo(ruta: string): Promise<void> {
  guardarArchivo(await api.descargar(ruta.replace(/^\/api\/v1/, '')));
}

/** Descarga un PDF de la API y lo abre en una pestaña nueva. */
export async function abrirPdf(ruta: string): Promise<void> {
  const { blob } = await api.descargar(ruta.replace(/^\/api\/v1/, ''));
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
