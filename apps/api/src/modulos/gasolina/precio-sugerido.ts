// S-11 · Precio real sugerido del galón para una jornada: lo usan la gasolina (RF-025) y la
// liquidación preliminar mientras la oficina no fije el precio real.
import { sql } from 'kysely';
import { type CompraGasolina, Decimal, aTexto, precioRealSugerido } from '@malibu/dominio';
import type { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';

const texto = (v: string | number | null | undefined) => aTexto(new Decimal(v ?? 0));

/** S-11: compras del día o, si no hubo, la última compra de una jornada anterior. */
export async function precioSugerido(
  bd: UnidadDeTrabajo['bd'],
  jornadaId: string,
  fecha: string,
): Promise<string | null> {
  const delDia = await bd
    .selectFrom('compra_gasolina')
    .select(['galones', 'valor'])
    .where('jornada_id', '=', jornadaId)
    .where('anulado', '=', false)
    .execute();
  let ultimaCompra: CompraGasolina | undefined;
  if (delDia.length === 0) {
    const ultima = await bd
      .selectFrom('compra_gasolina as c')
      .innerJoin('jornada as j', 'j.id', 'c.jornada_id')
      .select(['c.galones', 'c.valor'])
      .where('c.anulado', '=', false)
      .where('j.fecha', '<', sql<Date>`${fecha}::date`)
      .orderBy('j.fecha', 'desc')
      .orderBy('c.registrado_en', 'desc')
      .limit(1)
      .executeTakeFirst();
    if (ultima) ultimaCompra = { galones: texto(ultima.galones), valor: texto(ultima.valor) };
  }
  return precioRealSugerido({
    comprasDelDia: delDia.map((c) => ({ galones: texto(c.galones), valor: texto(c.valor) })),
    ultimaCompra,
  });
}
