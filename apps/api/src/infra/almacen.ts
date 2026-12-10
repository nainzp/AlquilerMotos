// R-16 · Almacenamiento de objetos S3-compatible y privado. La API solo firma URL y verifica: los
// archivos no pasan por ella al subirse ni al descargarse. La interfaz permite un doble en las pruebas.
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { Configuracion } from '../config.js';

export const ALMACEN = Symbol('ALMACEN');

export interface AlmacenObjetos {
  /** URL `PUT` firmada y las cabeceras que el cliente debe enviar tal cual. */
  firmarCarga(
    clave: string,
    mime: string,
    segundos: number,
  ): Promise<{ url: string; cabeceras: Record<string, string> }>;
  /** URL `GET` firmada. */
  firmarLectura(clave: string, segundos: number): Promise<string>;
  /** Contenido del objeto, o `null` si no existe. */
  leer(clave: string): Promise<Uint8Array | null>;
  /** Guarda un objeto que genera la propia API (los PDF del cierre). */
  guardar(clave: string, mime: string, contenido: Uint8Array): Promise<void>;
  borrar(clave: string): Promise<void>;
}

function noExiste(error: unknown): boolean {
  const e = error as { name?: string; $metadata?: { httpStatusCode?: number } };
  return e.name === 'NoSuchKey' || e.name === 'NotFound' || e.$metadata?.httpStatusCode === 404;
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

  async firmarCarga(clave: string, mime: string, segundos: number) {
    const comando = new PutObjectCommand({ Bucket: this.bucket, Key: clave, ContentType: mime });
    const url = await getSignedUrl(this.cliente, comando, {
      expiresIn: segundos,
      signableHeaders: new Set(['content-type']),
    });
    return { url, cabeceras: { 'Content-Type': mime } };
  }

  firmarLectura(clave: string, segundos: number): Promise<string> {
    return getSignedUrl(this.cliente, new GetObjectCommand({ Bucket: this.bucket, Key: clave }), {
      expiresIn: segundos,
    });
  }

  async leer(clave: string): Promise<Uint8Array | null> {
    try {
      const r = await this.cliente.send(new GetObjectCommand({ Bucket: this.bucket, Key: clave }));
      return r.Body ? await r.Body.transformToByteArray() : new Uint8Array();
    } catch (error) {
      if (noExiste(error)) return null;
      throw error;
    }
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
