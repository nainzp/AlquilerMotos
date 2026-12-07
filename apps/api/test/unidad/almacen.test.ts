// R-16 · Almacenamiento S3: firmas sin red y manejo de objetos inexistentes.
import { describe, expect, it, vi } from 'vitest';
import { AlmacenS3 } from '../../src/infra/almacen.js';
import { leerConfiguracion } from '../../src/config.js';

const config = leerConfiguracion({
  DATABASE_URL: 'postgres://x',
  JWT_CLAVE: 'k'.repeat(32),
  S3_ENDPOINT: 'http://localhost:9000',
  S3_ACCESO: 'acceso',
  S3_SECRETO: 'secreto',
  S3_BUCKET: 'malibu-archivos',
});

describe('AlmacenS3', () => {
  it('firma un PUT con el Content-Type y un GET, ambos con vencimiento', async () => {
    const almacen = AlmacenS3.desdeConfiguracion(config);
    const carga = await almacen.firmarCarga('2026/12/x/foto_novedad/a.jpg', 'image/jpeg', 600);
    const url = new URL(carga.url);
    expect(url.pathname).toBe('/malibu-archivos/2026/12/x/foto_novedad/a.jpg');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('600');
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toContain('content-type');
    expect(carga.cabeceras).toEqual({ 'Content-Type': 'image/jpeg' });
    // Sin la suma de verificación del cuerpo vacío que el SDK agrega por defecto: el servidor S3
    // la compararía con el archivo real y rechazaría la subida (BadDigest).
    expect([...url.searchParams.keys()].filter((k) => /checksum/i.test(k))).toEqual([]);
    const lectura = new URL(await almacen.firmarLectura('2026/12/x/foto_novedad/a.jpg', 600));
    expect(lectura.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('leer devuelve el contenido, null si no existe y relanza otros errores; borrar envía el comando', async () => {
    const send = vi.fn();
    const almacen = new AlmacenS3({ send } as never, 'b');
    send.mockResolvedValueOnce({
      Body: { transformToByteArray: async () => new Uint8Array([1, 2]) },
    });
    expect(await almacen.leer('k')).toEqual(new Uint8Array([1, 2]));
    send.mockResolvedValueOnce({});
    expect(await almacen.leer('k')).toEqual(new Uint8Array());
    send.mockRejectedValueOnce(Object.assign(new Error('x'), { name: 'NoSuchKey' }));
    expect(await almacen.leer('k')).toBeNull();
    send.mockRejectedValueOnce(
      Object.assign(new Error('x'), { $metadata: { httpStatusCode: 404 } }),
    );
    expect(await almacen.leer('k')).toBeNull();
    send.mockRejectedValueOnce(new Error('red caída'));
    await expect(almacen.leer('k')).rejects.toThrow('red caída');
    send.mockResolvedValueOnce({});
    await almacen.borrar('k');
    expect(send).toHaveBeenLastCalledWith(
      expect.objectContaining({ input: { Bucket: 'b', Key: 'k' } }),
    );
  });

  it('sin endpoint ni credenciales usa la configuración por defecto de AWS', () => {
    const otra = leerConfiguracion({ DATABASE_URL: 'postgres://x', JWT_CLAVE: 'k'.repeat(32) });
    expect(AlmacenS3.desdeConfiguracion(otra)).toBeInstanceOf(AlmacenS3);
  });
});
