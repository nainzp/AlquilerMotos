// O-20 · Datos de la empresa y logo (personalización): los edita el administrador (M01 A) y los lee
// cualquiera, también sin sesión, porque la pantalla de ingreso muestra el nombre y el logo. Son datos
// públicos del negocio (los mismos que van en los PDF y en el aviso de privacidad de M-04).
import { z } from 'zod';
import { Instante } from './comunes.js';

/** Texto libre opcional: vacío si no se informa, sin saltos de línea ni caracteres de control. */
const TextoOpcional = (maximo: number) =>
  z
    .string()
    .trim()
    .max(maximo, `Máximo ${maximo} caracteres`)
    // eslint-disable-next-line no-control-regex
    .regex(/^[^\u0000-\u001f\u007f]*$/, 'Sin saltos de línea ni caracteres de control');

export const DatosEmpresa = z.strictObject({
  nombre_comercial: TextoOpcional(60).min(1, 'Escriba el nombre comercial'),
  eslogan: TextoOpcional(80),
  razon_social: TextoOpcional(120),
  nit: TextoOpcional(40).regex(/^[0-9A-Za-z .-]*$/, 'NIT con números, puntos o guion'),
  direccion: TextoOpcional(160),
  telefono: TextoOpcional(40).regex(/^[0-9 +()-]*$/, 'Teléfono con números, espacios, + o guion'),
  correo: z.union([z.literal(''), z.email('Correo con formato válido').max(120)]),
  contacto_datos: TextoOpcional(120),
});
export type DatosEmpresa = z.infer<typeof DatosEmpresa>;

/** `PUT /empresa`: los datos completos y la versión que se editó (rechaza si otro guardó antes). */
export const EmpresaEntrada = DatosEmpresa.extend({ version: z.number().int().positive() });
export type EmpresaEntrada = z.infer<typeof EmpresaEntrada>;

export const EmpresaRespuesta = DatosEmpresa.extend({
  version: z.number().int().positive(),
  /** Sube en cada cambio del logo: va en la URL de la imagen para que el navegador no use la anterior. */
  logo_version: z.number().int().min(0),
  tiene_logo: z.boolean(),
  actualizado_en: Instante,
});
export type EmpresaRespuesta = z.infer<typeof EmpresaRespuesta>;

/** PNG, JPEG o WebP. SVG no: puede llevar scripts y el logo se sirve sin sesión. */
export const TIPOS_LOGO = ['image/png', 'image/jpeg', 'image/webp'] as const;
export const TipoLogo = z.enum(TIPOS_LOGO);
export type TipoLogo = z.infer<typeof TipoLogo>;
/** Tamaño máximo del logo ya optimizado (512 KB); el navegador lo reduce antes de enviarlo. */
export const TAMANO_MAXIMO_LOGO = 512 * 1024;
/** Lado mayor con el que el navegador guarda el logo. */
export const LADO_MAXIMO_LOGO = 512;

/** `PUT /empresa/logo`: la imagen en base64 (sin el prefijo `data:`). */
export const LogoEntrada = z.strictObject({
  mime: TipoLogo,
  datos: z
    .string()
    .max(Math.ceil(TAMANO_MAXIMO_LOGO / 3) * 4, 'El logo pesa más de 512 KB')
    .regex(/^[A-Za-z0-9+/]+={0,2}$/, 'Imagen en base64 no válida'),
  version: z.number().int().positive(),
});
export type LogoEntrada = z.infer<typeof LogoEntrada>;

/** `DELETE /empresa/logo?version=n`. */
export const ConsultaQuitarLogo = z.object({ version: z.coerce.number().int().positive() });
export type ConsultaQuitarLogo = z.infer<typeof ConsultaQuitarLogo>;

/** Bytes de la imagen en `GET /empresa/logo`. */
export const ImagenLogo = z.custom<Uint8Array>(
  (v) => v instanceof Uint8Array && v.length > 0,
  'Se esperaba la imagen del logo',
);
