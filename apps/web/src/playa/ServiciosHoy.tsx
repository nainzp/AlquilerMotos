// Pestaña «Servicios» de la playa: los servicios de la jornada en curso (los del propio usuario para
// MOT y VEN, por el alcance (p) de la API), con su estado, saldo, horas de salida y llegada y si llevan dron;
// cada fila abre M-06. Arriba, el tiempo total de uso de cada moto.
import { Link } from 'react-router';
import { EsqueletoFilas } from '../comun/componentes/Esqueleto.js';
import { EstadoVacio } from '../comun/componentes/EstadoVacio.js';
import { formatearHora, formatearMonto } from '../comun/formato.js';
import { IconoPendiente } from './componentes/SinConexion.js';
import { InsigniaDron, InsigniaMenor } from './componentes/Distintivos.js';
import { UsoDeMotos } from './componentes/UsoDeMotos.js';
import { duracion, nombreServicio, totalDe } from './fila.js';
import { useAhora } from './hooks/useCronometro.js';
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
  const ahora = useAhora(estado?.servicios.some((s) => s.estado === 'en_agua') ?? false);
  if (isLoading) return <EsqueletoFilas />;
  const servicios = [...(estado?.servicios ?? [])].sort((a, b) =>
    b.creado_en.localeCompare(a.creado_en),
  );
  if (servicios.length === 0)
    return <EstadoVacio icono="receipt_long" titulo="Aún no hay servicios hoy" />;
  return (
    <div className="space-y-2">
      <h1 className="text-lg font-semibold">Servicios de hoy</h1>
      <UsoDeMotos servicios={servicios} ahora={ahora} />
      <ul className="space-y-2">
        {servicios.map((s) => (
          <li key={s.id}>
            <Link
              to={`/playa/servicios/${s.id}`}
              className="superficie flex min-h-tactil items-center justify-between gap-3 p-3"
            >
              <span className="min-w-0">
                <span
                  className={`block font-medium ${s.estado === 'anulado' ? 'line-through text-slate-500' : ''}`}
                >
                  {nombreServicio(s)} · {s.minutos_contratados} min
                </span>
                <span className="block text-xs text-slate-500">
                  {!s.moto && s.estado !== 'anulado' ? 'En la fila · ' : null}
                  {ESTADO[s.estado]}
                  {pendientes.has(s.id) ? <IconoPendiente /> : null}
                </span>
                {s.salida_en ? (
                  <span className="mt-0.5 block text-xs text-slate-700">
                    Salió <span className="cifra">{formatearHora(s.salida_en)}</span>
                    {s.llegada_en ? (
                      <>
                        {' '}
                        · llegó <span className="cifra">{formatearHora(s.llegada_en)}</span> · uso{' '}
                        <span className="cifra font-semibold">
                          {duracion(s.minutos_reales ?? 0)}
                        </span>
                      </>
                    ) : null}
                  </span>
                ) : null}
                {s.dron || s.con_menor ? (
                  <span className="mt-1 flex flex-wrap gap-1">
                    <InsigniaDron servicio={s} />
                    <InsigniaMenor servicio={s} />
                  </span>
                ) : null}
              </span>
              <span className="text-right">
                <span className="cifra block font-semibold">{formatearMonto(totalDe(s))}</span>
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
