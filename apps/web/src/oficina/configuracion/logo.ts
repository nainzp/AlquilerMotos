// O-20 · Preparación del logo en el navegador antes de enviarlo: se re-codifica en un canvas (descarta
// metadatos y cualquier contenido extra del archivo), con el lado mayor en 512 px y sin agrandar. Se
// conserva la transparencia: PNG por defecto, WebP si así pesa menos o si el PNG supera el límite; un JPEG
// sigue siendo JPEG.
import { LADO_MAXIMO_LOGO, TAMANO_MAXIMO_LOGO, TIPOS_LOGO, type TipoLogo } from '@malibu/contratos';
import { dimensionesDestino } from '../../comun/imagenes/comprimir.js';

/** Tamaño máximo del archivo que se elige (antes de reducirlo). */
export const TAMANO_MAXIMO_ORIGINAL = 5 * 1024 * 1024;

export interface LogoPreparado {
  mime: TipoLogo;
  /** Base64 sin el prefijo `data:`. */
  datos: string;
  bytes: number;
  ancho: number;
  alto: number;
}

/** Problema del archivo elegido, o null si se puede procesar. */
export function problemaArchivoLogo(archivo: { type: string; size: number }): string | null {
  if (!(TIPOS_LOGO as readonly string[]).includes(archivo.type)) {
    return 'El logo debe ser una imagen PNG, JPEG o WebP.';
  }
  if (archivo.size > TAMANO_MAXIMO_ORIGINAL) return 'La imagen pesa más de 5 MB.';
  return null;
}

function aBlob(lienzo: HTMLCanvasElement, mime: TipoLogo, calidad?: number): Promise<Blob | null> {
  return new Promise((resolver) => lienzo.toBlob(resolver, mime, calidad));
}

function aBase64(blob: Blob): Promise<string> {
  return new Promise((resolver, rechazar) => {
    const lector = new FileReader();
    lector.onload = () => resolver(String(lector.result).replace(/^data:[^,]*,/, ''));
    lector.onerror = () => rechazar(new Error('No se pudo leer la imagen'));
    lector.readAsDataURL(blob);
  });
}

export async function prepararLogo(archivo: File): Promise<LogoPreparado> {
  const problema = problemaArchivoLogo(archivo);
  if (problema) throw new Error(problema);
  const imagen = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
  const lienzo = document.createElement('canvas');
  try {
    const { ancho, alto } = dimensionesDestino(imagen.width, imagen.height, LADO_MAXIMO_LOGO);
    lienzo.width = ancho;
    lienzo.height = alto;
    const ctx = lienzo.getContext('2d');
    if (!ctx) throw new Error('El navegador no permite procesar la imagen');
    ctx.drawImage(imagen, 0, 0, ancho, alto);

    const candidatos: Blob[] = [];
    if (archivo.type === 'image/jpeg') {
      const jpeg = await aBlob(lienzo, 'image/jpeg', 0.9);
      if (jpeg) candidatos.push(jpeg);
    } else {
      const png = await aBlob(lienzo, 'image/png');
      if (png) candidatos.push(png);
      const webp = await aBlob(lienzo, 'image/webp', 0.9);
      // Algunos navegadores no codifican WebP y devuelven PNG: solo cuenta si de verdad es WebP.
      if (webp?.type === 'image/webp') candidatos.push(webp);
    }
    const elegido = candidatos
      .filter((b) => b.size <= TAMANO_MAXIMO_LOGO)
      .sort((a, b) => a.size - b.size)[0];
    if (!elegido)
      throw new Error('El logo sigue pesando más de 512 KB; use una imagen más simple.');
    return {
      mime: elegido.type as TipoLogo,
      datos: await aBase64(elegido),
      bytes: elegido.size,
      ancho,
      alto,
    };
  } finally {
    lienzo.width = 0;
    lienzo.height = 0;
    imagen.close();
  }
}
