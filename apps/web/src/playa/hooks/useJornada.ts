// Estado de la jornada en curso para la playa (GET /jornadas/actual/estado) con actualización por
// tiempo real: cada evento de servicio, moto, caja o jornada vuelve a pedir el estado completo
// (contracts/eventos-tiempo-real.md: el estado manda, los eventos solo avisan).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { EstadoJornadaActual } from '@malibu/contratos';
import { api, ErrorApi } from '../../comun/api/cliente.js';
import { useSesion } from '../../comun/sesion/ContextoSesion.js';
import { CLAVE_JORNADA } from '../../comun/tiempo-real.js';

export const CLAVE_ESTADO = [...CLAVE_JORNADA, 'estado'] as const;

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
  const consultas = useQueryClient();
  const consulta = useQuery({
    queryKey: CLAVE_ESTADO,
    queryFn: async () => {
      try {
        return await api.get('/jornadas/actual/estado', { esquema: EstadoJornadaActual });
      } catch (error) {
        if (error instanceof ErrorApi && error.codigo === 'SIN_JORNADA') return null;
        throw error;
      }
    },
    staleTime: 30_000,
  });

  useEffect(() => {
    if (!tiempoReal) return;
    const refrescar = () => void consultas.invalidateQueries({ queryKey: CLAVE_JORNADA });
    // Sin entidad de versión: cada aviso refresca (el estado trae las versiones vigentes).
    const bajas = EVENTOS.map((e) => tiempoReal.escuchar(e, refrescar, `aviso:${e}`));
    return () => bajas.forEach((baja) => baja());
  }, [tiempoReal, consultas]);

  return consulta;
}
