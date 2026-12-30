// Uso de cada moto en la jornada: el tiempo que marcan salidas y llegadas, el que se cobró y el del horómetro
// (final − inicial, × 60), que en la planilla de papel era el «Control de tiempo».
import { sql } from 'kysely';
import type { UsoMoto } from '@malibu/contratos';
import { minutosPorMoto } from '@malibu/dominio';
import type { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { minutosHorometro } from '../servicios/lectura.service.js';

/**
 * RF-072: el servicio queda en la moto que termina, así que la suma le carga todo el tiempo. Aquí se le quita a
 * esa el tramo de las que se cambiaron en el agua y se le pone a cada una.
 */
async function ajustesPorCambio(
  bd: UnidadDeTrabajo['bd'],
  jornadaId: string,
): Promise<Map<string, number>> {
  const filas = await bd
    .selectFrom('servicio_cambio_moto as c')
    .innerJoin('servicio as s', 's.id', 'c.servicio_id')
    .select([
      's.id',
      's.moto_id',
      's.salida_en',
      's.llegada_en',
      's.minutos_reales',
      'c.moto_anterior_id',
      'c.cambiado_en',
    ])
    .where('c.jornada_id', '=', jornadaId)
    .where('s.estado', '<>', 'anulado')
    .where('s.llegada_en', 'is not', null)
    .orderBy('c.cambiado_en')
    .orderBy('c.registrado_en')
    .execute();
  const porServicio = new Map<string, typeof filas>();
  for (const f of filas) porServicio.set(f.id, [...(porServicio.get(f.id) ?? []), f]);
  const ajustes = new Map<string, number>();
  const sumar = (id: string, minutos: number) => ajustes.set(id, (ajustes.get(id) ?? 0) + minutos);
  for (const cambios of porServicio.values()) {
    const s = cambios[0]!;
    sumar(s.moto_id!, -(s.minutos_reales ?? 0));
    for (const parte of minutosPorMoto({
      salidaEn: s.salida_en!.toISOString(),
      finEn: s.llegada_en!.toISOString(),
      motoId: s.moto_id!,
      cambios: cambios.map((c) => ({
        anteriorId: c.moto_anterior_id,
        en: c.cambiado_en.toISOString(),
      })),
    })) {
      sumar(parte.motoId, parte.minutos);
    }
  }
  return ajustes;
}

export async function usoDeMotos(bd: UnidadDeTrabajo['bd'], jornadaId: string): Promise<UsoMoto[]> {
  const filas = await bd
    .selectFrom('jornada_moto as jm')
    .innerJoin('moto as m', 'm.id', 'jm.moto_id')
    .leftJoin('servicio as s', (j) =>
      j
        .onRef('s.jornada_id', '=', 'jm.jornada_id')
        .onRef('s.moto_id', '=', 'jm.moto_id')
        .on('s.estado', '<>', 'anulado'),
    )
    .select([
      'jm.moto_id',
      sql<string>`m.nombre::text`.as('nombre'),
      'jm.horometro_inicial',
      'jm.horometro_inicial_foto_id',
      'jm.horometro_final',
      'jm.horometro_final_foto_id',
      sql<number>`count(s.id)::int`.as('servicios'),
      sql<number>`coalesce(sum(s.minutos_reales), 0)::int`.as('reales'),
      sql<number>`coalesce(sum(s.minutos_contratados + s.minutos_exceso), 0)::int`.as('cobrados'),
    ])
    .where('jm.jornada_id', '=', jornadaId)
    .groupBy(['jm.id', 'm.nombre'])
    .orderBy('m.nombre')
    .execute();
  const ajustes = await ajustesPorCambio(bd, jornadaId);
  return filas.map((f) => ({
    moto: { id: f.moto_id, nombre: f.nombre },
    servicios: f.servicios,
    minutos_uso: f.reales + (ajustes.get(f.moto_id) ?? 0),
    minutos_cobrados: f.cobrados,
    horometro_inicial: f.horometro_inicial,
    horometro_inicial_foto_id: f.horometro_inicial_foto_id,
    horometro_final: f.horometro_final,
    horometro_final_foto_id: f.horometro_final_foto_id,
    minutos_horometro: minutosHorometro(f.horometro_inicial, f.horometro_final),
  }));
}
