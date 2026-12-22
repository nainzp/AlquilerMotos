// O-20 · Datos de la empresa y logo (personalización). Una sola fila (`empresa`, id = 1) con control de
// versión: guardar con una versión vieja responde 409 para no pisar lo que otro administrador cambió.
// El logo se valida por su contenido (magic bytes), no por el tipo que declara el navegador.
import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { fileTypeFromBuffer } from 'file-type';
import type { Kysely } from 'kysely';
import {
  type DatosEmpresa,
  type EmpresaEntrada,
  type EmpresaRespuesta,
  type LogoEntrada,
  TAMANO_MAXIMO_LOGO,
  TIPOS_LOGO,
} from '@malibu/contratos';
import type { DB } from '../../bd/tipos.js';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { ErrorNegocio } from '../../comun/errores.js';
import type { UsuarioSesion } from '../../comun/sesion.js';

/** Nombre, eslogan y logo para los encabezados de los PDF y los libros de Excel. */
export interface MarcaEmpresa {
  nombre: string;
  eslogan: string;
  /** `data:image/...;base64,...` listo para un <img>, o null sin logo. */
  logo: string | null;
}

export interface ImagenLogo {
  mime: string;
  datos: Uint8Array;
  version: number;
}

/** Si la fila faltara (base sin migrar del todo), los documentos siguen saliendo con un nombre. */
const MARCA_POR_DEFECTO: MarcaEmpresa = { nombre: 'Malibú Sky', eslogan: '', logo: null };

const CAMPOS = [
  'nombre_comercial',
  'eslogan',
  'razon_social',
  'nit',
  'direccion',
  'telefono',
  'correo',
  'contacto_datos',
] as const satisfies readonly (keyof DatosEmpresa)[];

const NO_CONFIGURADA = () =>
  new ErrorNegocio(404, 'NO_ENCONTRADO', 'Los datos de la empresa no están configurados');

const VERSION_DESACTUALIZADA = () =>
  new ErrorNegocio(
    409,
    'VERSION_DESACTUALIZADA',
    'Otra persona cambió los datos de la empresa mientras editaba. Recargue y vuelva a intentar.',
  );

@Injectable()
export class EmpresaService {
  constructor(private readonly unidad: UnidadDeTrabajo) {}

  async obtener(bd: Kysely<DB> = this.unidad.bd): Promise<EmpresaRespuesta> {
    const fila = await bd
      .selectFrom('empresa')
      .select([...CAMPOS, 'version', 'logo_version', 'logo_sha256', 'actualizado_en'])
      .where('id', '=', 1)
      .executeTakeFirst();
    if (!fila) throw NO_CONFIGURADA();
    const { logo_sha256, actualizado_en, ...resto } = fila;
    return {
      ...resto,
      tiene_logo: logo_sha256 !== null,
      actualizado_en: new Date(actualizado_en).toISOString(),
    };
  }

  async guardar(usuario: UsuarioSesion, entrada: EmpresaEntrada): Promise<EmpresaRespuesta> {
    const { version, ...datos } = entrada;
    const r = await this.unidad.bd
      .updateTable('empresa')
      .set((eb) => ({
        ...datos,
        version: eb('version', '+', 1),
        actualizado_por: usuario.id,
      }))
      .where('id', '=', 1)
      .where('version', '=', version)
      .executeTakeFirst();
    if (r.numUpdatedRows === 0n) await this.explicarFallo();
    return this.obtener();
  }

  async cambiarLogo(usuario: UsuarioSesion, entrada: LogoEntrada): Promise<EmpresaRespuesta> {
    const datos = Buffer.from(entrada.datos, 'base64');
    if (datos.length === 0 || datos.length > TAMANO_MAXIMO_LOGO) {
      throw new ErrorNegocio(422, 'LOGO_NO_VALIDO', 'El logo debe pesar entre 1 byte y 512 KB', [
        { campo: 'datos', mensaje: 'Tamaño fuera del límite' },
      ]);
    }
    const real = await fileTypeFromBuffer(datos);
    if (
      !real ||
      real.mime !== entrada.mime ||
      !(TIPOS_LOGO as readonly string[]).includes(real.mime)
    ) {
      throw new ErrorNegocio(
        422,
        'LOGO_NO_VALIDO',
        'El archivo no es una imagen PNG, JPEG o WebP',
        [{ campo: 'datos', mensaje: 'El contenido no corresponde al tipo declarado' }],
      );
    }
    const sha = createHash('sha256').update(datos).digest('hex');
    await this.subirVersion(usuario, entrada.version, sha);
    await this.unidad.bd
      .insertInto('empresa_logo')
      .values({ id: 1, mime: real.mime, datos })
      .onConflict((oc) =>
        oc
          .column('id')
          .doUpdateSet({ mime: real.mime, datos, creado_en: new Date().toISOString() }),
      )
      .execute();
    return this.obtener();
  }

  async quitarLogo(usuario: UsuarioSesion, version: number): Promise<EmpresaRespuesta> {
    await this.subirVersion(usuario, version, null);
    await this.unidad.bd.deleteFrom('empresa_logo').where('id', '=', 1).execute();
    return this.obtener();
  }

  /** La imagen vigente, o null sin logo. */
  async logo(): Promise<ImagenLogo | null> {
    const fila = await this.unidad.bd
      .selectFrom('empresa_logo')
      .innerJoin('empresa', 'empresa.id', 'empresa_logo.id')
      .select(['empresa_logo.mime', 'empresa_logo.datos', 'empresa.logo_version'])
      .where('empresa_logo.id', '=', 1)
      .executeTakeFirst();
    return fila ? { mime: fila.mime, datos: fila.datos, version: fila.logo_version } : null;
  }

  /** Marca para los documentos. Con `bd` se lee de otra conexión (la de reportes). */
  async marca(bd: Kysely<DB> = this.unidad.bd): Promise<MarcaEmpresa> {
    const fila = await bd
      .selectFrom('empresa')
      .leftJoin('empresa_logo', 'empresa_logo.id', 'empresa.id')
      .select([
        'empresa.nombre_comercial',
        'empresa.eslogan',
        'empresa_logo.mime',
        'empresa_logo.datos',
      ])
      .where('empresa.id', '=', 1)
      .executeTakeFirst();
    if (!fila) return MARCA_POR_DEFECTO;
    return {
      nombre: fila.nombre_comercial,
      eslogan: fila.eslogan,
      logo:
        fila.mime && fila.datos
          ? `data:${fila.mime};base64,${Buffer.from(fila.datos).toString('base64')}`
          : null,
    };
  }

  private async subirVersion(
    usuario: UsuarioSesion,
    version: number,
    sha: string | null,
  ): Promise<void> {
    const r = await this.unidad.bd
      .updateTable('empresa')
      .set((eb) => ({
        logo_sha256: sha,
        logo_version: eb('logo_version', '+', 1),
        version: eb('version', '+', 1),
        actualizado_por: usuario.id,
      }))
      .where('id', '=', 1)
      .where('version', '=', version)
      .executeTakeFirst();
    if (r.numUpdatedRows === 0n) await this.explicarFallo();
  }

  private async explicarFallo(): Promise<never> {
    const existe = await this.unidad.bd
      .selectFrom('empresa')
      .select('id')
      .where('id', '=', 1)
      .executeTakeFirst();
    throw existe ? VERSION_DESACTUALIZADA() : NO_CONFIGURADA();
  }
}
