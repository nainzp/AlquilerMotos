// `GET /tablero` con actualización por tiempo real (RF-046: ≤ 2 s). Lo usan O-02 y el *banner* de O-03.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Tablero } from '@malibu/contratos';
import { api } from '../../comun/api/cliente.js';
import { useSesion } from '../../comun/sesion/ContextoSesion.js';
import { EVENTOS_TABLERO } from './datos.js';

/** Bajo la clave de la jornada: al reconectar el tiempo real se vuelve a pedir. */
const CLAVE = ['jornada', 'tablero'] as const;

export function useTablero() {
  const { tiempoReal } = useSesion();
  const consultas = useQueryClient();
  const consulta = useQuery({
    queryKey: CLAVE,
    queryFn: () => api.get('/tablero', { esquema: Tablero }),
    // Lo que no llega por eventos (un dispositivo que deja de reportar) se ve en un minuto.
    refetchInterval: 60_000,
  });
  useEffect(() => {
    if (!tiempoReal) return;
    const refrescar = () => void consultas.invalidateQueries({ queryKey: CLAVE });
    const bajas = EVENTOS_TABLERO.map((e) =>
      tiempoReal.escuchar(e, refrescar, `aviso:tablero:${e}`),
    );
    return () => bajas.forEach((baja) => baja());
  }, [tiempoReal, consultas]);
  return consulta;
}
