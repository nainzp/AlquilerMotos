// R-16 · Almacenamiento de objetos S3-compatible y privado. La API solo firma URL y verifica: los
// archivos no pasan por ella al subirse ni al descargarse. La interfaz permite un doble en las pruebas.
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { Configuracion } from '../config.js';

export const ALMACEN = Symbol('ALMACEN');

export interface OpcionesLecturaUrl {
  disposicion?: 'inline' | 'attachment';
  nombreArchivo?: string;
}

export interface AlmacenObjetos {
  /** URL `PUT` firmada y las cabeceras que el cliente debe enviar tal cual. */
  firmarCarga(
    clave: string,
    mime: string,
    segundos: number,
    tamanoBytes?: number,
  ): Promise<{ url: string; cabeceras: Record<string, string> }>;
  /** URL `GET` firmada. */
  firmarLectura(clave: string, segundos: number, opciones?: OpcionesLecturaUrl): Promise<string>;
  /** Metadatos del objeto (`HeadObject`), o `null` si no existe. */
  metadatos(clave: string): Promise<{ tamanoBytes: number } | null>;
  /** Contenido del objeto (opcionalmente acotado en memoria), o `null` si no existe. */
  leer(clave: string, maxBytes?: number): Promise<Uint8Array | null>;
  /** Copia un objeto dentro del mismo bucket (de carga pendiente a clave definitiva inmutable). */
  copiar(origen: string, destino: string, mime: string): Promise<void>;
  /** Guarda un objeto que genera la propia API (los PDF del cierre). */
  guardar(clave: string, mime: string, contenido: Uint8Array): Promise<void>;
  borrar(clave: string): Promise<void>;
}

function noExiste(error: unknown): boolean {
  const e = error as { name?: string; $metadata?: { httpStatusCode?: number } };
  return e.name === 'NoSuchKey' || e.name === 'NotFound' || e.$metadata?.httpStatusCode === 404;
}

function sanitizarNombreDescarga(nombre: string): string {
  return nombre.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 120) || 'archivo';
}

export class AlmacenS3 implements AlmacenObjetos {
  constructor(
    private readonly cliente: S3Client,
    private readonly bucket: string,
  ) {}

  static desdeConfiguracion(config: Configuracion): AlmacenS3 {
    const cliente = new S3Client({
      region: config.S3_REGION,
      // Por defecto el SDK agrega a la URL firmada la suma CRC32 del cuerpo vacío; el servidor la
      // compara con el archivo que sube el cliente y rechaza la carga (BadDigest). La integridad
      // ya la verifica /archivos/{id}/confirmar con el SHA-256.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      ...(config.S3_ENDPOINT ? { endpoint: config.S3_ENDPOINT, forcePathStyle: true } : {}),
      ...(config.S3_ACCESO && config.S3_SECRETO
        ? { credentials: { accessKeyId: config.S3_ACCESO, secretAccessKey: config.S3_SECRETO } }
        : {}),
    });
    return new AlmacenS3(cliente, config.S3_BUCKET);
  }

  async firmarCarga(clave: string, mime: string, segundos: number, tamanoBytes?: number) {
    const comando = new PutObjectCommand({
      Bucket: this.bucket,
      Key: clave,
      ContentType: mime,
      ...(tamanoBytes !== undefined ? { ContentLength: tamanoBytes } : {}),
    });
    const signable = new Set(['content-type']);
    if (tamanoBytes !== undefined) signable.add('content-length');
    const url = await getSignedUrl(this.cliente, comando, {
      expiresIn: segundos,
      signableHeaders: signable,
    });
    return { url, cabeceras: { 'Content-Type': mime } };
  }

  firmarLectura(clave: string, segundos: number, opciones?: OpcionesLecturaUrl): Promise<string> {
    const disposicion = opciones?.disposicion ?? 'attachment';
    const nombre = opciones?.nombreArchivo ? sanitizarNombreDescarga(opciones.nombreArchivo) : null;
    const headerDisp = nombre ? `${disposicion}; filename="${nombre}"` : disposicion;
    return getSignedUrl(
      this.cliente,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: clave,
        ResponseContentDisposition: headerDisp,
      }),
      { expiresIn: segundos },
    );
  }

  async metadatos(clave: string): Promise<{ tamanoBytes: number } | null> {
    try {
      const r = await this.cliente.send(new HeadObjectCommand({ Bucket: this.bucket, Key: clave }));
      return { tamanoBytes: Number(r.ContentLength ?? 0) };
    } catch (error) {
      if (noExiste(error)) return null;
      throw error;
    }
  }

  async leer(clave: string, maxBytes?: number): Promise<Uint8Array | null> {
    try {
      const r = await this.cliente.send(new GetObjectCommand({ Bucket: this.bucket, Key: clave }));
      if (!r.Body) return new Uint8Array();
      if (maxBytes !== undefined && r.ContentLength !== undefined && r.ContentLength > maxBytes) {
        if ('destroy' in r.Body && typeof r.Body.destroy === 'function') r.Body.destroy();
        throw new Error(`El objeto supera el límite permitido (${maxBytes} bytes)`);
      }
      return await r.Body.transformToByteArray();
    } catch (error) {
      if (noExiste(error)) return null;
      throw error;
    }
  }

  async copiar(origen: string, destino: string, mime: string): Promise<void> {
    const fuente = `${this.bucket}/${origen.split('/').map(encodeURIComponent).join('/')}`;
    await this.cliente.send(
      new CopyObjectCommand({
        Bucket: this.bucket,
        Key: destino,
        CopySource: fuente,
        ContentType: mime,
        MetadataDirective: 'REPLACE',
      }),
    );
  }

  async guardar(clave: string, mime: string, contenido: Uint8Array): Promise<void> {
    await this.cliente.send(
      new PutObjectCommand({ Bucket: this.bucket, Key: clave, ContentType: mime, Body: contenido }),
    );
  }

  async borrar(clave: string): Promise<void> {
    await this.cliente.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: clave }));
  }
}
