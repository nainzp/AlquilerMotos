// Lógica pura del contrato en la venta de M-04 (probada en apps/web/test/contrato.test.ts). Valida con el mismo
// esquema de la API y dice qué falta en palabras de quien está atendiendo.
import {
  CambioAcompanantes,
  ContratoEntrada,
  type ContratoRespuesta,
  type Firma,
  MAYORIA_DE_EDAD,
  type PlantillaContrato,
  type SnapshotEstadoJornada,
  type TipoDocumentoContrato,
} from '@malibu/contratos';
import { Decimal } from '@malibu/dominio';
import { firmaCompleta } from '../comun/contrato/firma.js';
import { montoDigitado } from './logica.js';

export interface PersonaForm {
  nombre: string;
  tipo_documento: TipoDocumentoContrato;
  numero_documento: string;
  expedido_en: string;
  celular: string;
  firma: Firma;
}
export interface TitularForm extends PersonaForm {
  direccion: string;
  ciudad: string;
  hospedaje: string;
}
export interface AcompananteForm extends PersonaForm {
  clave: string;
  edad: string;
}
export interface ContratoForm {
  titular: TitularForm;
  acompanantes: AcompananteForm[];
  /** Motorista que acompaña al menor de edad; vacío, se elige al salir. */
  motoristaMenorId: string;
  usaDron: boolean | null;
  valorDron: string;
  instrucciones: boolean | null;
}

const persona = (): PersonaForm => ({
  nombre: '',
  tipo_documento: 'CC',
  numero_documento: '',
  expedido_en: '',
  celular: '',
  firma: [],
});

export const contratoVacio = (): ContratoForm => ({
  titular: { ...persona(), direccion: '', ciudad: '', hospedaje: '' },
  acompanantes: [],
  motoristaMenorId: '',
  usaDron: null,
  valorDron: '',
  instrucciones: null,
});

export const acompananteNuevo = (clave: string): AcompananteForm => ({
  ...persona(),
  clave,
  edad: '',
});

/** Lo que se firmó cambió (tiempo, valor o dron): las firmas dejan de valer. */
export const sinFirmas = (f: ContratoForm): ContratoForm => ({
  ...f,
  titular: { ...f.titular, firma: [] },
  acompanantes: f.acompanantes.map((a) => ({ ...a, firma: [] })),
});

export const tieneFirmas = (f: ContratoForm): boolean =>
  f.titular.firma.length > 0 || f.acompanantes.some((a) => a.firma.length > 0);

/**
 * La venta pide el contrato salvo que el parámetro esté apagado. Con una jornada abierta antes de que existiera
 * el parámetro, lo pide si ya hay texto que mostrar.
 */
export function pideContrato(
  s: SnapshotEstadoJornada,
  plantilla: PlantillaContrato | null | undefined,
): boolean {
  const obligatorio = s.parametros['contrato.obligatorio'];
  return obligatorio === true || (obligatorio !== false && !!plantilla);
}

const NOMBRE_CAMPO: Record<string, string> = {
  nombre: 'el nombre completo',
  numero_documento: 'el número de documento (4 a 20 letras o números)',
  celular: 'el celular (7 a 19 dígitos)',
  edad: 'la edad',
  firma: 'la firma',
};

const comun = (p: PersonaForm) => ({
  nombre: p.nombre.trim(),
  tipo_documento: p.tipo_documento,
  numero_documento: p.numero_documento.trim(),
  expedido_en: p.expedido_en.trim(),
  celular: p.celular.trim(),
});

/** Acompañantes para la API, en la venta y al corregirlos después. */
export const cuerpoAcompanantes = (acompanantes: readonly AcompananteForm[]) =>
  acompanantes.map((a) => ({
    ...comun(a),
    edad: a.edad.trim() === '' ? null : Number(a.edad),
    firma: a.firma.length > 0 ? a.firma : null,
  }));

export function cuerpoContrato(f: ContratoForm, plantillaId: number, ahora: Date) {
  return {
    plantilla_id: plantillaId,
    titular: {
      ...comun(f.titular),
      direccion: f.titular.direccion.trim(),
      ciudad: f.titular.ciudad.trim(),
      hospedaje: f.titular.hospedaje.trim(),
      firma: f.titular.firma,
    },
    acompanantes: cuerpoAcompanantes(f.acompanantes),
    motorista_menor_id: f.acompanantes.some(esMenor) ? f.motoristaMenorId || null : null,
    usa_dron: f.usaDron === true,
    valor_dron: f.usaDron ? (montoDigitado(f.valorDron) ?? '0') : '0',
    instrucciones_recibidas: f.instrucciones === true,
    firmado_en: ahora.toISOString(),
  };
}

export const esMenor = (a: AcompananteForm): boolean =>
  a.edad.trim() !== '' && Number(a.edad) < MAYORIA_DE_EDAD;

/** Lo primero que falta para poder guardar, o `null`. */
export function problemaContrato(f: ContratoForm, plantillaId: number): string | null {
  if (f.usaDron === null) return 'Marque si se usará el dron';
  if (f.usaDron && !new Decimal(montoDigitado(f.valorDron) ?? 0).greaterThan(0))
    return 'Escriba el valor del dron';
  if (f.instrucciones === null) return 'Marque si el cliente recibió las instrucciones';
  const r = ContratoEntrada.safeParse(cuerpoContrato(f, plantillaId, new Date()));
  // La firma va al final de la pantalla: primero los datos.
  const fallas = r.success ? [] : r.error.issues;
  const falla = fallas.find((i) => !i.path.includes('firma')) ?? fallas[0];
  if (!falla) return firmaCompleta(f.titular.firma) ? null : 'Falta la firma del cliente';
  return textoFalla(falla);
}

function textoFalla(falla: { path: PropertyKey[]; message: string }): string {
  const [grupo, indice] = falla.path;
  const campo = String(falla.path[grupo === 'acompanantes' ? 2 : 1] ?? '');
  const quien = grupo === 'acompanantes' ? `del acompañante ${Number(indice) + 1}` : 'del cliente';
  return NOMBRE_CAMPO[campo] ? `Falta ${NOMBRE_CAMPO[campo]} ${quien}` : falla.message;
}

const ListaAcompanantes = CambioAcompanantes.pick({ acompanantes: true });

/** Lo primero que falta en los acompañantes que se corrigen, o `null`. */
export function problemaAcompanantes(acompanantes: readonly AcompananteForm[]): string | null {
  const r = ListaAcompanantes.safeParse({ acompanantes: cuerpoAcompanantes(acompanantes) });
  if (r.success) return null;
  return textoFalla(r.error.issues.find((i) => !i.path.includes('firma')) ?? r.error.issues[0]!);
}

/** Los acompañantes ya registrados, para corregirlos. */
export const acompanantesDe = (
  contrato: Pick<ContratoRespuesta, 'personas'>,
  clave: () => string,
): AcompananteForm[] =>
  contrato.personas
    .filter((p) => p.orden > 0)
    .map((p) => ({
      clave: clave(),
      nombre: p.nombre ?? '',
      tipo_documento: p.tipo_documento ?? 'CC',
      numero_documento: p.numero_documento ?? '',
      expedido_en: p.expedido_en ?? '',
      celular: p.celular ?? '',
      edad: p.edad === null ? '' : String(p.edad),
      firma: p.firma ?? [],
    }));
