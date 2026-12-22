// T111 · Compresión de fotos en el dispositivo (RNF-22): lado mayor de 1.600 px, JPEG de calidad 0,8 y
// objetivo de 1 MB o menos. La re-codificación en un `canvas` descarta el EXIF, incluida la ubicación.
// Los PDF pasan sin cambios.

export const LADO_MAYOR = 1600;
export const CALIDAD = 0.8;
export const OBJETIVO_BYTES = 1_000_000;
/** Calidades que se prueban, en orden, hasta quedar por debajo del objetivo. */
export const CALIDADES = [CALIDAD, 0.7, 0.6, 0.5, 0.4] as const;

/** Medidas de destino: el lado mayor queda en `lado` como máximo, sin agrandar ni deformar. */
export function dimensionesDestino(
  ancho: number,
  alto: number,
  lado = LADO_MAYOR,
): { ancho: number; alto: number } {
  const mayor = Math.max(ancho, alto);
  if (mayor <= lado) return { ancho, alto };
  const escala = lado / mayor;
  return { ancho: Math.round(ancho * escala), alto: Math.round(alto * escala) };
}

/** Nombre con extensión .jpg («IMG_0001.HEIC» → «IMG_0001.jpg»). */
export function nombreJpeg(nombre: string): string {
  const base = nombre.replace(/\.[^./\\]+$/, '') || 'foto';
  return `${base.slice(0, 190)}.jpg`;
}

function aBlobJpeg(lienzo: HTMLCanvasElement, calidad: number): Promise<Blob> {
  return new Promise((resolver, rechazar) =>
    lienzo.toBlob(
      (blob) => (blob ? resolver(blob) : rechazar(new Error('No se pudo comprimir la foto'))),
      'image/jpeg',
      calidad,
    ),
  );
}

/** Devuelve la foto como JPEG comprimido y sin metadatos; un PDF se devuelve tal cual. */
export async function comprimirImagen(archivo: File): Promise<File> {
  if (!archivo.type.startsWith('image/')) return archivo;
  const imagen = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
  const lienzo = document.createElement('canvas');
  try {
    let { ancho, alto } = dimensionesDestino(imagen.width, imagen.height);
    let blob: Blob | null = null;
    // Un único canvas reutilizado por intento (evita picos de memoria en iOS Safari, PERF-10).
    for (let intento = 0; intento < 3; intento++) {
      lienzo.width = ancho;
      lienzo.height = alto;
      const ctx = lienzo.getContext('2d');
      if (!ctx) throw new Error('El dispositivo no permite procesar la foto');
      // Fondo blanco: un PNG con transparencia no queda negro al pasar a JPEG.
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, ancho, alto);
      ctx.drawImage(imagen, 0, 0, ancho, alto);
      for (const calidad of CALIDADES) {
        blob = await aBlobJpeg(lienzo, calidad);
        if (blob.size <= OBJETIVO_BYTES) break;
      }
      if (blob && blob.size <= OBJETIVO_BYTES) break;
      ancho = Math.round(ancho * 0.75);
      alto = Math.round(alto * 0.75);
    }
    return new File([blob!], nombreJpeg(archivo.name), { type: 'image/jpeg' });
  } finally {
    lienzo.width = 0;
    lienzo.height = 0;
    imagen.close();
  }
}

/** Huella SHA-256 en hexadecimal con WebCrypto. */
export async function sha256Hex(datos: ArrayBuffer): Promise<string> {
  const resumen = await crypto.subtle.digest('SHA-256', datos);
  return [...new Uint8Array(resumen)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
