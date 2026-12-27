// Eventos de la operación (contracts/eventos-tiempo-real.md §3). Se leen dentro de la transacción y se
// emiten después del COMMIT (R-12): servicio, moto, caja y estado de la jornada.
// SEG-05: caja solo a roles con M14 L; servicio a roles con M07 L (todo) y a los usuarios propietarios.
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type {
  EventoCajaActualizada,
  EventoJornadaEstado,
  EventoMotoEstado,
  Rol,
} from '@malibu/contratos';
import { Decimal, aTexto } from '@malibu/dominio';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { TiempoRealGateway } from '../../tiempo-real/tiempo-real.gateway.js';
import { ServiciosLectura, motosDeJornada } from './lectura.service.js';

type Carga<T> = Omit<T, 'evento_id' | 'emitido_en' | 'jornada_id'>;

const ROLES_SERVICIO_TODO: readonly Rol[] = [
  'administrador',
  'secretaria',
  'jefe_playa',
  'planillero',
];
const ROLES_CAJA: readonly Rol[] = ['administrador', 'secretaria', 'jefe_playa'];

@Injectable()
export class EventosOperacion {
  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly lectura: ServiciosLectura,
    private readonly tiempoReal: TiempoRealGateway,
  ) {}

  async servicio(id: string, creado = false): Promise<void> {
    const f = await this.lectura.fila(id);
    const s = await this.lectura.obtener(id);
    const empleados = [f.motorista_id, f.vendedor_id].filter((x): x is string => !!x);
    const usuariosPropios = new Set<string>();
    if (empleados.length > 0) {
      const filas = await this.unidad.bd
        .selectFrom('empleado as e')
        .innerJoin('usuario as u', 'u.id', 'e.usuario_id')
        .select(['u.id', 'u.rol'])
        .where('e.id', 'in', empleados)
        .execute();
      for (const u of filas) {
        if (!ROLES_SERVICIO_TODO.includes(u.rol)) usuariosPropios.add(u.id);
      }
    }
    const evento = creado ? 'servicio.creado' : 'servicio.actualizado';
    this.unidad.alConfirmar(() => {
      for (const rol of ROLES_SERVICIO_TODO) {
        this.tiempoReal.emitir(evento, s, { rol, jornadaId: s.jornada_id });
      }
      for (const usuarioId of usuariosPropios) {
        this.tiempoReal.emitir(evento, s, { usuarioId, jornadaId: s.jornada_id });
      }
    });
  }

  /** Sin moto (un alquiler en la fila) no hay nada que avisar. */
  async moto(jornadaId: string, motoId: string | null): Promise<void> {
    if (!motoId) return;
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
      horometro: m.horometro,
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
    const total = aTexto(filas.reduce((t, f) => t.plus(f.esperado), new Decimal(0)));
    const carga: Carga<EventoCajaActualizada> = {
      medios: filas.map((f) => ({ medio_pago_id: Number(f.medio_pago_id), esperado: f.esperado })),
      total_esperado: total,
    };
    this.unidad.alConfirmar(() => {
      for (const rol of ROLES_CAJA) {
        this.tiempoReal.emitir('caja.actualizada', carga, { rol, jornadaId });
      }
    });
  }

  jornada(j: Carga<EventoJornadaEstado>): void {
    this.unidad.alConfirmar(() => this.tiempoReal.emitir('jornada.estado', j, { jornadaId: j.id }));
  }
}
