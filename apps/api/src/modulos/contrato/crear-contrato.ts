// Contrato firmado al registrar la venta. Se guarda en la misma transacción del servicio: no queda una venta
// con el contrato a medias. La huella SHA-256 cubre el texto aceptado, los datos y las firmas.
import { type AcompananteContrato, type ContratoEntrada, Telefono } from '@malibu/contratos';
import { huella } from '@malibu/dominio';
import type { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { ErrorNegocio } from '../../comun/errores.js';
import { plantillaPorId } from './plantilla.js';

/** Datos del contrato que el servicio guarda también (listados, WhatsApp y búsqueda). */
export function clienteDelContrato(c: ContratoEntrada): {
  cliente_nombre: string;
  cliente_telefono: string | null;
  personas: number;
} {
  // El teléfono del servicio es colombiano; un celular extranjero queda solo en el contrato.
  const telefono = Telefono.safeParse(
    c.titular.celular.replace(/[ +]/g, '').replace(/^57(?=3\d{9}$)/, ''),
  );
  return {
    cliente_nombre: c.titular.nombre,
    cliente_telefono: telefono.success ? telefono.data : null,
    personas: 1 + c.acompanantes.length,
  };
}

const nulo = (v: string | undefined) => (v ? v : null);

type Persona = ReturnType<typeof filasAcompanantes>[number];

/** Filas de `contrato_persona` de los acompañantes, en orden. */
function filasAcompanantes(acompanantes: readonly AcompananteContrato[]) {
  return acompanantes.map((a, i) => ({
    orden: i + 1,
    nombre: a.nombre,
    tipo_documento: a.tipo_documento as string,
    numero_documento: a.numero_documento,
    expedido_en: nulo(a.expedido_en),
    edad: a.edad as number | null,
    celular: nulo(a.celular),
    direccion: null as string | null,
    ciudad: null as string | null,
    hospedaje: null as string | null,
    firma: a.firma,
  }));
}

async function insertarPersonas(
  bd: UnidadDeTrabajo['bd'],
  contratoId: string,
  revision: number,
  personas: readonly Persona[],
): Promise<void> {
  if (personas.length === 0) return;
  await bd
    .insertInto('contrato_persona')
    .values(
      personas.map((p) => ({
        ...p,
        contrato_id: contratoId,
        revision,
        firma: p.firma ? JSON.stringify(p.firma) : null,
      })),
    )
    .execute();
}

/**
 * Cambia los acompañantes sin tocar lo firmado: la lista completa entra como una revisión nueva, con su huella
 * encadenada a la anterior. El titular y las condiciones siguen siendo los de la primera firma.
 */
export async function revisarAcompanantes(
  bd: UnidadDeTrabajo['bd'],
  c: { id: string; jornadaId: string; revision: number; hash: string },
  acompanantes: readonly AcompananteContrato[],
  usuarioId: string,
): Promise<void> {
  const personas = filasAcompanantes(acompanantes);
  const revision = c.revision + 1;
  await bd
    .insertInto('contrato_revision')
    .values({
      contrato_id: c.id,
      revision,
      jornada_id: c.jornadaId,
      hash_contenido: huella({ contrato_id: c.id, revision, anterior: c.hash, personas }),
      creado_por: usuarioId,
    })
    .execute();
  await insertarPersonas(bd, c.id, revision, personas);
}

export async function crearContrato(
  bd: UnidadDeTrabajo['bd'],
  c: ContratoEntrada,
  d: {
    servicioId: string;
    jornadaId: string;
    /** `null` si aún no tiene moto: se elige al marcar la salida. */
    motoId: string | null;
    minutos: number;
    valor: string;
    usuarioId: string;
    dispositivoId: string | null;
  },
): Promise<void> {
  const plantilla = await plantillaPorId(bd, c.plantilla_id);
  if (!plantilla) {
    throw new ErrorNegocio(422, 'PLANTILLA_INVALIDA', 'El texto del contrato no existe', [
      { campo: 'contrato.plantilla_id', mensaje: 'Actualice la pantalla y vuelva a firmar' },
    ]);
  }
  // Un reloj adelantado no puede dejar una firma en el futuro.
  const firmadoEn = new Date(Math.min(Date.parse(c.firmado_en), Date.now()));
  const personas: Persona[] = [
    {
      orden: 0,
      nombre: c.titular.nombre,
      tipo_documento: c.titular.tipo_documento,
      numero_documento: c.titular.numero_documento,
      expedido_en: nulo(c.titular.expedido_en),
      edad: null,
      celular: nulo(c.titular.celular),
      direccion: nulo(c.titular.direccion),
      ciudad: nulo(c.titular.ciudad),
      hospedaje: nulo(c.titular.hospedaje),
      firma: c.titular.firma,
    },
    ...filasAcompanantes(c.acompanantes),
  ];
  const hash = huella({
    plantilla: {
      id: plantilla.id,
      titulo: plantilla.titulo,
      clausulas: plantilla.clausulas,
      declaracion: plantilla.declaracion,
      instrucciones: plantilla.instrucciones,
    },
    servicio_id: d.servicioId,
    moto_id: d.motoId,
    minutos_iniciales: d.minutos,
    valor_inicial: d.valor,
    usa_dron: c.usa_dron,
    valor_dron: c.valor_dron,
    instrucciones_recibidas: c.instrucciones_recibidas,
    firmado_en: firmadoEn.toISOString(),
    personas,
  });
  const { id } = await bd
    .insertInto('contrato')
    .values({
      servicio_id: d.servicioId,
      jornada_id: d.jornadaId,
      plantilla_id: plantilla.id,
      moto_id: d.motoId,
      minutos_iniciales: d.minutos,
      valor_inicial: d.valor,
      usa_dron: c.usa_dron,
      valor_dron: c.valor_dron,
      instrucciones_recibidas: c.instrucciones_recibidas,
      firmado_en: firmadoEn,
      hash_contenido: hash,
      dispositivo_id: d.dispositivoId,
      creado_por: d.usuarioId,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  await insertarPersonas(bd, id, 1, personas);
}
