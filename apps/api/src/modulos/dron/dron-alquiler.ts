// Dron contratado con el alquiler (respuesta del cliente, 27-dic-2026): se registra solo al vender, se cobra junto
// con la moto y se reparte con el mismo porcentaje de los demás registros (RN-10).
import { createHash } from 'node:crypto';
import type { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import type { JornadaVigente } from '../jornadas/jornada-actual.js';

type Bd = UnidadDeTrabajo['bd'];

/** Mientras no haya un registro del dron con el nombre de quien lo opera. */
const OPERADOR = 'Operador del dron';

/** Quien opera el dron es siempre el mismo particular: se toma el nombre del último registro. */
async function operador(bd: Bd): Promise<string> {
  const ultimo = await bd
    .selectFrom('registro_dron')
    .select('operador_nombre')
    .where('anulado', '=', false)
    .orderBy('creado_en', 'desc')
    .limit(1)
    .executeTakeFirst();
  return ultimo?.operador_nombre ?? OPERADOR;
}

/** Si el operador cobra por su cuenta (`dron.recaudo_en_caja` en falso), se registra a mano como antes. */
export async function registrarDronDelAlquiler(
  bd: Bd,
  j: JornadaVigente,
  d: { servicioId: string; valor: string; usuarioId: string },
): Promise<void> {
  if (!j.snapshot.parametros['dron.recaudo_en_caja']) return;
  await bd
    .insertInto('registro_dron')
    .values({
      jornada_id: j.id,
      servicio_id: d.servicioId,
      operador_nombre: await operador(bd),
      descripcion: 'Contratado con el alquiler',
      valor_producido: d.valor,
      pct_empresa: j.snapshot.parametros['dron.porcentaje_empresa'],
      recaudo_en_caja: true,
      creado_por: d.usuarioId,
    })
    .execute();
}

/**
 * Un cobro que cubre alquiler y dron se guarda en dos pagos. El segundo tiene un identificador derivado del
 * primero, así que reenviar el cobro tampoco lo duplica.
 */
export function idPagoDron(pagoId: string): string {
  const h = createHash('sha256').update(`${pagoId}:dron`).digest('hex');
  const variante = ((parseInt(h[16]!, 16) & 0x3) | 0x8).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-${variante}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
