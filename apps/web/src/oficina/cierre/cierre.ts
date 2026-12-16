// Lógica pura de O-09 Caja, O-10 Cierre del día y O-19 Jornadas (probada en apps/web/test/cierre.test.ts):
// validación del arqueo, diferencias, estados de la caja y de la jornada y los pasos de la cadena de firmas.
import type {
  CajaJornada,
  EstadoCaja,
  JornadaRespuesta,
  MedioCaja,
  VerificacionCierre,
} from '@malibu/contratos';

type EstadoJornada = JornadaRespuesta['estado'];

export const ESTADO_CAJA: Record<
  EstadoCaja,
  { texto: string; tono: 'exito' | 'alerta' | 'peligro' | 'neutro' }
> = {
  sin_arqueo: { texto: 'Sin arqueo', tono: 'neutro' },
  incompleta: { texto: 'Arqueo incompleto', tono: 'alerta' },
  cuadrada: { texto: 'Cuadrada', tono: 'exito' },
  descuadre_sin_novedad: { texto: 'Descuadre sin novedad', tono: 'peligro' },
  novedad_por_aprobar: { texto: 'Novedad por aprobar', tono: 'alerta' },
  conciliada_con_novedades: { texto: 'Conciliada con novedades', tono: 'exito' },
};

export const ESTADO_JORNADA: Record<EstadoJornada, string> = {
  abierta: 'Abierta',
  en_cierre: 'En cierre',
  revisada: 'Revisada',
  conciliada: 'Conciliada',
  cerrada: 'Cerrada',
};

export const CLASES_TONO = {
  exito: 'bg-emerald-50 text-emerald-700',
  alerta: 'bg-amber-50 text-amber-700',
  peligro: 'bg-rose-50 text-rose-700',
  neutro: 'bg-slate-100 text-slate-600',
} as const;

export interface FilaArqueo {
  contado: string;
  soporteId: string | null;
}

/** Pesos enteros sin separadores ni signo (el arqueo no admite negativos ni centavos). */
const ENTERO = /^\d{1,12}$/;

/** Quita los separadores de miles que escribe la persona: «677.000» → «677000». */
export function limpiarMonto(texto: string): string {
  return texto.replace(/[\s.$]/g, '').replace(/,00$/, '');
}

/**
 * Errores del arqueo por medio (RF-040): contado obligatorio en los medios con movimiento, en pesos
 * enteros no negativos, y el soporte del cierre donde el medio lo exige (datáfono).
 */
export function validarArqueo(
  medios: readonly MedioCaja[],
  filas: Readonly<Record<number, FilaArqueo>>,
): Record<number, string> {
  const errores: Record<number, string> = {};
  for (const m of medios) {
    const f = filas[m.medio_pago.id];
    const texto = limpiarMonto(f?.contado ?? '');
    if (texto === '') {
      if (m.con_movimiento) errores[m.medio_pago.id] = 'Digite lo contado';
      continue;
    }
    if (texto.startsWith('-')) errores[m.medio_pago.id] = 'El valor no puede ser negativo';
    else if (!ENTERO.test(texto)) errores[m.medio_pago.id] = 'Digite pesos enteros';
    else if (m.con_movimiento && m.medio_pago.requiere_soporte_cierre && !f?.soporteId)
      errores[m.medio_pago.id] = 'Adjunte el soporte del cierre';
  }
  // Día sin movimientos (por ejemplo, de lluvia): el arqueo se deja igual, contando cero en efectivo.
  const vacio = medios.every((m) => limpiarMonto(filas[m.medio_pago.id]?.contado ?? '') === '');
  const efectivo = medios.find((m) => m.medio_pago.es_efectivo) ?? medios[0];
  if (vacio && efectivo && Object.keys(errores).length === 0)
    errores[efectivo.medio_pago.id] = 'Digite 0 si no hubo movimiento';
  return errores;
}

/** Cuerpo de `PUT /caja/arqueo`: los medios con valor digitado. */
export function cuerpoArqueo(
  medios: readonly MedioCaja[],
  filas: Readonly<Record<number, FilaArqueo>>,
  observaciones: string,
) {
  return {
    medios: medios
      .filter((m) => limpiarMonto(filas[m.medio_pago.id]?.contado ?? '') !== '')
      .map((m) => ({
        medio_pago_id: m.medio_pago.id,
        valor_contado: limpiarMonto(filas[m.medio_pago.id]!.contado),
        soporte_id: filas[m.medio_pago.id]!.soporteId,
      })),
    observaciones: observaciones.trim() || null,
  };
}

/** Diferencia en vivo mientras se digita (contado − esperado), o `null` sin valor válido. */
export function diferenciaEnVivo(esperado: string, contado: string): number | null {
  const t = limpiarMonto(contado);
  if (!ENTERO.test(t)) return null;
  return Number(t) - Number(esperado);
}

/** Filas iniciales del formulario a partir de la caja guardada. */
export function filasIniciales(c: CajaJornada): Record<number, FilaArqueo> {
  return Object.fromEntries(
    c.medios.map((m) => [
      m.medio_pago.id,
      { contado: m.contado ? String(Math.round(Number(m.contado))) : '', soporteId: m.soporte_id },
    ]),
  );
}

export type EstadoPaso = 'hecho' | 'actual' | 'pendiente';

export interface PasoCierre {
  clave: 'inicio' | 'revision_jefe' | 'conciliacion' | 'aprobacion';
  titulo: string;
  rol: string;
  estado: EstadoPaso;
  firmante: string | null;
  firmadoEn: string | null;
}

const ORDEN: EstadoJornada[] = ['abierta', 'en_cierre', 'revisada', 'conciliada', 'cerrada'];

/** Pasos de la cadena (RN-17, RF-043) con su estado según la jornada y las firmas vigentes. */
export function pasosCierre(v: Pick<VerificacionCierre, 'jornada' | 'firmas'>): PasoCierre[] {
  const n = ORDEN.indexOf(v.jornada.estado);
  const firma = (etapa: string) => v.firmas.find((f) => f.etapa === etapa) ?? null;
  const paso = (
    clave: PasoCierre['clave'],
    titulo: string,
    rol: string,
    indice: number,
  ): PasoCierre => {
    const f = clave === 'inicio' ? null : firma(clave);
    return {
      clave,
      titulo,
      rol,
      estado: n > indice ? 'hecho' : n === indice ? 'actual' : 'pendiente',
      firmante: f?.firmante.nombre ?? null,
      firmadoEn: f?.firmado_en ?? null,
    };
  };
  return [
    paso('inicio', 'Iniciar cierre', 'Secretaria o administrador', 0),
    paso('revision_jefe', 'Revisión', 'Jefe de playa', 1),
    paso('conciliacion', 'Conciliación', 'Secretaria', 2),
    paso('aprobacion', 'Aprobación', 'Administrador', 3),
  ];
}

/** El motivo de la reapertura tiene al menos 30 caracteres (RF-038). */
export function validarReapertura(motivo: string, contrasena: string): Record<string, string> {
  const e: Record<string, string> = {};
  if (motivo.trim().length < 30) e.motivo = 'El motivo tiene al menos 30 caracteres';
  if (!contrasena) e.contrasena = 'Digite su contraseña';
  return e;
}
