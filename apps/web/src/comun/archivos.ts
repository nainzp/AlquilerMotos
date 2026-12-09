// Carga de archivos (contracts/api-rest.md §10): pide la URL firmada, sube con PUT directo al bucket
// privado y confirma; la API verifica tamaño, SHA-256 y magic bytes. Devuelve el id del archivo.
import {
  ArchivoConfirmado,
  MimeArchivo,
  SolicitudArchivoRespuesta,
  TAMANO_MAXIMO_ARCHIVO,
} from '@malibu/contratos';
import { api } from './api/cliente.js';

export type TipoArchivo = 'foto_novedad' | 'recibo_tanqueo' | 'comprobante_pago';

const MIMES = MimeArchivo.options as readonly string[];

/** Problema del archivo antes de subirlo, o `null`. */
export function problemaArchivo(archivo: { type: string; size: number }): string | null {
  if (!MIMES.includes(archivo.type)) return 'Formato no admitido: use JPG, PNG, WebP o PDF';
  if (archivo.size > TAMANO_MAXIMO_ARCHIVO) return 'El archivo supera 10 MB';
  return null;
}

async function sha256(datos: ArrayBuffer): Promise<string> {
  const resumen = await crypto.subtle.digest('SHA-256', datos);
  return [...new Uint8Array(resumen)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function subirArchivo(
  archivo: File,
  tipo: TipoArchivo,
  jornadaId?: string,
): Promise<string> {
  const problema = problemaArchivo(archivo);
  if (problema) throw new Error(problema);
  const datos = await archivo.arrayBuffer();
  const solicitud = await api.post(
    '/archivos/solicitud',
    {
      tipo,
      mime: archivo.type,
      tamano_bytes: archivo.size,
      sha256: await sha256(datos),
      nombre_original: archivo.name.slice(0, 200) || undefined,
      jornada_id: jornadaId,
    },
    { esquema: SolicitudArchivoRespuesta },
  );
  const subida = await fetch(solicitud.url_put, {
    method: 'PUT',
    headers: solicitud.cabeceras,
    body: datos,
  });
  if (!subida.ok) throw new Error('No se pudo subir el archivo; intente de nuevo');
  const confirmado = await api.post(`/archivos/${solicitud.archivo_id}/confirmar`, undefined, {
    esquema: ArchivoConfirmado,
  });
  return confirmado.id;
}
