// `novedad.creada` y `novedad.resuelta` (contracts/eventos-tiempo-real.md §3), después del COMMIT.
import type { EventoNovedad, Rol } from '@malibu/contratos';
import type { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { VEN_TODO } from '../../comun/registros.js';
import type { TiempoRealGateway } from '../../tiempo-real/tiempo-real.gateway.js';

export function emitirNovedad(
  { unidad, tiempoReal }: { unidad: UnidadDeTrabajo; tiempoReal: TiempoRealGateway },
  evento: 'novedad.creada' | 'novedad.resuelta',
  jornadaId: string,
  carga: Omit<EventoNovedad, 'evento_id' | 'emitido_en' | 'jornada_id'>,
  usuariosExtra: readonly string[] = [],
): void {
  const roles: readonly Rol[] =
    carga.tipo === 'descuadre'
      ? VEN_TODO
      : ['administrador', 'secretaria', 'jefe_playa', 'planillero'];
  const extras = [...new Set(usuariosExtra)];
  unidad.alConfirmar(() => {
    for (const rol of roles) tiempoReal.emitir(evento, carga, { rol, jornadaId });
    for (const usuarioId of extras) tiempoReal.emitir(evento, carga, { usuarioId, jornadaId });
  });
}
