// Salida y llegada (RF-017, RF-020). En la salida se elige la moto; al registrar una llegada con gente en la
// fila, el sistema propone al que sigue para la moto que quedó libre y pide confirmar, porque su tiempo empieza
// a correr. Si falta saldo, primero lleva al cobro; si el servicio duró más de 4 horas, pide confirmar la
// duración y reenvía con `confirmar_larga`. Sin señal la marca queda en la cola con la hora corregida (T152).
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router';
import type { MotoJornada, ServicioRespuesta } from '@malibu/contratos';
import { ErrorApi } from '../../comun/api/cliente.js';
import { useToast } from '../../comun/componentes/Toast.js';
import { useYo } from '../../comun/sesion/ContextoSesion.js';
import { CLAVE_JORNADA } from '../../comun/tiempo-real.js';
import { MINUTOS_LARGA } from '../../offline/optimista.js';
import { reloj } from '../../offline/reloj.js';
import { useOperacion } from '../../offline/useOperacion.js';
import { fila, motosLibres, nombreServicio } from '../fila.js';
import { useJornada } from './useJornada.js';

export type Marca = {
  tipo: 'salida' | 'llegada';
  servicio: ServicioRespuesta;
  larga?: boolean;
  /** Moto elegida para la salida. */
  motoId?: string | null;
  /** Motorista que acompaña al menor de edad; `null`, por definir. */
  menorId?: string | null;
  /** Moto que acaba de quedar libre: se propone al primero de la fila. */
  libre?: string;
};

const conSaldo = (s: ServicioRespuesta) => Number(s.saldo) > 0;

/** `alCobrar` abre el cobro del servicio; en la playa, la pantalla M-05, que recuerda la moto. */
export function useMarcas(alCobrar?: (servicioId: string) => void) {
  const consultas = useQueryClient();
  const navegar = useNavigate();
  const toast = useToast();
  const cobrar = (id: string, motoId?: string | null) => {
    if (alCobrar) alCobrar(id);
    else navegar(`/playa/servicios/${id}/cobro${motoId ? `?moto=${motoId}` : ''}`);
  };
  const [pendiente, setPendiente] = useState<Marca | null>(null);

  const operar = useOperacion();
  const yo = useYo();
  const { data: estado } = useJornada();
  // El motorista marca a su nombre.
  const esMotorista = yo.rol === 'motorista';
  const espera = fila(estado?.servicios ?? []);
  const libres = motosLibres(estado?.motos ?? []);

  const marcaDeSalida = (
    servicio: ServicioRespuesta,
    motoId: string | null,
    libre?: string,
  ): Marca => ({
    tipo: 'salida',
    servicio,
    motoId,
    menorId: servicio.motorista_menor?.id ?? null,
    ...(libre ? { libre } : {}),
  });

  /** Propone al primero de la fila para la moto que quedó libre. */
  const proponerTurno = (moto: { id: string; nombre: string }) => {
    const sigue = espera[0];
    if (sigue) setPendiente(marcaDeSalida(sigue, moto.id, moto.nombre));
  };

  const marcar = useMutation({
    mutationFn: ({ tipo, servicio, larga, motoId, menorId }: Marca) =>
      operar({
        tipo: tipo === 'salida' ? 'servicio.salida' : 'servicio.llegada',
        entidadId: servicio.id,
        versionPrevia: servicio.version,
        carga:
          tipo === 'llegada'
            ? { version: servicio.version, confirmar_larga: Boolean(larga) }
            : {
                version: servicio.version,
                ...(motoId ? { moto_id: motoId } : {}),
                ...(servicio.con_menor ? { motorista_menor_id: menorId ?? null } : {}),
                ...(esMotorista && yo.empleado_id ? { motorista_id: yo.empleado_id } : {}),
              },
      }),
    onSuccess: (r, { tipo, servicio, motoId }) => {
      setPendiente(null);
      const nombre =
        estado?.motos.find((m) => m.moto_id === motoId)?.nombre ?? nombreServicio(servicio);
      if (r.encolada) {
        toast(
          'info',
          `${nombre}: ${tipo} registrada en el dispositivo. Se envía al volver la señal.`,
        );
        if (tipo === 'llegada' && servicio.moto) proponerTurno(servicio.moto);
        return;
      }
      const s = r.entidad;
      toast(
        'exito',
        tipo === 'salida'
          ? `${nombreServicio(s)} salió al agua`
          : `${nombreServicio(s)} llegó: ${s.minutos_reales ?? 0} min${s.minutos_exceso > 0 ? `, exceso ${s.minutos_exceso} min` : ''}`,
      );
      if (tipo !== 'llegada') return;
      // Con exceso, primero se cobra; al volver del cobro se propone el turno (M-05).
      if (s.minutos_exceso > 0) cobrar(s.id);
      else if (s.moto) proponerTurno(s.moto);
    },
    onError: (error, marca) => {
      if (error instanceof ErrorApi && error.codigo === 'CONFIRMAR_DURACION') {
        setPendiente({ ...marca, larga: true });
        return;
      }
      setPendiente(null);
      if (error instanceof ErrorApi && error.codigo === 'SALDO_PENDIENTE') {
        toast('alerta', error.message);
        cobrar(marca.servicio.id, marca.motoId);
        return;
      }
      toast('error', error instanceof Error ? error.message : 'No se pudo registrar');
    },
    onSettled: () => void consultas.invalidateQueries({ queryKey: CLAVE_JORNADA }),
  });

  // Lo que se confirma es el servicio como está ahora, no como estaba al abrir la ventana.
  const actual = pendiente
    ? (estado?.servicios.find((s) => s.id === pendiente.servicio.id) ?? pendiente.servicio)
    : null;
  const esSalida = pendiente?.tipo === 'salida';
  const cobraAntes = esSalida && actual !== null && conSaldo(actual);
  // Una venta vieja puede traer su moto: también se ofrece.
  const opciones: Pick<MotoJornada, 'moto_id' | 'nombre'>[] =
    esSalida && actual?.moto && !libres.some((m) => m.moto_id === actual.moto!.id)
      ? [{ moto_id: actual.moto.id, nombre: actual.moto.nombre }, ...libres]
      : libres;

  const resumen = (m: Marca, s: ServicioRespuesta) => {
    if (m.larga)
      return `${nombreServicio(s)} lleva más de 4 horas en el agua. Confirme que la llegada es correcta.`;
    if (m.tipo === 'llegada')
      return `${nombreServicio(s)} llega ahora. Se calculan los minutos reales y el exceso.`;
    const quien = s.cliente_nombre ?? nombreServicio(s);
    const inicio = m.libre
      ? `${m.libre} quedó libre y sigue el turno de ${quien}, con ${s.minutos_contratados} min.`
      : `${quien}: ${s.minutos_contratados} min contratados.`;
    if (conSaldo(s)) return `${inicio} Primero se cobra el saldo y luego se marca la salida.`;
    return `${inicio} Al confirmar, el tiempo empieza a correr.${esMotorista ? ' La salida queda a su nombre.' : ''}`;
  };

  return {
    pendiente,
    servicio: actual,
    pedir: useCallback(
      (tipo: Marca['tipo'], servicio: ServicioRespuesta, motoId?: string) => {
        if (tipo === 'llegada') return setPendiente({ tipo, servicio });
        const unica = libres.length === 1 ? libres[0]!.moto_id : null;
        setPendiente(marcaDeSalida(servicio, motoId ?? servicio.moto?.id ?? unica));
      },
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [estado],
    ),
    /** Al volver del cobro del exceso: ofrece la moto que quedó libre. */
    proponerTurno,
    motos: opciones,
    motoristas: estado?.motoristas ?? [],
    /** Los demás de la fila, por si el primero no está listo. */
    fila: pendiente?.libre ? espera : [],
    elegir: useCallback(
      (cambio: Partial<Pick<Marca, 'motoId' | 'menorId'>>) =>
        setPendiente((p) => (p ? { ...p, ...cambio } : p)),
      [],
    ),
    elegirTurno: (id: string) => {
      const s = espera.find((x) => x.id === id);
      if (s && pendiente) setPendiente(marcaDeSalida(s, pendiente.motoId ?? null, pendiente.libre));
    },
    cancelar: useCallback(() => setPendiente(null), []),
    confirmar: () => {
      if (!pendiente || !actual) return;
      const { tipo, larga, motoId } = pendiente;
      if (cobraAntes) {
        setPendiente(null);
        cobrar(actual.id, motoId);
        return;
      }
      // Sin señal no hay servidor que pida confirmar la duración: se pregunta aquí con la misma regla.
      const minutos = actual.salida_en
        ? (reloj.ahoraCorregido().getTime() - Date.parse(actual.salida_en)) / 60_000
        : 0;
      if (tipo === 'llegada' && !larga && Math.ceil(minutos) > MINUTOS_LARGA)
        setPendiente({ ...pendiente, larga: true });
      else marcar.mutate({ ...pendiente, servicio: actual });
    },
    faltaMoto: esSalida && !opciones.some((m) => m.moto_id === pendiente?.motoId),
    cargando: marcar.isPending,
    titulo: !esSalida
      ? 'Marcar llegada'
      : pendiente?.libre
        ? 'Sigue el turno de la fila'
        : 'Marcar salida',
    textoConfirmar: !esSalida
      ? 'Marcar llegada'
      : cobraAntes
        ? 'Cobrar y dar salida'
        : 'Marcar salida',
    resumen: pendiente && actual ? resumen(pendiente, actual) : '',
  };
}
