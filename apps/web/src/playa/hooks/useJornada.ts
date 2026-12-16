// Estado de la jornada en curso para la playa (GET /jornadas/actual/estado) con actualización por
// tiempo real: cada evento de servicio, moto, caja o jornada vuelve a pedir el estado completo
// (contracts/eventos-tiempo-real.md: el estado manda, los eventos solo avisan). Sin señal devuelve la
// última copia cifrada, y en los dos casos le suma las operaciones que siguen en la cola (T152).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import { EstadoJornadaActual } from '@malibu/contratos';
import { api, ErrorApi } from '../../comun/api/cliente.js';
import { useSesion, useYo } from '../../comun/sesion/ContextoSesion.js';
import { CLAVE_ESTADO, CLAVE_JORNADA } from '../../comun/tiempo-real.js';
import { conCopia, COPIA } from '../../offline/offline.js';
import { aplicarOperaciones, visibles } from '../../offline/optimista.js';
import { useCola } from '../../offline/SincronizacionPlaya.js';

const EVENTOS = [
  'servicio.creado',
  'servicio.actualizado',
  'moto.estado',
  'jornada.estado',
  'caja.actualizada',
  'cronometro.alerta',
] as const;

/** `null` si no hay jornada abierta (404 SIN_JORNADA). */
export function useJornada() {
  const { tiempoReal } = useSesion();
  const yo = useYo();
  const consultas = useQueryClient();
  const consulta = useQuery({
    queryKey: CLAVE_ESTADO,
    queryFn: () =>
      conCopia(COPIA.jornada, yo.rol, async () => {
        try {
          return await api.get('/jornadas/actual/estado', { esquema: EstadoJornadaActual });
        } catch (error) {
          if (error instanceof ErrorApi && error.codigo === 'SIN_JORNADA') return null;
          throw error;
        }
      }),
    staleTime: 30_000,
  });

  useEffect(() => {
    if (!tiempoReal) return;
    const refrescar = () => void consultas.invalidateQueries({ queryKey: CLAVE_JORNADA });
    // Sin entidad de versión: cada aviso refresca (el estado trae las versiones vigentes).
    const bajas = EVENTOS.map((e) => tiempoReal.escuchar(e, refrescar, `aviso:${e}`));
    return () => bajas.forEach((baja) => baja());
  }, [tiempoReal, consultas]);

  const { operaciones } = useCola();
  const data = useMemo(
    () =>
      consulta.data ? aplicarOperaciones(consulta.data, visibles(operaciones)) : consulta.data,
    [consulta.data, operaciones],
  );
  return {
    data,
    isLoading: consulta.isLoading,
    isError: consulta.isError,
    refetch: consulta.refetch,
  };
}

/** Servicios con operaciones sin sincronizar (icono «pendiente» en M-02 y en la lista). */
export function useServiciosPendientes(): ReadonlySet<string> {
  const { operaciones } = useCola();
  return useMemo(
    () =>
      new Set(
        operaciones
          .filter((o) => o.tipo.startsWith('servicio.') || o.tipo === 'pago.crear' || o.servicio_id)
          .map((o) => o.servicio_id ?? o.entidad_id),
      ),
    [operaciones],
  );
}
