// Archivos que entrega la API con la sesión: guardarlos en el dispositivo o abrirlos en otra pestaña.
import { api } from './api/cliente.js';

export function guardarArchivo({ blob, nombre }: { blob: Blob; nombre: string }): void {
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Descarga un archivo de la API y lo guarda con el nombre que trae. */
export async function descargarArchivo(ruta: string): Promise<void> {
  guardarArchivo(await api.descargar(ruta.replace(/^\/api\/v1/, '')));
}

/** Descarga un PDF de la API y lo abre en otra pestaña (o lo descarga si el bloqueador impide abrirla). */
export async function abrirPdf(ruta: string): Promise<void> {
  const archivo = await api.descargar(ruta.replace(/^\/api\/v1/, ''));
  const url = URL.createObjectURL(archivo.blob);
  // Sin 'noopener' en las opciones: con él window.open devuelve siempre null y no se distingue un bloqueo
  // real. El vínculo con esta pestaña se corta a mano.
  const ventana = window.open(url, '_blank');
  if (ventana) ventana.opener = null;
  else {
    URL.revokeObjectURL(url);
    guardarArchivo(archivo);
    return;
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
