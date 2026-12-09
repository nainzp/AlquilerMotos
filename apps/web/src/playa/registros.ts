// T112 a T114 · Lógica pura de los registros de playa (probada en apps/web/test/registros.test.ts):
// tanqueo a precio fijo, gasto de playa y novedad con fotos. La API vuelve a validar todo.
import type { TipoGastoBreve, TipoNovedadBreve } from '@malibu/contratos';
import { Decimal, R } from '@malibu/dominio';

export const MAXIMO_FOTOS = 5;

/** «6,5» o «6.5» → «6.50»; `null` si no es un número > 0 con hasta 2 decimales. */
export function galonesDigitados(texto: string): string | null {
  const limpio = texto.trim().replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(limpio)) return null;
  const n = new Decimal(limpio);
  return n.greaterThan(0) ? n.toFixed(2) : null;
}

/** Pesos enteros digitados («15.000» → «15000.00»); `null` si no es mayor que 0. */
export function pesosDigitados(texto: string): string | null {
  const limpio = texto.replace(/[^\d]/g, '');
  if (!limpio) return null;
  const n = new Decimal(limpio);
  return n.greaterThan(0) ? n.toFixed(2) : null;
}

/** Ajuste con signo en pesos enteros («-16000» → «-16000.00»); `null` si está vacío o es 0. */
export function ajusteDigitado(texto: string, negativo: boolean): string | null {
  const valor = pesosDigitados(texto);
  if (!valor) return null;
  return negativo ? `-${valor}` : valor;
}

/** RF-023: valor = R(galones × precio fijo), igual que la columna generada de la base. */
export function valorTanqueo(galones: string | null, precioFijo: string): string | null {
  if (!galones) return null;
  return R(new Decimal(galones).times(precioFijo)).toFixed(2);
}

export interface FormularioTanqueo {
  motoId: string | null;
  galones: string;
  subiendo: boolean;
}

export function problemaTanqueo(f: FormularioTanqueo): string | null {
  if (!f.motoId) return 'Seleccione la moto';
  if (!galonesDigitados(f.galones)) return 'Galones mayores que 0, con hasta 2 decimales';
  if (f.subiendo) return 'Espere a que termine de subir la foto';
  return null;
}

export interface FormularioGasto {
  tipo: TipoGastoBreve | null;
  motoId: string | null;
  valor: string;
  descripcion: string;
  saleDeCaja: boolean;
  medioId: number | null;
  subiendo: boolean;
}

export function problemaGasto(f: FormularioGasto): string | null {
  if (!f.tipo) return 'Seleccione el tipo de gasto';
  if (f.tipo.columna_liquidacion && !f.motoId) return `«${f.tipo.nombre}» exige la moto`;
  if (!pesosDigitados(f.valor)) return 'El valor debe ser mayor que 0';
  const d = f.descripcion.trim().length;
  if (d < 3 || d > 200) return 'La descripción tiene de 3 a 200 caracteres';
  if (f.saleDeCaja && f.medioId === null) return 'Seleccione el medio de pago';
  if (f.subiendo) return 'Espere a que termine de subir la foto';
  return null;
}

export function cuerpoGasto(id: string, f: FormularioGasto, soporteId: string | null) {
  return {
    id,
    tipo_gasto_id: f.tipo!.id,
    moto_id: f.motoId,
    valor: pesosDigitados(f.valor)!,
    descripcion: f.descripcion.trim(),
    medio_pago_id: f.saleDeCaja ? f.medioId : null,
    soporte_id: soporteId,
  };
}

export interface FormularioNovedad {
  tipo: TipoNovedadBreve | null;
  motoId: string | null;
  servicioId: string | null;
  descripcion: string;
  ajuste: string;
  ajusteNegativo: boolean;
  fotos: number;
  subiendo: boolean;
}

/** ¿Se puede proponer un ajuste? Solo en tipos que lo admiten y con un servicio (RN-04). */
export function admiteAjuste(f: Pick<FormularioNovedad, 'tipo' | 'servicioId'>): boolean {
  return !!f.tipo?.permite_ajuste_valor && !!f.servicioId;
}

export function problemaNovedad(f: FormularioNovedad): string | null {
  if (!f.tipo) return 'Seleccione el tipo de novedad';
  const d = f.descripcion.trim().length;
  if (d < 10 || d > 1000) return 'La descripción tiene de 10 a 1.000 caracteres';
  if (f.tipo.requiere_foto && f.fotos === 0) return `«${f.tipo.nombre}» exige al menos una foto`;
  if (f.fotos > MAXIMO_FOTOS) return `Hasta ${MAXIMO_FOTOS} fotos`;
  if (f.subiendo) return 'Espere a que terminen de subir las fotos';
  return null;
}

export function cuerpoNovedad(id: string, f: FormularioNovedad, archivos: string[]) {
  const ajuste = admiteAjuste(f) ? ajusteDigitado(f.ajuste, f.ajusteNegativo) : null;
  return {
    id,
    tipo_novedad_id: f.tipo!.id,
    moto_id: f.motoId,
    servicio_id: f.servicioId,
    descripcion: f.descripcion.trim(),
    ...(ajuste ? { valor_ajuste: ajuste } : {}),
    archivos,
  };
}
