// Uso de cada moto en la jornada: el tiempo que marcan salidas y llegadas, el que se cobró y el del horómetro
// (final − inicial, × 60), que en la planilla de papel era el «Control de tiempo».
import { sql } from 'kysely';
import type { UsoMoto } from '@malibu/contratos';
import type { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { minutosHorometro } from '../servicios/lectura.service.js';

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
  return filas.map((f) => ({
    moto: { id: f.moto_id, nombre: f.nombre },
    servicios: f.servicios,
    minutos_uso: f.reales,
    minutos_cobrados: f.cobrados,
    horometro_inicial: f.horometro_inicial,
    horometro_inicial_foto_id: f.horometro_inicial_foto_id,
    horometro_final: f.horometro_final,
    horometro_final_foto_id: f.horometro_final_foto_id,
    minutos_horometro: minutosHorometro(f.horometro_inicial, f.horometro_final),
  }));
}
