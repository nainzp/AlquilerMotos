// El cliente no quiso esperar: una reserva sin pagos se retira de la fila sin autorización del administrador,
// con su motivo. Si ya pagó algo, se anula por el camino de siempre (RN-18). Exige señal.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ServicioRespuesta } from '@malibu/contratos';
import { api } from '../../comun/api/cliente.js';
import { ModalConfirmacion } from '../../comun/componentes/ModalConfirmacion.js';
import { useToast } from '../../comun/componentes/Toast.js';
import { CLAVE_JORNADA } from '../../comun/tiempo-real.js';
import { nombreServicio } from '../fila.js';

export const retirable = (s: ServicioRespuesta): boolean =>
  s.es_reserva && s.salida_en === null && s.estado === 'vendido' && Number(s.pagado) === 0;

export function RetirarDeLaFila({
  servicio,
  alCerrar,
  alRetirar,
}: {
  servicio: ServicioRespuesta;
  alCerrar: () => void;
  alRetirar?: () => void;
}) {
  const toast = useToast();
  const consultas = useQueryClient();
  const retirar = useMutation({
    mutationFn: (motivo: string) =>
      api.post(
        `/servicios/${servicio.id}/retirar`,
        { version: servicio.version, motivo },
        { esquema: ServicioRespuesta },
      ),
    onSuccess: () => {
      toast('exito', 'Retirado de la fila');
      void consultas.invalidateQueries({ queryKey: CLAVE_JORNADA });
      void consultas.invalidateQueries({ queryKey: ['servicios'] });
      alCerrar();
      alRetirar?.();
    },
    onError: (e) => {
      toast('error', e.message);
      void consultas.invalidateQueries({ queryKey: CLAVE_JORNADA });
      alCerrar();
    },
  });
  return (
    <ModalConfirmacion
      abierto
      titulo="Retirar de la fila"
      resumen={`${nombreServicio(servicio)} pierde su turno y el contrato queda anulado.`}
      textoConfirmar="Retirar"
      variante="peligro"
      pedirMotivo
      motivoMinimo={15}
      cargando={retirar.isPending}
      alConfirmar={(motivo) => retirar.mutate(motivo ?? '')}
      alCancelar={alCerrar}
    />
  );
}
