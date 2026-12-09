// Eventos de la operación (contracts/eventos-tiempo-real.md §3). Se leen dentro de la transacción y se
// emiten después del COMMIT (R-12): servicio, moto, caja y estado de la jornada.
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type {
  EventoCajaActualizada,
  EventoJornadaEstado,
  EventoMotoEstado,
} from '@malibu/contratos';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { TiempoRealGateway } from '../../tiempo-real/tiempo-real.gateway.js';
import { ServiciosLectura, motosDeJornada } from './lectura.service.js';

type Carga<T> = Omit<T, 'evento_id' | 'emitido_en' | 'jornada_id'>;

@Injectable()
export class EventosOperacion {
  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly lectura: ServiciosLectura,
    private readonly tiempoReal: TiempoRealGateway,
  ) {}

  async servicio(id: string, creado = false): Promise<void> {
    const s = await this.lectura.obtener(id);
    this.unidad.alConfirmar(() =>
      this.tiempoReal.emitir(creado ? 'servicio.creado' : 'servicio.actualizado', s, {
        jornadaId: s.jornada_id,
      }),
    );
  }

  async moto(jornadaId: string, motoId: string): Promise<void> {
    const [m] = await motosDeJornada(this.unidad.bd, jornadaId, motoId);
    if (!m) return;
    const carga: Carga<EventoMotoEstado> = {
      moto_id: m.moto_id,
      estado: m.estado,
      gasolina_inicial_pct: m.gasolina_inicial_pct,
      ultimo_tanqueo_gal: null,
      motorista: m.motorista,
      observacion: m.observacion,
      servicio_actual_id: m.servicio_actual_id,
    };
    this.unidad.alConfirmar(() => this.tiempoReal.emitir('moto.estado', carga, { jornadaId }));
  }

  async caja(jornadaId: string): Promise<void> {
    const filas = await this.unidad.bd
      .selectFrom('v_esperado_caja')
      .select(['medio_pago_id', sql<string>`valor_esperado::numeric(14,2)::text`.as('esperado')])
      .where('jornada_id', '=', jornadaId)
      .orderBy('medio_pago_id')
      .execute();
    const total = await this.unidad.bd
      .selectFrom('v_esperado_caja')
      .select(sql<string>`coalesce(sum(valor_esperado), 0)::numeric(14,2)::text`.as('total'))
      .where('jornada_id', '=', jornadaId)
      .executeTakeFirstOrThrow();
    const carga: Carga<EventoCajaActualizada> = {
      medios: filas.map((f) => ({ medio_pago_id: Number(f.medio_pago_id), esperado: f.esperado })),
      total_esperado: total.total,
    };
    this.unidad.alConfirmar(() => this.tiempoReal.emitir('caja.actualizada', carga, { jornadaId }));
  }

  jornada(j: Carga<EventoJornadaEstado>): void {
    this.unidad.alConfirmar(() => this.tiempoReal.emitir('jornada.estado', j, { jornadaId: j.id }));
  }
}
