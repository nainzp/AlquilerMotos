// T115 · O-06 Gasolina (RF-023 a RF-025, SRS 7.4): pestañas Tanqueos, Compras y Consumo por moto; KPIs
// Galones, Valor a precio fijo, Precio real y Diferencia; «Precio real del galón hoy» con el sugerido
// (S-11), editable por SEC y ADM con motivo si se corrige.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import {
  CompraGasolinaRespuesta,
  type CompraGasolinaRespuesta as Compra,
  GasolinaJornada,
  type JornadaRespuesta,
  Paginado,
  TanqueoRespuesta,
  type TanqueoRespuesta as Tanqueo,
} from '@malibu/contratos';
import { api } from '../../comun/api/cliente.js';
import { Boton } from '../../comun/componentes/Boton.js';
import { EsqueletoFilas } from '../../comun/componentes/Esqueleto.js';
import { EstadoVacio } from '../../comun/componentes/EstadoVacio.js';
import { MiniaturaArchivo } from '../../comun/componentes/MiniaturaArchivo.js';
import { ModalConfirmacion } from '../../comun/componentes/ModalConfirmacion.js';
import { type Columna, Tabla, type TamanoPagina } from '../../comun/componentes/Tabla.js';
import { TarjetaKpi } from '../../comun/componentes/TarjetaKpi.js';
import { useToast } from '../../comun/componentes/Toast.js';
import { formatearHora, formatearMonto } from '../../comun/formato.js';
import { subirArchivo } from '../../comun/imagenes/subirArchivo.js';
import { useSesion, useYo } from '../../comun/sesion/ContextoSesion.js';
import { useJornada } from '../../playa/hooks/useJornada.js';
import { galonesDigitados, pesosDigitados } from '../../playa/registros.js';
import { Campo, Selector } from '../comun/Campo.js';
import { AccionFila, Encabezado } from '../comun/Encabezado.js';
import { consulta, erroresDe } from '../comun/formularios.js';
import { Pestanas, SelectorFecha, useJornadaDelDia } from '../comun/jornada.js';
import { PanelLateral } from '../comun/PanelLateral.js';
import {
  exigeMotivoPrecio,
  MOTIVO_ANULACION,
  puedeAnular,
  puedeAprobar,
} from '../comun/registros.js';

type Pestana = 'tanqueos' | 'compras' | 'consumo';

const ESTADO_TANQUEO: Record<Tanqueo['estado'], { texto: string; clases: string }> = {
  pendiente: { texto: 'Por aprobar', clases: 'bg-amber-50 text-amber-700' },
  aprobado: { texto: 'Aprobado', clases: 'bg-emerald-50 text-emerald-700' },
  anulado: { texto: 'Anulado', clases: 'bg-slate-100 text-slate-500 line-through' },
};

const montoONada = (v: string | null) => (v === null ? '—' : formatearMonto(v));
const galonesTexto = (v: string) =>
  `${Number(v).toLocaleString('es-CO', { maximumFractionDigits: 2 })} gal`;

export default function Gasolina() {
  const { fecha, setFecha, hoy, jornada, cargando } = useJornadaDelDia();
  const [pestana, setPestana] = useState<Pestana>(() =>
    new URLSearchParams(window.location.search).get('pestana') === 'compras'
      ? 'compras'
      : 'tanqueos',
  );
  const resumen = useQuery({
    queryKey: ['gasolina', jornada?.id, 'resumen'],
    enabled: !!jornada,
    queryFn: () => api.get(`/jornadas/${jornada!.id}/gasolina`, { esquema: GasolinaJornada }),
  });
  const g = resumen.data;

  return (
    <div className="space-y-4">
      <Encabezado
        titulo="Gasolina"
        descripcion="Tanqueos a precio fijo, compras del día y diferencia de gasolina"
        acciones={<SelectorFecha fecha={fecha} hoy={hoy} alCambiar={setFecha} />}
      />
      {cargando ? (
        <EsqueletoFilas />
      ) : !jornada ? (
        <EstadoVacio icono="event_busy" titulo="No hay jornada ese día" />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <TarjetaKpi
              rotulo="Galones"
              icono="local_gas_station"
              valor={g ? galonesTexto(g.galones) : '—'}
              detalle={g?.tanqueos_pendientes ? `${g.tanqueos_pendientes} por aprobar` : undefined}
            />
            <TarjetaKpi
              rotulo="Valor a precio fijo"
              icono="payments"
              valor={g ? formatearMonto(g.valor_precio_fijo) : '—'}
              detalle={g ? `${formatearMonto(g.precio_fijo_galon)} por galón` : undefined}
            />
            <TarjetaKpi
              rotulo="Precio real"
              icono="price_check"
              tono={g?.precio_real ? 'info' : 'alerta'}
              valor={montoONada(g?.precio_real ?? null)}
              detalle={
                g?.precio_sugerido ? `Sugerido ${formatearMonto(g.precio_sugerido)}` : 'Sin compras'
              }
            />
            <TarjetaKpi
              rotulo="Diferencia de gasolina"
              icono="trending_up"
              tono={g?.diferencia && Number(g.diferencia) < 0 ? 'peligro' : 'exito'}
              valor={montoONada(g?.diferencia ?? null)}
              detalle={g ? `Mes: ${formatearMonto(g.diferencia_mes)}` : undefined}
            />
          </div>
          <Pestanas
            valor={pestana}
            alCambiar={setPestana}
            opciones={[
              { valor: 'tanqueos', texto: 'Tanqueos', cuenta: g?.tanqueos_pendientes ?? 0 },
              { valor: 'compras', texto: 'Compras' },
              { valor: 'consumo', texto: 'Consumo por moto' },
            ]}
          />
          {pestana === 'tanqueos' ? <Tanqueos jornada={jornada} hoy={hoy} /> : null}
          {pestana === 'compras' ? <Compras jornada={jornada} hoy={hoy} /> : null}
          {pestana === 'consumo' ? <Consumo jornada={jornada} resumen={g ?? null} /> : null}
        </>
      )}
    </div>
  );
}

function Tanqueos({ jornada, hoy }: { jornada: JornadaRespuesta; hoy: string }) {
  const { tienePermiso } = useSesion();
  const yo = useYo();
  const toast = useToast();
  const consultas = useQueryClient();
  const [pagina, setPagina] = useState(1);
  const [tamano, setTamano] = useState<TamanoPagina>(25);
  const [anular, setAnular] = useState<Tanqueo | null>(null);
  const qs = consulta({ jornada_id: jornada.id, pagina, tamano });
  const listado = useQuery({
    queryKey: ['gasolina', jornada.id, 'tanqueos', qs],
    queryFn: () => api.get(`/tanqueos${qs}`, { esquema: Paginado(TanqueoRespuesta) }),
  });
  const refrescar = () => void consultas.invalidateQueries({ queryKey: ['gasolina', jornada.id] });
  const aprobar = useMutation({
    mutationFn: (t: Tanqueo) =>
      api.post(`/tanqueos/${t.id}/aprobar`, {}, { esquema: TanqueoRespuesta }),
    onSuccess: (t) => {
      toast('exito', `Tanqueo de ${t.moto.nombre} aprobado`);
      refrescar();
    },
    onError: (e) => toast('error', e.message),
  });
  const anulacion = useMutation({
    mutationFn: ({ t, motivo }: { t: Tanqueo; motivo: string }) =>
      api.post(`/tanqueos/${t.id}/anular`, { motivo }, { esquema: TanqueoRespuesta }),
    onSuccess: () => {
      toast('exito', 'Tanqueo anulado');
      setAnular(null);
      refrescar();
    },
    onError: (e) => toast('error', e.message),
  });

  const columnas: Columna<Tanqueo>[] = [
    {
      clave: 'hora',
      titulo: 'Hora',
      celda: (t) => <span className="cifra">{formatearHora(t.registrado_en)}</span>,
    },
    { clave: 'moto', titulo: 'Moto', celda: (t) => t.moto.nombre },
    {
      clave: 'galones',
      titulo: 'Galones',
      numerica: true,
      celda: (t) => Number(t.galones).toLocaleString('es-CO'),
    },
    {
      clave: 'precio',
      titulo: 'Precio fijo',
      numerica: true,
      celda: (t) => formatearMonto(t.precio_galon),
    },
    { clave: 'valor', titulo: 'Valor', numerica: true, celda: (t) => formatearMonto(t.valor) },
    {
      clave: 'recibo',
      titulo: 'Recibo',
      celda: (t) => (t.recibo_id ? <MiniaturaArchivo id={t.recibo_id} etiqueta="recibo" /> : '—'),
    },
    { clave: 'registro', titulo: 'Registró', celda: (t) => t.registrado_por.nombre ?? '—' },
    { clave: 'aprobo', titulo: 'Aprobó', celda: (t) => t.aprobado_por?.nombre ?? '—' },
    {
      clave: 'estado',
      titulo: 'Estado',
      celda: (t) => (
        <span
          title={t.anulado_motivo ?? undefined}
          className={`rounded-full px-2 py-0.5 text-xs font-medium ${ESTADO_TANQUEO[t.estado].clases}`}
        >
          {ESTADO_TANQUEO[t.estado].texto}
        </span>
      ),
    },
    {
      clave: 'acciones',
      titulo: '',
      celda: (t) =>
        t.estado === 'anulado' ? null : (
          <div className="flex justify-end">
            {t.estado === 'pendiente' &&
            puedeAprobar(yo, tienePermiso('M10', 'P'), t.registrado_por.id) ? (
              <AccionFila icono="task_alt" etiqueta="Aprobar" alPulsar={() => aprobar.mutate(t)} />
            ) : null}
            {puedeAnular(
              yo,
              tienePermiso('M10', 'N'),
              { registradoPor: t.registrado_por.id, fechaJornada: jornada.fecha },
              hoy,
            ) ? (
              <AccionFila icono="block" etiqueta="Anular" peligro alPulsar={() => setAnular(t)} />
            ) : null}
          </div>
        ),
    },
  ];

  if (listado.isLoading) return <EsqueletoFilas />;
  return (
    <>
      <Tabla
        columnas={columnas}
        filas={listado.data?.datos ?? []}
        claveFila={(t) => t.id}
        total={listado.data?.total ?? 0}
        pagina={pagina}
        tamano={tamano}
        alCambiarPagina={setPagina}
        alCambiarTamano={(t) => {
          setTamano(t);
          setPagina(1);
        }}
        vacio="No hay tanqueos en esta jornada"
      />
      <ModalConfirmacion
        abierto={anular !== null}
        titulo="Anular tanqueo"
        resumen={`${anular?.moto.nombre ?? ''}: ${anular ? galonesTexto(anular.galones) : ''} por ${anular ? formatearMonto(anular.valor) : ''}. Deja de cargarse a la moto en la liquidación.`}
        textoConfirmar="Anular"
        variante="peligro"
        pedirMotivo
        motivoMinimo={MOTIVO_ANULACION}
        cargando={anulacion.isPending}
        alConfirmar={(motivo) => anular && anulacion.mutate({ t: anular, motivo: motivo! })}
        alCancelar={() => setAnular(null)}
      />
    </>
  );
}

const ROLES_COMPRA = ['secretaria', 'jefe_playa', 'administrador'];

function Compras({ jornada, hoy }: { jornada: JornadaRespuesta; hoy: string }) {
  const { tienePermiso } = useSesion();
  const yo = useYo();
  const toast = useToast();
  const consultas = useQueryClient();
  const [pagina, setPagina] = useState(1);
  const [tamano, setTamano] = useState<TamanoPagina>(25);
  const [nueva, setNueva] = useState(false);
  const [anular, setAnular] = useState<Compra | null>(null);
  const qs = consulta({ jornada_id: jornada.id, pagina, tamano });
  const listado = useQuery({
    queryKey: ['gasolina', jornada.id, 'compras', qs],
    queryFn: () =>
      api.get(`/compras-gasolina${qs}`, { esquema: Paginado(CompraGasolinaRespuesta) }),
  });
  const refrescar = () => void consultas.invalidateQueries({ queryKey: ['gasolina', jornada.id] });
  const anulacion = useMutation({
    mutationFn: ({ c, motivo }: { c: Compra; motivo: string }) =>
      api.post(
        `/compras-gasolina/${c.id}/anular`,
        { motivo },
        { esquema: CompraGasolinaRespuesta },
      ),
    onSuccess: () => {
      toast('exito', 'Compra anulada');
      setAnular(null);
      refrescar();
    },
    onError: (e) => toast('error', e.message),
  });
  const registra =
    tienePermiso('M10', 'C') &&
    ROLES_COMPRA.includes(yo.rol) &&
    jornada.estado === 'abierta' &&
    jornada.fecha === hoy;

  const columnas: Columna<Compra>[] = [
    {
      clave: 'hora',
      titulo: 'Hora',
      celda: (c) => <span className="cifra">{formatearHora(c.registrado_en)}</span>,
    },
    { clave: 'proveedor', titulo: 'Proveedor', celda: (c) => c.proveedor ?? '—' },
    {
      clave: 'galones',
      titulo: 'Galones',
      numerica: true,
      celda: (c) => Number(c.galones).toLocaleString('es-CO'),
    },
    { clave: 'valor', titulo: 'Valor', numerica: true, celda: (c) => formatearMonto(c.valor) },
    {
      clave: 'precio',
      titulo: 'Precio galón',
      numerica: true,
      celda: (c) => formatearMonto(c.precio_galon),
    },
    { clave: 'medio', titulo: 'Medio', celda: (c) => c.medio_pago?.nombre ?? 'No sale de caja' },
    {
      clave: 'soporte',
      titulo: 'Soporte',
      celda: (c) =>
        c.soporte_id ? <MiniaturaArchivo id={c.soporte_id} etiqueta="soporte" /> : '—',
    },
    { clave: 'registro', titulo: 'Registró', celda: (c) => c.registrado_por.nombre ?? '—' },
    {
      clave: 'acciones',
      titulo: '',
      celda: (c) =>
        c.anulado ? (
          <span className="text-xs text-slate-500" title={c.anulado_motivo ?? undefined}>
            Anulada
          </span>
        ) : puedeAnular(
            yo,
            tienePermiso('M10', 'N'),
            { registradoPor: c.registrado_por.id, fechaJornada: jornada.fecha },
            hoy,
          ) ? (
          <div className="flex justify-end">
            <AccionFila icono="block" etiqueta="Anular" peligro alPulsar={() => setAnular(c)} />
          </div>
        ) : null,
    },
  ];

  return (
    <div className="space-y-3">
      {registra ? (
        <div className="flex justify-end">
          <Boton icono="add" onClick={() => setNueva(true)}>
            Registrar compra
          </Boton>
        </div>
      ) : null}
      {listado.isLoading ? (
        <EsqueletoFilas />
      ) : (
        <Tabla
          columnas={columnas}
          filas={listado.data?.datos ?? []}
          claveFila={(c) => c.id}
          total={listado.data?.total ?? 0}
          pagina={pagina}
          tamano={tamano}
          alCambiarPagina={setPagina}
          alCambiarTamano={(t) => {
            setTamano(t);
            setPagina(1);
          }}
          vacio="No hay compras de gasolina en esta jornada"
        />
      )}
      {nueva ? (
        <FormularioCompra
          jornadaId={jornada.id}
          alCerrar={() => setNueva(false)}
          alGuardar={() => {
            setNueva(false);
            refrescar();
          }}
        />
      ) : null}
      <ModalConfirmacion
        abierto={anular !== null}
        titulo="Anular compra"
        resumen={`${anular ? galonesTexto(anular.galones) : ''} por ${anular ? formatearMonto(anular.valor) : ''}. Deja de contar para el precio sugerido${anular?.medio_pago ? ' y vuelve a la caja' : ''}.`}
        textoConfirmar="Anular"
        variante="peligro"
        pedirMotivo
        motivoMinimo={MOTIVO_ANULACION}
        cargando={anulacion.isPending}
        alConfirmar={(motivo) => anular && anulacion.mutate({ c: anular, motivo: motivo! })}
        alCancelar={() => setAnular(null)}
      />
    </div>
  );
}

function FormularioCompra({
  jornadaId,
  alCerrar,
  alGuardar,
}: {
  jornadaId: string;
  alCerrar: () => void;
  alGuardar: () => void;
}) {
  const toast = useToast();
  const { data: estado } = useJornada();
  const id = useRef(crypto.randomUUID());
  const [f, setF] = useState({ galones: '', valor: '', proveedor: '', medio: '' });
  const [soporte, setSoporte] = useState<string | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [errores, setErrores] = useState<{
    campos: Record<string, string>;
    general: string | null;
  }>({
    campos: {},
    general: null,
  });
  const guardar = useMutation({
    mutationFn: () =>
      api.post(
        '/compras-gasolina',
        {
          id: id.current,
          galones: galonesDigitados(f.galones),
          valor: pesosDigitados(f.valor),
          proveedor: f.proveedor.trim() || null,
          medio_pago_id: f.medio ? Number(f.medio) : null,
          soporte_id: soporte,
        },
        { esquema: CompraGasolinaRespuesta },
      ),
    onSuccess: (c) => {
      toast(
        'exito',
        `Compra de ${galonesTexto(c.galones)} a ${formatearMonto(c.precio_galon)} el galón`,
      );
      alGuardar();
    },
    onError: (e) => setErrores(erroresDe(e)),
  });
  const galones = galonesDigitados(f.galones);
  const valor = pesosDigitados(f.valor);
  const precio = galones && valor ? Number(valor) / Number(galones) : null;
  return (
    <PanelLateral
      abierto
      titulo="Registrar compra de gasolina"
      alCerrar={alCerrar}
      alGuardar={() => {
        if (!galones || !valor) {
          setErrores({ campos: {}, general: 'Indique galones y valor mayores que 0' });
          return;
        }
        guardar.mutate();
      }}
      guardando={guardar.isPending || subiendo}
      error={errores.general}
    >
      <Campo
        id="compra-galones"
        etiqueta="Galones"
        inputMode="decimal"
        value={f.galones}
        error={errores.campos.galones}
        onChange={(e) => setF({ ...f, galones: e.target.value.replace(/[^\d.,]/g, '') })}
      />
      <Campo
        id="compra-valor"
        etiqueta="Valor pagado"
        inputMode="numeric"
        value={f.valor}
        error={errores.campos.valor}
        ayuda={precio ? `Precio por galón: ${formatearMonto(precio.toFixed(2))}` : undefined}
        onChange={(e) => setF({ ...f, valor: e.target.value.replace(/[^\d]/g, '') })}
      />
      <Campo
        id="compra-proveedor"
        etiqueta="Proveedor (opcional)"
        maxLength={80}
        value={f.proveedor}
        error={errores.campos.proveedor}
        onChange={(e) => setF({ ...f, proveedor: e.target.value })}
      />
      <Selector
        id="compra-medio"
        etiqueta="Medio de pago"
        ayuda="Si sale de la caja, es un egreso del medio elegido"
        value={f.medio}
        onChange={(e) => setF({ ...f, medio: e.target.value })}
        opciones={[
          { valor: '', texto: 'No sale de la caja' },
          ...(estado?.medios_pago ?? []).map((m) => ({ valor: String(m.id), texto: m.nombre })),
        ]}
      />
      <label className="block text-sm font-medium text-slate-700">
        Soporte (opcional)
        <input
          type="file"
          accept="image/*"
          className="mt-1 block w-full text-sm"
          disabled={subiendo}
          onChange={async (e) => {
            const archivo = e.target.files?.[0];
            if (!archivo) return;
            setSubiendo(true);
            try {
              setSoporte(await subirArchivo(archivo, 'recibo_tanqueo', jornadaId));
            } catch (error) {
              toast(
                'error',
                error instanceof Error ? error.message : 'No se pudo subir el soporte',
              );
            } finally {
              setSubiendo(false);
            }
          }}
        />
      </label>
    </PanelLateral>
  );
}

function Consumo({
  jornada,
  resumen,
}: {
  jornada: JornadaRespuesta;
  resumen: GasolinaJornada | null;
}) {
  const yo = useYo();
  const { tienePermiso } = useSesion();
  const edita =
    tienePermiso('M10', 'C') &&
    ['secretaria', 'administrador'].includes(yo.rol) &&
    jornada.estado === 'abierta';
  if (!resumen) return <EsqueletoFilas />;
  return (
    <div className="space-y-4">
      <div
        tabIndex={0}
        className="superficie overflow-x-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-primario"
      >
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50/80 text-[11px] uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-4 py-2.5 text-left font-semibold">Moto</th>
              <th className="px-4 py-2.5 text-right font-semibold">Tanqueos</th>
              <th className="px-4 py-2.5 text-right font-semibold">Galones</th>
              <th className="px-4 py-2.5 text-right font-semibold">Valor a precio fijo</th>
              <th className="px-4 py-2.5 text-right font-semibold">Costo real</th>
              <th className="px-4 py-2.5 text-right font-semibold">Diferencia</th>
            </tr>
          </thead>
          <tbody className="cifra divide-y divide-slate-100">
            {resumen.por_moto.map((m) => (
              <tr key={m.moto.id}>
                <td className="px-4 py-2 font-sans">{m.moto.nombre}</td>
                <td className="px-4 py-2 text-right">{m.tanqueos}</td>
                <td className="px-4 py-2 text-right">
                  {Number(m.galones).toLocaleString('es-CO')}
                </td>
                <td className="px-4 py-2 text-right">{formatearMonto(m.valor_precio_fijo)}</td>
                <td className="px-4 py-2 text-right">{montoONada(m.costo_real)}</td>
                <td className="px-4 py-2 text-right">{montoONada(m.diferencia)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="cifra border-t border-slate-200 font-semibold">
            <tr>
              <td className="px-4 py-2 font-sans">Total</td>
              <td />
              <td className="px-4 py-2 text-right">
                {Number(resumen.galones).toLocaleString('es-CO')}
              </td>
              <td className="px-4 py-2 text-right">{formatearMonto(resumen.valor_precio_fijo)}</td>
              <td className="px-4 py-2 text-right">{montoONada(resumen.costo_real)}</td>
              <td className="px-4 py-2 text-right">{montoONada(resumen.diferencia)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {/* La clave reinicia el campo al cambiar de jornada o al guardar un precio nuevo. */}
      <PrecioReal
        key={`${jornada.id}-${resumen.precio_real ?? ''}`}
        jornada={jornada}
        resumen={resumen}
        edita={edita}
      />
    </div>
  );
}

function PrecioReal({
  jornada,
  resumen,
  edita,
}: {
  jornada: JornadaRespuesta;
  resumen: GasolinaJornada;
  edita: boolean;
}) {
  const toast = useToast();
  const consultas = useQueryClient();
  const inicial = () =>
    String(Math.round(Number(resumen.precio_real ?? resumen.precio_sugerido ?? 0)) || '');
  const [precio, setPrecio] = useState(inicial);
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const valor = pesosDigitados(precio);
  const pideMotivo = exigeMotivoPrecio(valor, resumen.precio_sugerido);
  const guardar = useMutation({
    mutationFn: () =>
      api.put(`/jornadas/${jornada.id}/precio-real-galon`, {
        precio: valor,
        ...(pideMotivo ? { motivo: motivo.trim() } : {}),
      }),
    onSuccess: () => {
      toast('exito', 'Precio real del galón guardado');
      setMotivo('');
      void consultas.invalidateQueries({ queryKey: ['gasolina', jornada.id] });
    },
    onError: (e) => setError(e.message),
  });
  const problema = !valor
    ? 'El precio debe ser mayor que 0'
    : pideMotivo && motivo.trim().length < 15
      ? 'Corrige el sugerido: el motivo tiene al menos 15 caracteres'
      : null;
  return (
    <section className="superficie space-y-3 p-4">
      <div>
        <h2 className="font-semibold text-slate-900">Precio real del galón hoy</h2>
        <p className="text-sm text-slate-500">
          {resumen.precio_sugerido
            ? `Sugerido ${formatearMonto(resumen.precio_sugerido)}: promedio ponderado de las compras del día o, si no hubo, la última compra.`
            : 'Sin compras registradas: no hay precio sugerido.'}
        </p>
      </div>
      {edita ? (
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-48">
            <Campo
              id="precio-real"
              etiqueta="Precio real"
              inputMode="numeric"
              value={precio}
              onChange={(e) => setPrecio(e.target.value.replace(/[^\d]/g, ''))}
            />
          </div>
          {pideMotivo ? (
            <div className="min-w-72 flex-1">
              <Campo
                id="precio-motivo"
                etiqueta="Motivo de la corrección"
                maxLength={300}
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
              />
            </div>
          ) : null}
          <Boton
            disabled={problema !== null}
            cargando={guardar.isPending}
            onClick={() => {
              setError(null);
              guardar.mutate();
            }}
          >
            {resumen.precio_real ? 'Actualizar precio' : 'Confirmar precio'}
          </Boton>
        </div>
      ) : (
        <p className="cifra text-lg font-semibold">{montoONada(resumen.precio_real)}</p>
      )}
      {resumen.precio_real_motivo ? (
        <p className="text-xs text-slate-500">Motivo registrado: {resumen.precio_real_motivo}</p>
      ) : null}
      {edita && (error ?? problema) ? (
        <p role="alert" className={`text-sm ${error ? 'text-rose-700' : 'text-slate-600'}`}>
          {error ?? problema}
        </p>
      ) : null}
    </section>
  );
}
