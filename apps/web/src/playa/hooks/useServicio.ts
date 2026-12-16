// Un servicio para M-05 y M-06: sale del estado de la jornada (que ya trae lo pendiente de sincronizar) y,
// si no está ahí —un servicio de otro día o fuera de su alcance—, se pide su detalle.
import { useQuery } from '@tanstack/react-query';
import { ServicioDetalle, type ServicioRespuesta } from '@malibu/contratos';
import { api } from '../../comun/api/cliente.js';
import { CLAVE_JORNADA } from '../../comun/tiempo-real.js';
import { useJornada } from './useJornada.js';

export function useServicio(id: string): {
  servicio: ServicioRespuesta | undefined;
  cargando: boolean;
} {
  const { data: estado, isLoading } = useJornada();
  const local = estado?.servicios.find((s) => s.id === id);
  const detalle = useQuery({
    queryKey: [...CLAVE_JORNADA, 'servicio', id],
    enabled: !isLoading && !local,
    queryFn: () => api.get(`/servicios/${id}`, { esquema: ServicioDetalle }),
  });
  return {
    servicio: local ?? detalle.data,
    cargando: !local && (isLoading || detalle.isLoading),
  };
}
