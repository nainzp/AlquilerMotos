// T102 · O-04 Servicios (RF-015, SRS 7.4): filtros por rango de fechas (≤ 31 días), moto, estado,
// novedad y saldo; KPIs del filtro; tabla con las columnas de la planilla y exportación a Excel
// (≤ 366 días). Cada fila abre O-05 en un panel lateral.
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import {
  ListadoServicios,
  MotoRespuesta,
  Paginado,
  type ServicioRespuesta,
} from '@malibu/contratos';
import { api } from '../../comun/api/cliente.js';
import { BarraFiltros } from '../../comun/componentes/BarraFiltros.js';
import { Boton } from '../../comun/componentes/Boton.js';
import { EsqueletoFilas } from '../../comun/componentes/Esqueleto.js';
import { EstadoVacio } from '../../comun/componentes/EstadoVacio.js';
import { type Columna, Tabla, type TamanoPagina } from '../../comun/componentes/Tabla.js';
import { TarjetaKpi } from '../../comun/componentes/TarjetaKpi.js';
import { useToast } from '../../comun/componentes/Toast.js';
import { formatearFecha, formatearHora, formatearMonto } from '../../comun/formato.js';
import { regresoAlCierre } from '../../comun/resolucion/reglas.js';
import { useSesion } from '../../comun/sesion/ContextoSesion.js';
import { UsoDeMotos } from '../../playa/componentes/UsoDeMotos.js';
import { duracion } from '../../playa/fila.js';
import { useAhora } from '../../playa/hooks/useCronometro.js';
import { useJornada } from '../../playa/hooks/useJornada.js';
import { fechaNegocio } from '../../playa/logica.js';
import { Encabezado } from '../comun/Encabezado.js';
import { consulta } from '../comun/formularios.js';
import { fechaInicial } from '../comun/jornada.js';
import { exportar } from '../comun/listado.js';
import { PanelServicio, TEXTO_ESTADO } from './PanelServicio.js';

export interface FiltrosServicios {
  desde: string;
  hasta: string;
  moto_id: string;
  estado: string;
  con_novedad: string;
  con_saldo: string;
}

export const DIAS_PANTALLA = 31;

/** Días entre dos fechas locales, contando ambas. */
export function diasDelRango(desde: string, hasta: string): number {
  return (
    Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000) +
    1
  );
}

/** Problema del rango antes de consultar (RF-015), o `null`. */
export function problemaRango(
  f: Pick<FiltrosServicios, 'desde' | 'hasta'>,
  maximo = DIAS_PANTALLA,
): string | null {
  if (!f.desde || !f.hasta) return 'Indique el rango de fechas';
  const dias = diasDelRango(f.desde, f.hasta);
  if (dias < 1) return 'La fecha final es anterior a la inicial';
  if (dias > maximo) return `El rango admite hasta ${maximo} días`;
  return null;
}

const hoy = () => fechaNegocio(new Date());
const inicial = (fecha = hoy()): FiltrosServicios => ({
  desde: fecha,
  hasta: fecha,
  moto_id: '',
  estado: '',
  con_novedad: '',
  con_saldo: '',
});

const ETIQUETAS: Record<keyof FiltrosServicios, string> = {
  desde: 'Desde',
  hasta: 'Hasta',
  moto_id: 'Moto',
  estado: 'Estado',
  con_novedad: 'Novedad',
  con_saldo: 'Saldo',
};

export default function Servicios() {
  const { tienePermiso } = useSesion();
  const toast = useToast();
  const navegar = useNavigate();
  // `?fecha=…&servicio=…` abre un caso concreto (enlaces del cierre y de los avisos).
  const [enlace] = useSearchParams();
  const [filtros, setFiltros] = useState<FiltrosServicios>(() =>
    inicial(fechaInicial(window.location.search, hoy())),
  );
  const [borrador, setBorrador] = useState<FiltrosServicios>(filtros);
  const [pagina, setPagina] = useState(1);
  const [tamano, setTamano] = useState<TamanoPagina>(25);
  const [abierto, setAbierto] = useState<string | null>(() => enlace.get('servicio'));
  const regreso = regresoAlCierre(`?${enlace.toString()}`);

  const motos = useQuery({
    queryKey: ['motos', 'opciones'],
    queryFn: () => api.get('/motos?tamano=50', { esquema: Paginado(MotoRespuesta) }),
  });
  const problema = problemaRango(filtros);
  const { data: estado } = useJornada();
  const soloHoy = filtros.desde === filtros.hasta && filtros.desde === estado?.jornada.fecha;
  const ahora = useAhora(estado?.servicios.some((s) => s.estado === 'en_agua') ?? false);
  const parametros = Object.fromEntries(Object.entries(filtros).map(([k, v]) => [k, v || null]));
  const qs = consulta({ ...parametros, pagina, tamano });
  const listado = useQuery({
    queryKey: ['servicios', qs],
    enabled: !problema,
    queryFn: () => api.get(`/servicios${qs}`, { esquema: ListadoServicios }),
  });

  const columnas: Columna<ServicioRespuesta>[] = [
    {
      clave: 'venta',
      titulo: 'Venta',
      celda: (s) => (
        <span className="cifra">
          {filtros.desde !== filtros.hasta ? `${formatearFecha(s.creado_en)} ` : ''}
          {formatearHora(s.creado_en)}
        </span>
      ),
    },
    {
      clave: 'moto',
      titulo: 'Moto',
      celda: (s) => s.moto?.nombre ?? <span className="text-slate-500">En la fila</span>,
    },
    { clave: 'cliente', titulo: 'Cliente', celda: (s) => s.cliente_nombre ?? '—' },
    { clave: 'plan', titulo: 'Plan', celda: (s) => s.plan.nombre },
    { clave: 'contratados', titulo: 'Min.', numerica: true, celda: (s) => s.minutos_contratados },
    {
      clave: 'salida',
      titulo: 'Salida',
      celda: (s) => (s.salida_en ? formatearHora(s.salida_en) : '—'),
    },
    {
      clave: 'llegada',
      titulo: 'Llegada',
      celda: (s) => (s.llegada_en ? formatearHora(s.llegada_en) : '—'),
    },
    {
      clave: 'reales',
      titulo: 'Tiempo de uso',
      numerica: true,
      celda: (s) => (s.minutos_reales === null ? '—' : duracion(s.minutos_reales)),
    },
    {
      clave: 'exceso',
      titulo: 'Exceso',
      numerica: true,
      celda: (s) =>
        s.minutos_exonerados > 0 ? `${s.minutos_exonerados} sin cobro` : s.minutos_exceso,
    },
    {
      clave: 'alquiler',
      titulo: 'Alquiler',
      numerica: true,
      celda: (s) => formatearMonto(s.valor_total),
    },
    {
      clave: 'dron',
      titulo: 'Dron',
      numerica: true,
      celda: (s) => (s.dron ? formatearMonto(s.dron.valor) : '—'),
    },
    { clave: 'pagado', titulo: 'Pagado', numerica: true, celda: (s) => formatearMonto(s.pagado) },
    {
      clave: 'saldo',
      titulo: 'Saldo',
      numerica: true,
      celda: (s) => (
        <span className={Number(s.saldo) > 0 && s.estado !== 'anulado' ? 'text-amber-700' : ''}>
          {formatearMonto(s.saldo)}
        </span>
      ),
    },
    {
      clave: 'estado',
      titulo: 'Estado',
      celda: (s) => (
        <span className={s.estado === 'anulado' ? 'text-slate-500 line-through' : ''}>
          {TEXTO_ESTADO[s.estado]}
          {s.con_novedad ? ' · novedad' : ''}
          {s.con_menor ? ' · menor' : ''}
        </span>
      ),
    },
    { clave: 'motorista', titulo: 'Motorista', celda: (s) => s.motorista?.nombre ?? '—' },
    { clave: 'vendedor', titulo: 'Vendedor', celda: (s) => s.vendedor?.nombre ?? '—' },
    {
      clave: 'ver',
      titulo: '',
      celda: (s) => (
        <button
          type="button"
          className="rounded px-2 py-1 text-sm font-medium text-primario hover:bg-sky-50"
          onClick={() => setAbierto(s.id)}
        >
          Ver
        </button>
      ),
    },
  ];

  const campo = (clave: keyof FiltrosServicios) => ({
    value: borrador[clave],
    onChange: (e: { target: { value: string } }) =>
      setBorrador({ ...borrador, [clave]: e.target.value }),
    className: 'mt-1 block rounded-lg border-campo text-sm',
  });
  const base = inicial();
  const activos = (Object.keys(filtros) as (keyof FiltrosServicios)[])
    .filter((k) => filtros[k] && filtros[k] !== base[k])
    .map((k) => ({
      clave: k,
      etiqueta: `${ETIQUETAS[k]}: ${
        k === 'moto_id'
          ? (motos.data?.datos.find((m) => m.id === filtros[k])?.nombre ?? '…')
          : k === 'estado'
            ? TEXTO_ESTADO[filtros[k] as ServicioRespuesta['estado']]
            : k === 'desde' || k === 'hasta'
              ? formatearFecha(filtros[k])
              : filtros[k] === 'true'
                ? 'sí'
                : 'no'
      }`,
    }));
  const kpis = listado.data?.kpis;

  return (
    <div className="space-y-4">
      <Encabezado
        titulo="Servicios"
        descripcion="Ventas, tiempos y cobros por moto"
        acciones={
          tienePermiso('M07', 'E') ? (
            <Boton
              variante="secundario"
              icono="download"
              disabled={problemaRango(filtros, 366) !== null}
              onClick={() =>
                void exportar('/servicios', parametros).catch(() =>
                  toast('error', 'No se pudo exportar'),
                )
              }
            >
              Exportar
            </Boton>
          ) : null
        }
      />
      <BarraFiltros
        activos={activos}
        alAplicar={() => {
          setFiltros(borrador);
          setPagina(1);
        }}
        alLimpiar={() => {
          setBorrador(inicial());
          setFiltros(inicial());
          setPagina(1);
        }}
        alQuitar={(clave) => {
          const sin = { ...filtros, [clave]: base[clave as keyof FiltrosServicios] };
          setBorrador(sin);
          setFiltros(sin);
          setPagina(1);
        }}
      >
        <label className="text-sm">
          <span className="text-slate-600">Desde</span>
          <input type="date" {...campo('desde')} />
        </label>
        <label className="text-sm">
          <span className="text-slate-600">Hasta</span>
          <input type="date" {...campo('hasta')} />
        </label>
        <label className="text-sm">
          <span className="text-slate-600">Moto</span>
          <select {...campo('moto_id')}>
            <option value="">Todas</option>
            {(motos.data?.datos ?? []).map((m) => (
              <option key={m.id} value={m.id}>
                {m.nombre}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="text-slate-600">Estado</span>
          <select {...campo('estado')}>
            <option value="">Todos</option>
            {Object.entries(TEXTO_ESTADO).map(([v, t]) => (
              <option key={v} value={v}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="text-slate-600">Novedad</span>
          <select {...campo('con_novedad')}>
            <option value="">Todas</option>
            <option value="true">Con novedad</option>
            <option value="false">Sin novedad</option>
          </select>
        </label>
        <label className="text-sm">
          <span className="text-slate-600">Saldo</span>
          <select {...campo('con_saldo')}>
            <option value="">Todos</option>
            <option value="true">Con saldo</option>
            <option value="false">Sin saldo</option>
          </select>
        </label>
      </BarraFiltros>

      {problema ? (
        <p role="alert" className="text-sm text-amber-700">
          {problema}
        </p>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
        <TarjetaKpi rotulo="Servicios" icono="receipt_long" valor={String(kpis?.servicios ?? 0)} />
        <TarjetaKpi rotulo="En el agua" icono="kayaking" valor={String(kpis?.en_agua ?? 0)} />
        <TarjetaKpi rotulo="Vendido" icono="sell" valor={formatearMonto(kpis?.valor_total ?? 0)} />
        <TarjetaKpi rotulo="Dron" icono="toys_fan" valor={formatearMonto(kpis?.dron ?? 0)} />
        <TarjetaKpi
          rotulo="Recaudado"
          icono="payments"
          tono="exito"
          valor={formatearMonto(kpis?.pagado ?? 0)}
        />
        <TarjetaKpi
          rotulo="Saldo por cobrar"
          icono="pending"
          tono="alerta"
          valor={formatearMonto(kpis?.saldo ?? 0)}
        />
      </div>

      {/* El uso por moto sale de la jornada en curso, completa: la tabla va por páginas. */}
      {soloHoy && estado ? <UsoDeMotos servicios={estado.servicios} ahora={ahora} /> : null}
      {listado.isPending && !problema ? (
        <EsqueletoFilas />
      ) : (
        <Tabla
          columnas={columnas}
          filas={listado.data?.datos ?? []}
          claveFila={(s) => s.id}
          total={listado.data?.total ?? 0}
          pagina={pagina}
          tamano={tamano}
          alCambiarPagina={setPagina}
          alCambiarTamano={(t) => {
            setTamano(t);
            setPagina(1);
          }}
          vacio={<EstadoVacio icono="receipt_long" titulo="No hay servicios con estos filtros" />}
        />
      )}
      {abierto ? (
        <PanelServicio
          id={abierto}
          alCerrar={() => setAbierto(null)}
          alSaldar={regreso ? () => navegar(regreso.ruta) : undefined}
        />
      ) : null}
    </div>
  );
}
