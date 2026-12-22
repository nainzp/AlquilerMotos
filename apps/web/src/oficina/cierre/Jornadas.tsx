// T143 · O-19 Jornadas (SRS 7.4): historial de jornadas con su estado, servicios, total vendido,
// diferencia de caja y quién la cerró; cada fila abre su cierre. Lo ven el administrador y la secretaria.
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { JornadaHistorial, Paginado } from '@malibu/contratos';
import { api } from '../../comun/api/cliente.js';
import { EsqueletoFilas } from '../../comun/componentes/Esqueleto.js';
import { EstadoVacio } from '../../comun/componentes/EstadoVacio.js';
import { Tabla, type TamanoPagina } from '../../comun/componentes/Tabla.js';
import { formatearFecha, formatearHora, formatearMonto } from '../../comun/formato.js';
import { Selector } from '../comun/Campo.js';
import { Encabezado } from '../comun/Encabezado.js';
import { ESTADO_JORNADA } from './cierre.js';

type EstadoJornada = JornadaHistorial['estado'];

const CLASE_ESTADO: Record<EstadoJornada, string> = {
  abierta: 'bg-sky-50 text-sky-800',
  en_cierre: 'bg-amber-50 text-amber-700',
  revisada: 'bg-amber-50 text-amber-700',
  conciliada: 'bg-amber-50 text-amber-700',
  cerrada: 'bg-emerald-50 text-emerald-700',
};

export default function Jornadas() {
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [estado, setEstado] = useState<EstadoJornada | ''>('');
  const [pagina, setPagina] = useState(1);
  const [tamano, setTamano] = useState<TamanoPagina>(25);
  const qs = new URLSearchParams({
    pagina: String(pagina),
    tamano: String(tamano),
    ...(desde ? { desde } : {}),
    ...(hasta ? { hasta } : {}),
    ...(estado ? { estado } : {}),
  }).toString();
  const jornadas = useQuery({
    queryKey: ['jornadas', 'historial', qs],
    queryFn: () => api.get(`/jornadas?${qs}`, { esquema: Paginado(JornadaHistorial) }),
  });
  const filtrar = (f: () => void) => {
    f();
    setPagina(1);
  };

  return (
    <div className="space-y-4">
      <Encabezado
        titulo="Jornadas"
        descripcion="Historial de jornadas con sus cifras y su cierre"
        acciones={
          <>
            <label className="text-sm">
              <span className="sr-only">Desde</span>
              <input
                type="date"
                aria-label="Desde"
                className="rounded-lg border-campo text-sm"
                value={desde}
                onChange={(e) => filtrar(() => setDesde(e.target.value))}
              />
            </label>
            <label className="text-sm">
              <span className="sr-only">Hasta</span>
              <input
                type="date"
                aria-label="Hasta"
                className="rounded-lg border-campo text-sm"
                value={hasta}
                onChange={(e) => filtrar(() => setHasta(e.target.value))}
              />
            </label>
            <Selector
              id="estado"
              etiqueta="Estado"
              value={estado}
              onChange={(e) => filtrar(() => setEstado(e.target.value as EstadoJornada | ''))}
              opciones={[
                { valor: '', texto: 'Todos' },
                ...Object.entries(ESTADO_JORNADA).map(([valor, texto]) => ({ valor, texto })),
              ]}
            />
          </>
        }
      />
      {jornadas.isLoading ? (
        <EsqueletoFilas />
      ) : jornadas.isError ? (
        <EstadoVacio
          icono="error"
          titulo="No se pudieron cargar las jornadas"
          mensaje={jornadas.error.message}
        />
      ) : (
        <Tabla<JornadaHistorial>
          filas={jornadas.data?.datos ?? []}
          total={jornadas.data?.total ?? 0}
          pagina={pagina}
          tamano={tamano}
          alCambiarPagina={setPagina}
          alCambiarTamano={(t) => filtrar(() => setTamano(t))}
          claveFila={(j) => j.id}
          vacio="No hay jornadas con esos filtros"
          columnas={[
            {
              clave: 'fecha',
              titulo: 'Fecha',
              celda: (j) => <span className="font-medium">{formatearFecha(j.fecha)}</span>,
            },
            {
              clave: 'estado',
              titulo: 'Estado',
              celda: (j) => (
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${CLASE_ESTADO[j.estado]}`}
                >
                  {ESTADO_JORNADA[j.estado]}
                  {j.version_liquidacion > 0 ? ` · v${j.version_liquidacion}` : ''}
                </span>
              ),
            },
            { clave: 'servicios', titulo: 'Servicios', numerica: true, celda: (j) => j.servicios },
            {
              clave: 'vendido',
              titulo: 'Vendido',
              numerica: true,
              celda: (j) => (j.vendido !== null ? formatearMonto(j.vendido) : '—'),
            },
            {
              clave: 'diferencia',
              titulo: 'Diferencia de caja',
              numerica: true,
              celda: (j) =>
                j.diferencia_caja === null ? (
                  '—'
                ) : (
                  <span
                    className={
                      Number(j.diferencia_caja) === 0 ? 'text-emerald-700' : 'text-rose-700'
                    }
                  >
                    {formatearMonto(j.diferencia_caja)}
                  </span>
                ),
            },
            {
              clave: 'cerrada',
              titulo: 'Cerrada por',
              celda: (j) =>
                j.cerrada_por && j.cerrada_en
                  ? `${j.cerrada_por} · ${formatearHora(j.cerrada_en)}`
                  : '—',
            },
            {
              clave: 'acciones',
              titulo: '',
              celda: (j) => (
                <Link
                  to={`/admin/cierre?fecha=${j.fecha}`}
                  className="text-sm font-semibold text-primario hover:underline"
                >
                  Ver cierre
                </Link>
              ),
            },
          ]}
        />
      )}
    </div>
  );
}
