// T082 · O-18 Auditoría (RF-060): bitácora de cambios con filtros (rango, usuario, tabla, acción,
// registro), modal con la diferencia antes y después resaltada, pestaña de eventos de seguridad y
// exportación a Excel con los mismos filtros.
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  EventoSeguridad,
  Paginado,
  type RegistroAuditoria,
  RegistroAuditoria as EsquemaRegistro,
  UsuarioRespuesta,
} from '@malibu/contratos';
import { api } from '../../comun/api/cliente.js';
import { BarraFiltros } from '../../comun/componentes/BarraFiltros.js';
import { Boton } from '../../comun/componentes/Boton.js';
import { useFondo } from '../../comun/componentes/cierre.js';
import { EsqueletoFilas } from '../../comun/componentes/Esqueleto.js';
import { Icono } from '../../comun/componentes/Icono.js';
import { type Columna, Tabla, type TamanoPagina } from '../../comun/componentes/Tabla.js';
import { useToast } from '../../comun/componentes/Toast.js';
import { formatearFecha, formatearHora } from '../../comun/formato.js';
import { useSesion } from '../../comun/sesion/ContextoSesion.js';
import { AccionFila, Encabezado } from '../comun/Encabezado.js';
import { consulta, diferencias } from '../comun/formularios.js';
import { exportar } from '../comun/listado.js';

const ACCIONES = { I: 'Creación', U: 'Cambio', D: 'Borrado' } as const;
const instante = (v: string) => `${formatearFecha(v)} ${formatearHora(v)}`;
const mostrar = (v: unknown) =>
  v === null || v === undefined ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v);

type Filtros = {
  desde: string;
  hasta: string;
  usuario_id: string;
  tabla: string;
  accion: string;
  registro_id: string;
  tipo: string;
};
const SIN_FILTROS: Filtros = {
  desde: '',
  hasta: '',
  usuario_id: '',
  tabla: '',
  accion: '',
  registro_id: '',
  tipo: '',
};

/** «aaaa-mm-ddThh:mm» local → ISO con zona, como espera la API. */
const aIso = (local: string) => (local ? new Date(local).toISOString() : null);

function ModalDiferencia({
  registro,
  alCerrar,
}: {
  registro: RegistroAuditoria;
  alCerrar: () => void;
}) {
  const filas = diferencias(registro.antes, registro.despues);
  const fondo = useFondo(alCerrar);
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      {...fondo}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Detalle del cambio"
        className="superficie max-h-[85vh] w-full max-w-3xl overflow-y-auto p-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">
              {ACCIONES[registro.accion]} en {registro.tabla}
            </h2>
            <p className="text-sm text-slate-500">
              {instante(registro.ocurrido_en)} · {registro.usuario ?? 'Sistema'}
              {registro.motivo ? ` · Motivo: ${registro.motivo}` : ''}
            </p>
          </div>
          <button
            type="button"
            aria-label="Cerrar"
            onClick={alCerrar}
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
          >
            <Icono nombre="close" />
          </button>
        </div>
        <table className="mt-4 w-full text-sm">
          <thead className="text-left text-[11px] uppercase tracking-wider text-slate-500">
            <tr>
              <th className="py-2 pr-3">Campo</th>
              <th className="py-2 pr-3">Antes</th>
              <th className="py-2">Después</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filas.map((f) => (
              <tr key={f.campo} className={f.cambio ? 'bg-amber-50' : ''}>
                <td className="py-1.5 pr-3 font-medium text-slate-700">
                  {f.cambio ? <span className="sr-only">Cambió: </span> : null}
                  {f.campo}
                </td>
                <td
                  className={`cifra break-all py-1.5 pr-3 ${f.cambio ? 'text-rose-700 line-through' : 'text-slate-500'}`}
                >
                  {mostrar(f.antes)}
                </td>
                <td
                  className={`cifra break-all py-1.5 ${f.cambio ? 'font-semibold text-emerald-700' : 'text-slate-500'}`}
                >
                  {mostrar(f.despues)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function Auditoria() {
  const { tienePermiso } = useSesion();
  const toast = useToast();
  const [pestana, setPestana] = useState<'cambios' | 'seguridad'>('cambios');
  const [borrador, setBorrador] = useState<Filtros>(SIN_FILTROS);
  const [filtros, setFiltros] = useState<Filtros>(SIN_FILTROS);
  const [pagina, setPagina] = useState(1);
  const [tamano, setTamano] = useState<TamanoPagina>(25);
  const [detalle, setDetalle] = useState<RegistroAuditoria | null>(null);

  const usuarios = useQuery({
    queryKey: ['usuarios', 'opciones'],
    queryFn: () => api.get('/usuarios?tamano=50', { esquema: Paginado(UsuarioRespuesta) }),
  });
  const parametros = {
    desde: aIso(filtros.desde),
    hasta: aIso(filtros.hasta),
    usuario_id: filtros.usuario_id || null,
    ...(pestana === 'cambios'
      ? {
          tabla: filtros.tabla || null,
          accion: filtros.accion || null,
          registro_id: filtros.registro_id || null,
        }
      : { tipo: filtros.tipo || null }),
  };
  const ruta = pestana === 'cambios' ? '/auditoria' : '/auditoria/eventos-seguridad';
  const qs = consulta({ ...parametros, pagina, tamano });
  const cambios = useQuery({
    queryKey: ['auditoria', qs],
    enabled: pestana === 'cambios',
    queryFn: () => api.get(`/auditoria${qs}`, { esquema: Paginado(EsquemaRegistro) }),
  });
  const eventos = useQuery({
    queryKey: ['eventos-seguridad', qs],
    enabled: pestana === 'seguridad',
    queryFn: () =>
      api.get(`/auditoria/eventos-seguridad${qs}`, { esquema: Paginado(EventoSeguridad) }),
  });

  const columnasCambios: Columna<RegistroAuditoria>[] = [
    {
      clave: 'fecha',
      titulo: 'Fecha y hora',
      celda: (r) => <span className="cifra">{instante(r.ocurrido_en)}</span>,
    },
    { clave: 'usuario', titulo: 'Usuario', celda: (r) => r.usuario ?? 'Sistema' },
    { clave: 'tabla', titulo: 'Tabla', celda: (r) => r.tabla },
    { clave: 'accion', titulo: 'Acción', celda: (r) => ACCIONES[r.accion] },
    {
      clave: 'registro',
      titulo: 'Registro',
      celda: (r) => <span className="cifra text-xs">{r.registro_id ?? '—'}</span>,
    },
    { clave: 'motivo', titulo: 'Motivo', celda: (r) => r.motivo ?? '—' },
    {
      clave: 'ver',
      titulo: 'Detalle',
      celda: (r) => (
        <AccionFila
          icono="difference"
          etiqueta="Ver antes y después"
          alPulsar={() => setDetalle(r)}
        />
      ),
    },
  ];
  const columnasEventos: Columna<EventoSeguridad>[] = [
    {
      clave: 'fecha',
      titulo: 'Fecha y hora',
      celda: (r) => <span className="cifra">{instante(r.ocurrido_en)}</span>,
    },
    { clave: 'tipo', titulo: 'Tipo', celda: (r) => r.tipo },
    { clave: 'usuario', titulo: 'Usuario', celda: (r) => r.usuario ?? r.usuario_intentado ?? '—' },
    { clave: 'ip', titulo: 'IP', celda: (r) => <span className="cifra">{r.ip ?? '—'}</span> },
    {
      clave: 'detalle',
      titulo: 'Detalle',
      celda: (r) => (
        <span className="block max-w-md truncate text-xs text-slate-500">
          {r.detalle ? JSON.stringify(r.detalle) : '—'}
        </span>
      ),
    },
  ];

  const campo = (clave: keyof Filtros) => ({
    value: borrador[clave],
    onChange: (e: { target: { value: string } }) =>
      setBorrador({ ...borrador, [clave]: e.target.value }),
    className: 'mt-1 block rounded-lg border-campo text-sm',
  });
  const activos = (Object.keys(filtros) as (keyof Filtros)[])
    .filter((k) => filtros[k])
    .map((k) => ({ clave: k, etiqueta: `${k.replace('_id', '')}: ${filtros[k]}` }));

  const tabla =
    pestana === 'cambios' ? (
      cambios.isPending ? (
        <EsqueletoFilas />
      ) : (
        <Tabla
          columnas={columnasCambios}
          filas={cambios.data?.datos ?? []}
          claveFila={(r) => r.id}
          total={cambios.data?.total ?? 0}
          pagina={pagina}
          tamano={tamano}
          alCambiarPagina={setPagina}
          alCambiarTamano={(t) => {
            setTamano(t);
            setPagina(1);
          }}
        />
      )
    ) : eventos.isPending ? (
      <EsqueletoFilas />
    ) : (
      <Tabla
        columnas={columnasEventos}
        filas={eventos.data?.datos ?? []}
        claveFila={(r) => r.id}
        total={eventos.data?.total ?? 0}
        pagina={pagina}
        tamano={tamano}
        alCambiarPagina={setPagina}
        alCambiarTamano={(t) => {
          setTamano(t);
          setPagina(1);
        }}
      />
    );

  return (
    <div className="space-y-4">
      <Encabezado
        titulo="Auditoría"
        descripcion="Quién cambió qué y cuándo; los registros no se pueden editar ni borrar"
        acciones={
          tienePermiso('M18', 'E') ? (
            <Boton
              variante="secundario"
              icono="download"
              onClick={() =>
                void exportar(ruta, parametros).catch(() => toast('error', 'No se pudo exportar'))
              }
            >
              Exportar
            </Boton>
          ) : null
        }
      />
      <div role="tablist" className="flex gap-1 border-b border-slate-200">
        {(
          [
            ['cambios', 'Cambios de datos'],
            ['seguridad', 'Eventos de seguridad'],
          ] as const
        ).map(([id, texto]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={pestana === id}
            onClick={() => {
              setPestana(id);
              setPagina(1);
            }}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${pestana === id ? 'border-primario text-primario' : 'border-transparent text-slate-500'}`}
          >
            {texto}
          </button>
        ))}
      </div>
      <BarraFiltros
        activos={activos}
        alAplicar={() => {
          setFiltros(borrador);
          setPagina(1);
        }}
        alLimpiar={() => {
          setBorrador(SIN_FILTROS);
          setFiltros(SIN_FILTROS);
          setPagina(1);
        }}
        alQuitar={(clave) => {
          const sin = { ...filtros, [clave]: '' };
          setBorrador(sin);
          setFiltros(sin);
        }}
      >
        <label className="text-sm">
          <span className="text-slate-600">Desde</span>
          <input type="datetime-local" {...campo('desde')} />
        </label>
        <label className="text-sm">
          <span className="text-slate-600">Hasta</span>
          <input type="datetime-local" {...campo('hasta')} />
        </label>
        <label className="text-sm">
          <span className="text-slate-600">Usuario</span>
          <select {...campo('usuario_id')}>
            <option value="">Todos</option>
            {(usuarios.data?.datos ?? []).map((u) => (
              <option key={u.id} value={u.id}>
                {u.usuario}
              </option>
            ))}
          </select>
        </label>
        {pestana === 'cambios' ? (
          <>
            <label className="text-sm">
              <span className="text-slate-600">Tabla</span>
              <input placeholder="servicio, moto…" {...campo('tabla')} />
            </label>
            <label className="text-sm">
              <span className="text-slate-600">Acción</span>
              <select {...campo('accion')}>
                <option value="">Todas</option>
                {Object.entries(ACCIONES).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              <span className="text-slate-600">Registro</span>
              <input placeholder="Identificador" {...campo('registro_id')} />
            </label>
          </>
        ) : (
          <label className="text-sm">
            <span className="text-slate-600">Tipo</span>
            <input placeholder="acceso_denegado, login_fallido…" {...campo('tipo')} />
          </label>
        )}
      </BarraFiltros>
      {tabla}
      {detalle ? <ModalDiferencia registro={detalle} alCerrar={() => setDetalle(null)} /> : null}
    </div>
  );
}
