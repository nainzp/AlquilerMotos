// Salida y llegada (RF-017, RF-020): un toque más la confirmación. Si falta saldo, lleva al cobro; si
// el servicio duró más de 4 horas, pide confirmar la duración y reenvía con `confirmar_larga`. Sin señal
// la marca queda en la cola con la hora corregida del dispositivo (T152, RNF-23).
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import type { ServicioRespuesta } from '@malibu/contratos';
import { ErrorApi } from '../../comun/api/cliente.js';
import { useToast } from '../../comun/componentes/Toast.js';
import { useYo } from '../../comun/sesion/ContextoSesion.js';
import { CLAVE_JORNADA } from '../../comun/tiempo-real.js';
import { MINUTOS_LARGA } from '../../offline/optimista.js';
import { reloj } from '../../offline/reloj.js';
import { useOperacion } from '../../offline/useOperacion.js';
import { motoristaSugerido, rotacion } from '../logica.js';
import { useJornada } from './useJornada.js';

export type Marca = {
  tipo: 'salida' | 'llegada';
  servicio: ServicioRespuesta;
  larga?: boolean;
  /** Quien atiende la salida; `null`, por definir. */
  motoristaId?: string | null;
};

/** `alCobrar` abre el cobro del servicio; en la playa, la pantalla M-05. */
export function useMarcas(alCobrar?: (servicioId: string) => void) {
  const consultas = useQueryClient();
  const navegar = useNavigate();
  const toast = useToast();
  const cobrar = alCobrar ?? ((id: string) => navegar(`/playa/servicios/${id}/cobro`));
  const [pendiente, setPendiente] = useState<Marca | null>(null);

  const operar = useOperacion();
  const yo = useYo();
  const { data: estado } = useJornada();
  const turnos = useMemo(
    () => rotacion(estado?.motoristas ?? [], estado?.servicios ?? []),
    [estado?.motoristas, estado?.servicios],
  );
  // El motorista marca a su nombre; los demás eligen entre los del día.
  const esMotorista = yo.rol === 'motorista';
  const conLista = !esMotorista && turnos.length > 0;

  const marcar = useMutation({
    mutationFn: ({ tipo, servicio, larga, motoristaId }: Marca) =>
      operar({
        tipo: tipo === 'salida' ? 'servicio.salida' : 'servicio.llegada',
        entidadId: servicio.id,
        versionPrevia: servicio.version,
        carga:
          tipo === 'llegada'
            ? { version: servicio.version, confirmar_larga: Boolean(larga) }
            : {
                version: servicio.version,
                ...(esMotorista && yo.empleado_id ? { motorista_id: yo.empleado_id } : {}),
                ...(conLista ? { motorista_id: motoristaId ?? null } : {}),
              },
      }),
    onSuccess: (r, { tipo, servicio }) => {
      setPendiente(null);
      if (r.encolada) {
        toast(
          'info',
          `${servicio.moto.nombre}: ${tipo} registrada en el dispositivo. Se envía al volver la señal.`,
        );
        return;
      }
      const s = r.entidad;
      toast(
        'exito',
        tipo === 'salida'
          ? `${s.moto.nombre} salió al agua`
          : `${s.moto.nombre} llegó: ${s.minutos_reales ?? 0} min${s.minutos_exceso > 0 ? `, exceso ${s.minutos_exceso} min` : ''}`,
      );
      if (tipo === 'llegada' && s.minutos_exceso > 0) cobrar(s.id);
    },
    onError: (error, marca) => {
      if (error instanceof ErrorApi && error.codigo === 'CONFIRMAR_DURACION') {
        setPendiente({ ...marca, larga: true });
        return;
      }
      setPendiente(null);
      if (error instanceof ErrorApi && error.codigo === 'SALDO_PENDIENTE') {
        toast('alerta', error.message);
        cobrar(marca.servicio.id);
        return;
      }
      toast('error', error instanceof Error ? error.message : 'No se pudo registrar');
    },
    onSettled: () => void consultas.invalidateQueries({ queryKey: CLAVE_JORNADA }),
  });

  const resumen = (m: Marca) =>
    m.larga
      ? `${m.servicio.moto.nombre} lleva más de 4 horas en el agua. Confirme que la llegada es correcta.`
      : m.tipo === 'salida'
        ? `${m.servicio.moto.nombre} sale ahora con ${m.servicio.minutos_contratados} min contratados. Arranca el cronómetro.${esMotorista ? ' La salida queda a su nombre.' : ''}`
        : `${m.servicio.moto.nombre} llega ahora. Se calculan los minutos reales y el exceso.`;

  return {
    pendiente,
    pedir: useCallback(
      (tipo: Marca['tipo'], servicio: ServicioRespuesta) =>
        setPendiente({ tipo, servicio, motoristaId: motoristaSugerido(servicio, turnos) }),
      [turnos],
    ),
    turnos,
    eligeMotorista: conLista && pendiente?.tipo === 'salida',
    motoristaId: pendiente?.motoristaId ?? null,
    elegirMotorista: useCallback(
      (id: string | null) => setPendiente((p) => (p ? { ...p, motoristaId: id } : p)),
      [],
    ),
    cancelar: useCallback(() => setPendiente(null), []),
    confirmar: () => {
      if (!pendiente) return;
      // Sin señal no hay servidor que pida confirmar la duración: se pregunta aquí con la misma regla.
      const { tipo, servicio, larga } = pendiente;
      const minutos = servicio.salida_en
        ? (reloj.ahoraCorregido().getTime() - Date.parse(servicio.salida_en)) / 60_000
        : 0;
      if (tipo === 'llegada' && !larga && Math.ceil(minutos) > MINUTOS_LARGA)
        setPendiente({ ...pendiente, larga: true });
      else marcar.mutate(pendiente);
    },
    cargando: marcar.isPending,
    titulo: pendiente?.tipo === 'salida' ? 'Marcar salida' : 'Marcar llegada',
    resumen: pendiente ? resumen(pendiente) : '',
  };
}
