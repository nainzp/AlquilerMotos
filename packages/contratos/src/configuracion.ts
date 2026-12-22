// T067 · Configuración con vigencia: planes de tarifa, parámetros y tramos de la planillera
// (contracts/api-rest.md §3, RF-053 a RF-055, RN-21).
import { z } from 'zod';
import { FechaLocal, Monto } from './comunes.js';
import { ParametrosVigentes } from './snapshot.js';

const MontoPositivo = Monto.refine((v) => Number(v) > 0, 'El valor debe ser mayor que 0');
const MontoNoNegativo = Monto.refine((v) => !v.startsWith('-'), 'El valor no puede ser negativo');

/** Vigencia en días locales: [vigente_desde, vigente_hasta); `null` = indefinida. */
const Vigencia = {
  vigente_desde: FechaLocal,
  vigente_hasta: FechaLocal.nullable(),
  /** ¿Rige hoy? */
  vigente: z.boolean(),
};

// Planes (RF-053) -----------------------------------------------------------------------------

/** Crea un plan o una vigencia nueva de un plan existente (mismos minutos): no se edita el vigente. */
export const PlanEntrada = z.strictObject({
  nombre: z.string().trim().min(2).max(40),
  minutos: z.number().int().min(1, 'Minutos entre 1 y 480').max(480, 'Minutos entre 1 y 480'),
  valor: MontoPositivo,
  vigente_desde: FechaLocal,
});
export type PlanEntrada = z.infer<typeof PlanEntrada>;

export const PlanRespuesta = z.object({
  id: z.number().int(),
  nombre: z.string(),
  minutos: z.number().int(),
  valor: z.string(),
  activo: z.boolean(),
  ...Vigencia,
});
export type PlanRespuesta = z.infer<typeof PlanRespuesta>;

export const ConsultaPlanes = z.object({
  /** `vigentes`: los que rigen hoy o empiezan después; `todos`: con el historial. */
  ver: z.enum(['vigentes', 'todos']).default('todos'),
});
export type ConsultaPlanes = z.infer<typeof ConsultaPlanes>;

// Parámetros (RF-054) -------------------------------------------------------------------------

/** Claves que ya no se configuran como parámetro: los datos del responsable están en `empresa` (O-20). */
const OBSOLETAS = ['privacidad.razon_social', 'privacidad.nit', 'privacidad.contacto'] as const;
type ClaveVigente = Exclude<keyof typeof ParametrosVigentes.shape, (typeof OBSOLETAS)[number]>;

export const ClaveParametro = z.enum(
  Object.keys(ParametrosVigentes.shape).filter(
    (c) => !(OBSOLETAS as readonly string[]).includes(c),
  ) as [ClaveVigente, ...ClaveVigente[]],
);
export type ClaveParametro = z.infer<typeof ClaveParametro>;

/** Valor de un parámetro: texto decimal (montos y porcentajes), entero, booleano o texto. */
export const ValorParametro = z.union([z.string(), z.number(), z.boolean()]);
export type ValorParametro = z.infer<typeof ValorParametro>;

/** El valor se valida con el esquema de su clave (el mismo del snapshot de la jornada). */
export const ParametroEntrada = z
  .strictObject({ clave: ClaveParametro, valor: ValorParametro, vigente_desde: FechaLocal })
  .superRefine((p, ctx) => {
    const r = ParametrosVigentes.shape[p.clave].safeParse(p.valor);
    if (!r.success) {
      ctx.addIssue({
        code: 'custom',
        path: ['valor'],
        message: r.error.issues[0]?.message ?? 'Valor no válido para el parámetro',
      });
    }
  });
export type ParametroEntrada = z.infer<typeof ParametroEntrada>;

export const ParametroRespuesta = z.object({
  id: z.number().int(),
  clave: z.string(),
  valor: ValorParametro,
  descripcion: z.string().nullable(),
  ...Vigencia,
});
export type ParametroRespuesta = z.infer<typeof ParametroRespuesta>;

export const ParametrosRespuesta = z.object({
  /** Una fila por clave: la que rige hoy. */
  vigentes: z.array(ParametroRespuesta),
  /** Todas las vigencias, la más reciente primero. */
  historial: z.array(ParametroRespuesta),
});
export type ParametrosRespuesta = z.infer<typeof ParametrosRespuesta>;

// Tramos de la planillera (RF-055) ------------------------------------------------------------

export const Tramo = z.strictObject({
  desde: z.number().int().min(1),
  hasta: z.number().int().min(1),
  valor: MontoNoNegativo,
});
export type Tramo = z.infer<typeof Tramo>;

/** Problemas de un juego de tramos: empieza en 1, contiguos, sin huecos ni solapes (RF-055). */
export function problemasTramos(tramos: readonly Tramo[]): string[] {
  const ordenados = [...tramos].sort((a, b) => a.desde - b.desde);
  const problemas: string[] = [];
  if (ordenados[0] && ordenados[0].desde !== 1) problemas.push('El primer tramo debe empezar en 1');
  ordenados.forEach((t, i) => {
    if (t.hasta < t.desde)
      problemas.push(`El tramo ${t.desde}–${t.hasta} termina antes de empezar`);
    const siguiente = ordenados[i + 1];
    if (!siguiente) return;
    if (siguiente.desde > t.hasta + 1) {
      problemas.push(`Hay un hueco de ${t.hasta + 1} a ${siguiente.desde - 1} minutos`);
    } else if (siguiente.desde <= t.hasta) {
      problemas.push(
        `Los tramos ${t.desde}–${t.hasta} y ${siguiente.desde}–${siguiente.hasta} se solapan`,
      );
    }
  });
  return problemas;
}

/** Juego completo de tramos con su fecha de inicio: reemplaza al vigente desde esa fecha. */
export const TramosEntrada = z
  .strictObject({ vigente_desde: FechaLocal, tramos: z.array(Tramo).min(1).max(20) })
  .superRefine((e, ctx) => {
    for (const mensaje of problemasTramos(e.tramos)) {
      ctx.addIssue({ code: 'custom', path: ['tramos'], message: mensaje });
    }
  });
export type TramosEntrada = z.infer<typeof TramosEntrada>;

export const JuegoTramos = z.object({
  ...Vigencia,
  tramos: z.array(
    z.object({ desde: z.number().int(), hasta: z.number().int(), valor: z.string() }),
  ),
});
export type JuegoTramos = z.infer<typeof JuegoTramos>;

export const TramosRespuesta = z.object({
  /** Juegos de tramos por vigencia, el más reciente primero. */
  juegos: z.array(JuegoTramos),
});
export type TramosRespuesta = z.infer<typeof TramosRespuesta>;
