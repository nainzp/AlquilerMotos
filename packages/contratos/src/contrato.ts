// Contrato de alquiler con firma dibujada (pedido del cliente, 22-dic-2026): reemplaza el contrato de papel. Se
// diligencia y firma al registrar la venta; el tiempo total, el valor final y la hora de llegada los pone el
// servicio cuando se registra la devolución de la moto («contrato cerrado»).
import { z } from 'zod';
import { Instante, Monto, Uuid } from './comunes.js';

/** Recuadro de la firma, en unidades enteras: los trazos se guardan en este espacio, no en píxeles. */
export const LIENZO_FIRMA = { ancho: 600, alto: 200 } as const;
/** Puntos por firma: de sobra para una firma y poco peso en la cola sin conexión. */
export const MAXIMO_PUNTOS_FIRMA = 800;
export const MAXIMO_TRAZOS_FIRMA = 60;
/** Menos que esto es un toque accidental, no una firma. */
export const MINIMO_PUNTOS_FIRMA = 8;

const Coordenada = (maximo: number) => z.number().int().min(0).max(maximo);

/** Trazos `[x, y]` en el orden en que se dibujaron. Al ser números, no pueden traer contenido activo. */
export const Firma = z
  .array(
    z
      .array(z.tuple([Coordenada(LIENZO_FIRMA.ancho), Coordenada(LIENZO_FIRMA.alto)]))
      .min(1)
      .max(MAXIMO_PUNTOS_FIRMA),
  )
  .min(1, 'Falta la firma')
  .max(MAXIMO_TRAZOS_FIRMA, 'La firma tiene demasiados trazos')
  .superRefine((trazos, ctx) => {
    const puntos = trazos.reduce((t, x) => t + x.length, 0);
    if (puntos < MINIMO_PUNTOS_FIRMA) {
      ctx.addIssue({ code: 'custom', message: 'La firma está incompleta' });
    } else if (puntos > MAXIMO_PUNTOS_FIRMA) {
      ctx.addIssue({ code: 'custom', message: 'La firma tiene demasiados puntos' });
    }
  });
export type Firma = z.infer<typeof Firma>;

/** Texto de una línea, sin caracteres de control. */
const linea = (minimo: number, maximo: number, mensaje: string) =>
  z
    .string()
    .trim()
    .min(minimo, mensaje)
    .max(maximo, `Máximo ${maximo} caracteres`)
    // eslint-disable-next-line no-control-regex
    .regex(/^[^\u0000-\u001f\u007f]*$/, 'Sin saltos de línea');
const opcional = (maximo: number) => linea(0, maximo, '').default('');

export const TipoDocumentoContrato = z.enum(['CC', 'CE', 'PP', 'TI']);
export type TipoDocumentoContrato = z.infer<typeof TipoDocumentoContrato>;

/** Celular de cualquier país: los turistas no siempre tienen uno colombiano. */
const Celular = z
  .string()
  .trim()
  .regex(/^\+?[0-9 ]{7,19}$/, 'Celular de 7 a 19 dígitos');

const NumeroDocumento = z
  .string()
  .trim()
  .regex(/^[0-9A-Za-z-]{4,20}$/, 'Documento de 4 a 20 letras o números');

export const TitularContrato = z.strictObject({
  nombre: linea(3, 120, 'Nombre completo'),
  // Quien contrata es mayor de edad: no se acepta tarjeta de identidad.
  tipo_documento: TipoDocumentoContrato.exclude(['TI']),
  numero_documento: NumeroDocumento,
  expedido_en: opcional(80),
  celular: Celular,
  direccion: opcional(160),
  ciudad: opcional(80),
  hospedaje: opcional(120),
  firma: Firma,
});
export type TitularContrato = z.infer<typeof TitularContrato>;

export const MAYORIA_DE_EDAD = 18;

export const AcompananteContrato = z
  .strictObject({
    nombre: linea(3, 120, 'Nombre completo'),
    edad: z.number().int().min(0).max(120),
    tipo_documento: TipoDocumentoContrato,
    numero_documento: NumeroDocumento,
    expedido_en: opcional(80),
    celular: z.union([z.literal(''), Celular]).default(''),
    firma: Firma.nullable().default(null),
  })
  .refine((a) => a.edad < MAYORIA_DE_EDAD || a.firma !== null, {
    message: 'Falta la firma del acompañante',
    path: ['firma'],
  });
export type AcompananteContrato = z.infer<typeof AcompananteContrato>;

const ValorDron = Monto.refine((v) => !v.startsWith('-'), 'El valor no puede ser negativo');

export const ContratoEntrada = z
  .strictObject({
    /** Texto que se le mostró al cliente. */
    plantilla_id: z.number().int().positive(),
    titular: TitularContrato,
    acompanantes: z.array(AcompananteContrato).max(2, 'Hasta dos acompañantes').default([]),
    /** Motorista que acompaña al menor de edad; se puede dejar para la salida. */
    motorista_menor_id: Uuid.nullable().optional(),
    usa_dron: z.boolean(),
    valor_dron: ValorDron.default('0'),
    instrucciones_recibidas: z.boolean(),
    firmado_en: Instante,
  })
  .refine((c) => c.usa_dron === Number(c.valor_dron) > 0, {
    message: 'Indique el valor del dron, o marque que no se usa',
    path: ['valor_dron'],
  });
export type ContratoEntrada = z.output<typeof ContratoEntrada>;

/** ¿Hay un menor de edad entre los acompañantes? Debe ir con un motorista. */
export const llevaMenor = (acompanantes: readonly { edad: number }[]): boolean =>
  acompanantes.some((a) => a.edad < MAYORIA_DE_EDAD);

/** `PUT /servicios/{id}/contrato/acompanantes`: la lista completa, antes de registrar la llegada. */
export const CambioAcompanantes = z.strictObject({
  /** Versión del servicio que se estaba viendo. */
  version: z.number().int(),
  acompanantes: z.array(AcompananteContrato).max(2, 'Hasta dos acompañantes'),
  /** Motorista que acompaña al menor; si falta, queda el que tuviera. */
  motorista_menor_id: Uuid.nullable().optional(),
});
export type CambioAcompanantes = z.output<typeof CambioAcompanantes>;

export const PlantillaContrato = z.object({
  id: z.number().int(),
  titulo: z.string(),
  clausulas: z.string(),
  declaracion: z.string(),
  instrucciones: z.string(),
  creado_en: Instante,
});
export type PlantillaContrato = z.infer<typeof PlantillaContrato>;

/** Marca de lo que falta por completar en el texto (por ejemplo, el valor de una multa). */
export const POR_DEFINIR = /\[[^\]]+\]/;

const Parrafos = (maximo: number) =>
  z
    .string()
    .trim()
    .min(1, 'Escriba el texto')
    .max(maximo, `Máximo ${maximo} caracteres`)
    // Admite saltos de línea; nada más de control.
    // eslint-disable-next-line no-control-regex
    .regex(/^[^\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f]*$/, 'Hay caracteres no válidos');

/** `PUT /contrato/plantilla`: crea una versión nueva. `id` es la que se editó: si ya no rige, se rechaza. */
export const PlantillaEntrada = z.strictObject({
  id: z.number().int().positive(),
  titulo: linea(3, 120, 'Escriba el título'),
  clausulas: Parrafos(10_000),
  declaracion: Parrafos(5_000),
  instrucciones: Parrafos(1_000),
});
export type PlantillaEntrada = z.infer<typeof PlantillaEntrada>;

export const PersonaContrato = z.object({
  /** 0: quien contrata; 1 y 2: acompañantes. */
  orden: z.number().int(),
  /** Vacíos cuando los datos ya se anonimizaron (RNF-17). */
  nombre: z.string().nullable(),
  tipo_documento: TipoDocumentoContrato.nullable(),
  numero_documento: z.string().nullable(),
  expedido_en: z.string().nullable(),
  edad: z.number().int().nullable(),
  celular: z.string().nullable(),
  direccion: z.string().nullable(),
  ciudad: z.string().nullable(),
  hospedaje: z.string().nullable(),
  firma: z.array(z.array(z.tuple([z.number(), z.number()]))).nullable(),
});
export type PersonaContrato = z.infer<typeof PersonaContrato>;

/** `en_curso`: firmado, la moto no ha vuelto; `cerrado`: con llegada y tiempo total; `anulado`: venta anulada. */
export const EstadoContrato = z.enum(['en_curso', 'cerrado', 'anulado']);
export type EstadoContrato = z.infer<typeof EstadoContrato>;

/** `GET /servicios/{id}/contrato`. */
export const ContratoRespuesta = z.object({
  id: Uuid,
  numero: z.number().int(),
  estado: EstadoContrato,
  servicio_id: Uuid,
  plantilla: PlantillaContrato,
  personas: z.array(PersonaContrato),
  /** `null` mientras espera en la fila. */
  moto: z.string().nullable(),
  /** Moto con la que se firmó, si después se cambió. */
  moto_al_firmar: z.string().nullable(),
  motorista: z.string().nullable(),
  con_menor: z.boolean(),
  motorista_menor: z.string().nullable(),
  planillera: z.string().nullable(),
  minutos_iniciales: z.number().int(),
  valor_inicial: Monto,
  /** Contratados al final (con las ampliaciones) y exceso al devolver la moto. */
  minutos_contratados: z.number().int(),
  minutos_exceso: z.number().int(),
  /** Minutos de más que se decidió no cobrar. */
  minutos_exonerados: z.number().int().default(0),
  /** Cambios de moto durante el alquiler, en orden: «ESCORPION II → CELI». */
  cambios_moto: z.array(z.string()).default([]),
  /** Suma de los dos: «tiempo total» del contrato cerrado; `null` mientras la moto no vuelva. */
  minutos_totales: z.number().int().nullable(),
  valor_total: Monto,
  usa_dron: z.boolean(),
  valor_dron: Monto,
  instrucciones_recibidas: z.boolean(),
  medios_pago: z.array(z.object({ nombre: z.string(), valor: Monto, recargo: Monto })),
  salida_en: Instante.nullable(),
  llegada_en: Instante.nullable(),
  firmado_en: Instante,
  hash_contenido: z.string(),
  /** Última corrección de los acompañantes, con su propia huella; `null` si están como se firmaron. */
  acompanantes_cambiados: z
    .object({ en: Instante, por: z.string(), hash_contenido: z.string() })
    .nullable(),
});
export type ContratoRespuesta = z.infer<typeof ContratoRespuesta>;

/** Trazos de una firma como atributo `d` de un `<path>` de SVG. Solo números: seguro en HTML. */
export function trazosASvg(firma: readonly (readonly (readonly [number, number])[])[]): string {
  return firma
    .map((trazo) => {
      const [primero, ...resto] = trazo.map(([x, y]) => `${Math.round(x)} ${Math.round(y)}`);
      // Un punto suelto se dibuja como un trazo de longitud cero con extremo redondo.
      return `M${primero}${resto.length > 0 ? resto.map((p) => `L${p}`).join('') : `L${primero}`}`;
    })
    .join('');
}
