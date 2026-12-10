// T111 · Carga de archivos (contracts/api-rest.md §10, T048): comprime la foto en el dispositivo, pide la
// URL firmada, sube con PUT directo al bucket privado y confirma; la API verifica tamaño, SHA-256 y
// magic bytes. Devuelve el id del archivo.
import {
  ArchivoConfirmado,
  MimeArchivo,
  SolicitudArchivoRespuesta,
  TAMANO_MAXIMO_ARCHIVO,
} from '@malibu/contratos';
import { api } from '../api/cliente.js';
import { comprimirImagen, sha256Hex } from './comprimir.js';

export type TipoArchivo =
  'foto_novedad' | 'recibo_tanqueo' | 'comprobante_pago' | 'soporte_gasto' | 'soporte_caja';

const MIMES = MimeArchivo.options as readonly string[];

/** Problema del archivo antes de comprimirlo y subirlo (≤ 10 MB, RF-028), o `null`. */
export function problemaArchivo(archivo: { type: string; size: number }): string | null {
  if (!MIMES.includes(archivo.type)) return 'Formato no admitido: use JPG, PNG, WebP o PDF';
  if (archivo.size > TAMANO_MAXIMO_ARCHIVO) return 'El archivo supera 10 MB';
  return null;
}

export async function subirArchivo(
  original: File,
  tipo: TipoArchivo,
  jornadaId?: string,
): Promise<string> {
  const problema = problemaArchivo(original);
  if (problema) throw new Error(problema);
  const archivo = await comprimirImagen(original);
  const datos = await archivo.arrayBuffer();
  const solicitud = await api.post(
    '/archivos/solicitud',
    {
      tipo,
      mime: archivo.type,
      tamano_bytes: archivo.size,
      sha256: await sha256Hex(datos),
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
