// T048 · Archivos (SRS 9.1, R-16, D-14): solicitud con URL PUT firmada de 10 min, confirmación que
// verifica existencia, tamaño, SHA-256 y magic bytes (si no coincide, borra el objeto y rechaza) y URL
// GET de 10 min solo para quien tiene acceso al registro dueño.
import { createHash, randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { fileTypeFromBuffer } from 'file-type';
import {
  TAMANO_MAXIMO_ARCHIVO,
  type ArchivoConfirmado,
  type SolicitudArchivoEntrada,
  type SolicitudArchivoRespuesta,
  type UrlArchivoRespuesta,
} from '@malibu/contratos';
import { BD, type BaseDatos } from '../../bd/conexion.js';
import { type ContextoAuditoria, UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { ErrorNegocio } from '../../comun/errores.js';
import { registrarEventoSeguridad } from '../../comun/permisos.guard.js';
import { type Accion, type Modulo, alcanceDe } from '../../comun/permisos.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { CONFIG, type Configuracion } from '../../config.js';
import { ALMACEN, type AlmacenObjetos } from '../../infra/almacen.js';

export const VIGENCIA_URL_SEGUNDOS = 10 * 60;

type TipoArchivo = SolicitudArchivoEntrada['tipo'];

/** Módulo de la matriz 3.3 al que pertenece el registro dueño de cada tipo de archivo. */
export const MODULO_DE_TIPO: Record<TipoArchivo, Modulo> = {
  foto_novedad: 'M12',
  // El horómetro lo anota quien abre la jornada (administrador o jefe de playa).
  foto_horometro: 'M06',
  recibo_tanqueo: 'M10',
  comprobante_pago: 'M08',
  soporte_gasto: 'M11',
  soporte_caja: 'M14',
  soporte_transferencia: 'M16',
  pdf_cierre: 'M15',
  pdf_dueno: 'M16',
};

/** Acción que permite subir cada tipo. Los PDF los genera solo el servidor. */
const ACCION_CARGA: Partial<Record<TipoArchivo, Accion>> = {
  foto_novedad: 'C',
  foto_horometro: 'C',
  recibo_tanqueo: 'C',
  comprobante_pago: 'C',
  soporte_gasto: 'C',
  soporte_caja: 'C',
  soporte_transferencia: 'A',
};

const EXTENSION: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

/**
 * Decide si un usuario con alcance «propio» puede ver un archivo de cierto tipo. Cada módulo de
 * negocio registra el suyo (por ejemplo, novedades: el dueño de la moto o quien la reportó).
 */
export type ResolverAcceso = (usuario: UsuarioSesion, archivoId: string) => Promise<boolean>;

const NO_ENCONTRADO = () => new ErrorNegocio(404, 'NO_ENCONTRADO', 'El archivo no existe');
const PREFIJO_PENDIENTE = 'pendientes/';
const ROLES_TRANSFERENCIA: ReadonlySet<UsuarioSesion['rol']> = new Set([
  'administrador',
  'secretaria',
]);

@Injectable()
export class ArchivosService {
  private readonly resolvers = new Map<TipoArchivo, ResolverAcceso>();

  constructor(
    private readonly unidad: UnidadDeTrabajo,
    @Inject(ALMACEN) private readonly almacen: AlmacenObjetos,
    @Inject(CONFIG) private readonly config: Configuracion,
    @Inject(BD) private readonly base: BaseDatos,
  ) {}

  registrarResolver(tipo: TipoArchivo, resolver: ResolverAcceso): void {
    this.resolvers.set(tipo, resolver);
  }

  private async negar(usuario: UsuarioSesion, detalle: Record<string, unknown>): Promise<never> {
    // Fuera de la transacción de la petición: el 403 la deshace y el evento debe quedar.
    await registrarEventoSeguridad(this.base, {
      tipo: 'acceso_denegado',
      usuarioId: usuario.id,
      detalle,
    });
    throw new ErrorNegocio(403, 'SIN_PERMISO', 'No tiene permiso para esta acción');
  }

  /** Ruta del objeto: {anio}/{mes}/{jornada}/{tipo}/{uuid}.{ext}, con el mes en la zona del negocio. */
  claveObjeto(
    id: string,
    tipo: TipoArchivo,
    mime: string,
    jornadaId: string | undefined,
    ahora = new Date(),
  ): string {
    const partes = new Intl.DateTimeFormat('en-CA', {
      timeZone: this.config.TZ_NEGOCIO,
      year: 'numeric',
      month: '2-digit',
    }).formatToParts(ahora);
    const anio = partes.find((p) => p.type === 'year')!.value;
    const mes = partes.find((p) => p.type === 'month')!.value;
    return `${anio}/${mes}/${jornadaId ?? 'sin-jornada'}/${tipo}/${id}.${EXTENSION[mime]}`;
  }

  async solicitar(
    usuario: UsuarioSesion,
    entrada: SolicitudArchivoEntrada,
  ): Promise<SolicitudArchivoRespuesta> {
    const accion = ACCION_CARGA[entrada.tipo];
    if (!accion) {
      throw new ErrorNegocio(422, 'TIPO_NO_PERMITIDO', 'Este tipo de archivo lo genera el Sistema');
    }
    if (entrada.tipo === 'soporte_transferencia' && !ROLES_TRANSFERENCIA.has(usuario.rol)) {
      await this.negar(usuario, { accion: 'solicitud_archivo', tipo: entrada.tipo });
    }
    if (!alcanceDe(usuario.rol, MODULO_DE_TIPO[entrada.tipo], accion)) {
      await this.negar(usuario, { accion: 'solicitud_archivo', tipo: entrada.tipo });
    }
    if (entrada.jornada_id) {
      const jornada = await this.unidad.bd
        .selectFrom('jornada')
        .select('id')
        .where('id', '=', entrada.jornada_id)
        .executeTakeFirst();
      if (!jornada) throw new ErrorNegocio(404, 'JORNADA_NO_ENCONTRADA', 'La jornada no existe');
    }

    const id = randomUUID();
    const clave = this.claveObjeto(id, entrada.tipo, entrada.mime, entrada.jornada_id);
    const claveTemporal = `${PREFIJO_PENDIENTE}${clave}`;
    await this.unidad.bd
      .insertInto('archivo')
      .values({
        id,
        tipo: entrada.tipo,
        clave_objeto: clave,
        nombre_original: entrada.nombre_original ?? null,
        mime: entrada.mime,
        tamano_bytes: entrada.tamano_bytes,
        sha256: entrada.sha256,
        subido_por: usuario.id,
        confirmado_en: null,
      })
      .execute();
    const { url, cabeceras } = await this.almacen.firmarCarga(
      claveTemporal,
      entrada.mime,
      VIGENCIA_URL_SEGUNDOS,
      entrada.tamano_bytes,
    );
    return {
      archivo_id: id,
      url_put: url,
      cabeceras,
      expira_en: new Date(Date.now() + VIGENCIA_URL_SEGUNDOS * 1000).toISOString(),
    };
  }

  private async buscar(id: string) {
    return this.unidad.bd
      .selectFrom('archivo')
      .select([
        'id',
        'tipo',
        'clave_objeto',
        'mime',
        'tamano_bytes',
        'sha256',
        'subido_por',
        'confirmado_en',
      ])
      .where('id', '=', id)
      .executeTakeFirst();
  }

  async confirmar(
    usuario: UsuarioSesion,
    id: string,
    auditoria: ContextoAuditoria = { usuarioId: usuario.id },
  ): Promise<ArchivoConfirmado> {
    const archivo = await this.buscar(id);
    // Solo quien lo solicitó lo confirma; a los demás no se les revela que existe.
    if (!archivo || archivo.subido_por !== usuario.id) throw NO_ENCONTRADO();

    let confirmadoEn = archivo.confirmado_en;
    if (!confirmadoEn) {
      const claveTemporal = `${PREFIJO_PENDIENTE}${archivo.clave_objeto}`;
      // Verificar con HeadObject ANTES de leer en memoria que no exceda el tope de 10 MiB (evita OOM DoS, SEG-06).
      const meta = await this.almacen.metadatos(claveTemporal);
      if (!meta) {
        throw new ErrorNegocio(422, 'ARCHIVO_NO_SUBIDO', 'El archivo todavía no se ha subido');
      }
      if (meta.tamanoBytes > TAMANO_MAXIMO_ARCHIVO) {
        await this.almacen.borrar(claveTemporal);
        throw new ErrorNegocio(
          422,
          'ARCHIVO_INVALIDO',
          'El archivo supera el tamaño máximo permitido',
          [{ campo: 'tamano_bytes', mensaje: 'El archivo supera el tamaño máximo permitido' }],
        );
      }
      const contenido = await this.almacen.leer(claveTemporal, TAMANO_MAXIMO_ARCHIVO);
      if (!contenido) {
        throw new ErrorNegocio(422, 'ARCHIVO_NO_SUBIDO', 'El archivo todavía no se ha subido');
      }
      const problemas: { campo: string; mensaje: string }[] = [];
      if (contenido.byteLength !== archivo.tamano_bytes) {
        problemas.push({
          campo: 'tamano_bytes',
          mensaje: 'El tamaño no coincide con el declarado',
        });
      }
      if (createHash('sha256').update(contenido).digest('hex') !== archivo.sha256) {
        problemas.push({ campo: 'sha256', mensaje: 'La huella SHA-256 no coincide' });
      }
      const real = await fileTypeFromBuffer(contenido);
      if (real?.mime !== archivo.mime) {
        problemas.push({ campo: 'mime', mensaje: 'El contenido no corresponde al tipo declarado' });
      }
      if (problemas.length > 0) {
        await this.almacen.borrar(claveTemporal);
        throw new ErrorNegocio(
          422,
          'ARCHIVO_INVALIDO',
          'El archivo no coincide con lo declarado',
          problemas,
        );
      }
      // Copia a la clave definitiva inmutable y elimina la temporal (cierra TOCTOU con url_put),
      // todo fuera de la transacción de base de datos (PERF-06).
      await this.almacen.copiar(claveTemporal, archivo.clave_objeto, archivo.mime);
      await this.almacen.borrar(claveTemporal).catch(() => undefined);
      const confirmarBd = async () => {
        const actual = await this.unidad.bd
          .selectFrom('archivo')
          .select('confirmado_en')
          .where('id', '=', id)
          .forUpdate()
          .executeTakeFirstOrThrow();
        if (actual.confirmado_en) return actual.confirmado_en;
        const fila = await this.unidad.bd
          .updateTable('archivo')
          .set({ confirmado_en: new Date() })
          .where('id', '=', id)
          .returning('confirmado_en')
          .executeTakeFirstOrThrow();
        return fila.confirmado_en!;
      };
      confirmadoEn = this.unidad.enTransaccion()
        ? await confirmarBd()
        : await this.unidad.ejecutar(auditoria, confirmarBd);
    }
    return {
      id: archivo.id,
      tipo: archivo.tipo,
      mime: archivo.mime as ArchivoConfirmado['mime'],
      tamano_bytes: archivo.tamano_bytes,
      sha256: archivo.sha256,
      confirmado_en: confirmadoEn.toISOString(),
    };
  }

  /** ¿Puede el usuario ver el archivo? Quien lo subió, quien lee todo el módulo o el resolver propio. */
  async puedeVer(
    usuario: UsuarioSesion,
    archivo: { id: string; tipo: TipoArchivo; subido_por: string | null },
  ) {
    if (archivo.subido_por === usuario.id) return true;
    const alcance = alcanceDe(usuario.rol, MODULO_DE_TIPO[archivo.tipo], 'L');
    if (alcance === 'todo') return true;
    const resolver = this.resolvers.get(archivo.tipo);
    return alcance === 'propio' && !!resolver && (await resolver(usuario, archivo.id));
  }

  async urlLectura(usuario: UsuarioSesion, id: string): Promise<UrlArchivoRespuesta> {
    const archivo = await this.buscar(id);
    if (!archivo?.confirmado_en) throw NO_ENCONTRADO();
    if (!(await this.puedeVer(usuario, archivo))) {
      await this.negar(usuario, { accion: 'leer_archivo', archivo_id: id, tipo: archivo.tipo });
    }
    const disposicion = archivo.mime.startsWith('image/') ? 'inline' : 'attachment';
    return {
      url_get: await this.almacen.firmarLectura(archivo.clave_objeto, VIGENCIA_URL_SEGUNDOS, {
        disposicion,
      }),
      expira_en: new Date(Date.now() + VIGENCIA_URL_SEGUNDOS * 1000).toISOString(),
    };
  }
}
