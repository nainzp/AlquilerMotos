// T167 · Campana del encabezado (RF-052, SRS 7.7): contador de no leídas, lista con enlaces y marcar como
// leída; se actualiza con `notificacion.nueva` y muestra como *toast* las novedades a JP y ADM.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import {
  ListadoNotificaciones,
  NotificacionesLeidas,
  type NotificacionRespuesta,
} from '@malibu/contratos';
import { api } from '../api/cliente.js';
import { CLAVE_NOTIFICACIONES, destinoDe, saleComoToast, textoContador } from '../avisos.js';
import { formatearFecha, formatearHora } from '../formato.js';
import { useSesion, useYo } from '../sesion/ContextoSesion.js';
import { Icono } from './Icono.js';
import { useToast } from './Toast.js';

const ICONO: Record<string, string> = {
  vencido: 'alarm',
  novedad: 'report',
  novedad_por_aprobar: 'report',
  novedad_resuelta: 'task_alt',
  devolucion: 'undo',
  tanqueo_por_aprobar: 'local_gas_station',
  descuadre: 'point_of_sale',
  firma_pendiente: 'draw',
  jornada_cerrada: 'event_available',
  liquidacion_dueno: 'payments',
  transferencia: 'send_money',
  dispositivo_rezagado: 'sync_problem',
  reporte: 'bar_chart',
};

const momento = (iso: string) => {
  const fecha = formatearFecha(iso);
  const hora = formatearHora(iso);
  return fecha === formatearFecha(new Date()) ? hora : `${fecha} ${hora}`;
};

export function Campana() {
  const yo = useYo();
  const { tiempoReal } = useSesion();
  const consultas = useQueryClient();
  const navegar = useNavigate();
  const { pathname } = useLocation();
  const toast = useToast();
  const [abierta, setAbierta] = useState(false);
  const contenedor = useRef<HTMLDivElement>(null);
  const lista = useQuery({
    queryKey: CLAVE_NOTIFICACIONES,
    queryFn: () => api.get('/notificaciones', { esquema: ListadoNotificaciones }),
  });
  const sinLeer = lista.data?.no_leidas ?? 0;

  useEffect(() => {
    if (!tiempoReal) return;
    return tiempoReal.escuchar<{ tipo: string; titulo: string }>(
      'notificacion.nueva',
      (n) => {
        void consultas.invalidateQueries({ queryKey: CLAVE_NOTIFICACIONES });
        if (saleComoToast(n.tipo, yo.rol)) toast('alerta', n.titulo);
      },
      'aviso:notificacion',
    );
  }, [tiempoReal, consultas, toast, yo.rol]);

  useEffect(() => {
    if (!abierta) return;
    const cerrar = (e: Event) => {
      if (
        e instanceof KeyboardEvent
          ? e.key === 'Escape'
          : !contenedor.current?.contains(e.target as Node)
      )
        setAbierta(false);
    };
    document.addEventListener('pointerdown', cerrar);
    document.addEventListener('keydown', cerrar);
    return () => {
      document.removeEventListener('pointerdown', cerrar);
      document.removeEventListener('keydown', cerrar);
    };
  }, [abierta]);

  const leer = useMutation({
    mutationFn: (id: string | null) =>
      api.post(id ? `/notificaciones/${id}/leer` : '/notificaciones/leer', undefined, {
        esquema: NotificacionesLeidas,
      }),
    onSettled: () => void consultas.invalidateQueries({ queryKey: CLAVE_NOTIFICACIONES }),
  });

  const abrir = (n: NotificacionRespuesta) => {
    if (!n.leida) leer.mutate(n.id);
    const destino = destinoDe(n, yo.rol, pathname.startsWith('/playa'));
    if (destino) {
      setAbierta(false);
      navegar(destino);
    }
  };

  return (
    <div ref={contenedor} className="relative">
      <button
        type="button"
        aria-label={sinLeer > 0 ? `Notificaciones: ${sinLeer} sin leer` : 'Notificaciones'}
        aria-expanded={abierta}
        aria-haspopup="dialog"
        onClick={() => setAbierta((v) => !v)}
        className="relative flex min-h-tactil min-w-[48px] items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
      >
        <Icono nombre="notifications" />
        {sinLeer > 0 ? (
          <span
            aria-hidden
            data-tono="peligro"
            className="cifra absolute right-1 top-1.5 min-w-[18px] rounded-full bg-rose-700 px-1 text-center text-[11px] font-bold leading-[18px] text-white"
          >
            {textoContador(sinLeer)}
          </span>
        ) : null}
      </button>
      {abierta ? (
        <div
          role="dialog"
          aria-label="Notificaciones"
          className="fixed inset-x-2 top-14 z-50 flex max-h-[70dvh] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:w-96"
        >
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2">
            <h2 className="text-sm font-semibold">Notificaciones</h2>
            <button
              type="button"
              disabled={sinLeer === 0 || leer.isPending}
              onClick={() => leer.mutate(null)}
              className="min-h-[40px] text-sm font-medium text-primario disabled:text-slate-400"
            >
              Marcar todas como leídas
            </button>
          </div>
          {lista.isError ? (
            <p className="px-4 py-8 text-center text-sm text-slate-500">
              No se pudieron cargar. Revise la conexión.
            </p>
          ) : !lista.data?.datos.length ? (
            <p className="px-4 py-8 text-center text-sm text-slate-500">
              {lista.isLoading ? 'Cargando…' : 'No tiene notificaciones en los últimos 30 días.'}
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 overflow-y-auto">
              {lista.data.datos.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => abrir(n)}
                    className={`flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-slate-50 ${n.leida ? '' : 'bg-sky-50/60'}`}
                  >
                    <Icono
                      nombre={ICONO[n.tipo] ?? 'notifications'}
                      className={n.leida ? 'text-slate-400' : 'text-primario'}
                    />
                    <span className="min-w-0 flex-1">
                      <span
                        className={`block text-sm ${n.leida ? 'text-slate-600' : 'font-semibold text-slate-900'}`}
                      >
                        {n.titulo}
                        {n.leida ? null : <span className="sr-only"> (sin leer)</span>}
                      </span>
                      {n.cuerpo ? (
                        <span className="block text-sm text-slate-600">{n.cuerpo}</span>
                      ) : null}
                      <span className="cifra block text-xs text-slate-500">
                        {momento(n.creada_en)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
