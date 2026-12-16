// Pestaña «Servicios» de la playa: los servicios de la jornada en curso (los del propio usuario para
// MOT y VEN, por el alcance (p) de la API), con su estado y saldo; cada fila abre M-06.
import { Link } from 'react-router-dom';
import { EsqueletoFilas } from '../comun/componentes/Esqueleto.js';
import { EstadoVacio } from '../comun/componentes/EstadoVacio.js';
import { formatearHora, formatearMonto } from '../comun/formato.js';
import { IconoPendiente } from './componentes/SinConexion.js';
import { useJornada, useServiciosPendientes } from './hooks/useJornada.js';

const ESTADO: Record<string, string> = {
  vendido: 'Vendido',
  pagado: 'Pagado',
  en_agua: 'En el agua',
  finalizado: 'Finalizado',
  liquidado: 'Liquidado',
  anulado: 'Anulado',
};

export default function ServiciosHoy() {
  const { data: estado, isLoading } = useJornada();
  const pendientes = useServiciosPendientes();
  if (isLoading) return <EsqueletoFilas />;
  const servicios = [...(estado?.servicios ?? [])].sort((a, b) =>
    b.creado_en.localeCompare(a.creado_en),
  );
  if (servicios.length === 0)
    return <EstadoVacio icono="receipt_long" titulo="Aún no hay servicios hoy" />;
  return (
    <div className="space-y-2">
      <h1 className="text-lg font-semibold">Servicios de hoy</h1>
      <ul className="space-y-2">
        {servicios.map((s) => (
          <li key={s.id}>
            <Link
              to={`/playa/servicios/${s.id}`}
              className="superficie flex min-h-tactil items-center justify-between gap-3 p-3"
            >
              <span className="min-w-0">
                <span
                  className={`block font-medium ${s.estado === 'anulado' ? 'line-through text-slate-400' : ''}`}
                >
                  {s.moto.nombre} · {s.minutos_contratados} min
                </span>
                <span className="block text-xs text-slate-500">
                  {formatearHora(s.creado_en)} · {ESTADO[s.estado]}
                  {pendientes.has(s.id) ? <IconoPendiente /> : null}
                </span>
              </span>
              <span className="text-right">
                <span className="cifra block font-semibold">{formatearMonto(s.valor_total)}</span>
                {Number(s.saldo) > 0 && s.estado !== 'anulado' ? (
                  <span className="cifra block text-xs text-amber-700">
                    Saldo {formatearMonto(s.saldo)}
                  </span>
                ) : null}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
