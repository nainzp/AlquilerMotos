// T142 · O-10 Cierre del día (RF-038, RF-042 a RF-045, RN-17, SRS 7.4): lista de verificación con
// bloqueantes y advertencias, dispositivos, resumen final que se firma, cadena de firmas (revisión del
// jefe, conciliación de la secretaria y aprobación del administrador), devolución, reapertura y PDF.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import {
  AprobacionRespuesta,
  DispositivoCierre,
  EstadoCierreRespuesta,
  LiquidacionJornada,
  type PuntoVerificacion,
  VerificacionCierre,
} from '@malibu/contratos';
import { api } from '../../comun/api/cliente.js';
import { Boton } from '../../comun/componentes/Boton.js';
import { EsqueletoFilas } from '../../comun/componentes/Esqueleto.js';
import { EstadoVacio } from '../../comun/componentes/EstadoVacio.js';
import { Icono } from '../../comun/componentes/Icono.js';
import { MiniaturaArchivo } from '../../comun/componentes/MiniaturaArchivo.js';
import { ModalConfirmacion } from '../../comun/componentes/ModalConfirmacion.js';
import { useToast } from '../../comun/componentes/Toast.js';
import { abrirPdf } from '../../comun/descargas.js';
import {
  formatearFecha,
  formatearHora,
  formatearHorometro,
  formatearMonto,
} from '../../comun/formato.js';
import { conRegreso } from '../../comun/resolucion/reglas.js';
import { useSesion } from '../../comun/sesion/ContextoSesion.js';
import { HojaHorometros } from '../../playa/componentes/Horometro.js';
import { duracion } from '../../playa/fila.js';
import { Campo, Selector } from '../comun/Campo.js';
import { Encabezado } from '../comun/Encabezado.js';
import { erroresDe } from '../comun/formularios.js';
import { SelectorFecha, useJornadaDelDia } from '../comun/jornada.js';
import { PanelLateral } from '../comun/PanelLateral.js';
import { ESTADO_JORNADA, pasosCierre, validarReapertura } from './cierre.js';

type Dialogo = 'firmar' | 'aprobar' | 'devolver' | 'reabrir' | null;

export default function CierreDia() {
  const { tiempoReal, tienePermiso } = useSesion();
  const consultas = useQueryClient();
  const toast = useToast();
  const { fecha, setFecha, hoy, jornada, cargando } = useJornadaDelDia();
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const [horometros, setHorometros] = useState(false);
  const verificacion = useQuery({
    queryKey: ['cierre', jornada?.id],
    enabled: !!jornada,
    queryFn: () =>
      api.get(`/jornadas/${jornada!.id}/cierre/verificacion`, { esquema: VerificacionCierre }),
  });
  const v = verificacion.data;
  const refrescar = () => {
    void consultas.invalidateQueries({ queryKey: ['cierre'] });
    void consultas.invalidateQueries({ queryKey: ['jornadas'] });
  };

  // Cualquier cambio de la operación cambia el resumen y su huella; un cambio de estado, la cadena.
  useEffect(() => {
    if (!tiempoReal) return;
    const alCambiar = () => void consultas.invalidateQueries({ queryKey: ['cierre'] });
    const quitar = [
      tiempoReal.escuchar('jornada.estado', alCambiar, 'aviso:cierre-jornada'),
      tiempoReal.escuchar('liquidacion.preliminar', alCambiar, 'aviso:cierre-liquidacion'),
      tiempoReal.escuchar('caja.actualizada', alCambiar, 'aviso:cierre-caja'),
      tiempoReal.escuchar('dispositivo.estado', alCambiar, 'aviso:cierre-dispositivos'),
    ];
    return () => quitar.forEach((q) => q());
  }, [tiempoReal, consultas]);

  const iniciar = useMutation({
    mutationFn: () =>
      api.post(
        `/jornadas/${jornada!.id}/cierre/iniciar`,
        { version: v!.jornada.version },
        { esquema: EstadoCierreRespuesta },
      ),
    onSuccess: () => {
      toast('exito', 'Cierre iniciado: el jefe de playa revisa y firma');
      refrescar();
    },
    onError: (e) => {
      toast('error', e.message);
      refrescar();
    },
  });

  const cerrada = v?.jornada.estado === 'cerrada';
  return (
    <div className="space-y-4">
      <Encabezado
        titulo="Cierre del día"
        descripcion="Verificación, resumen final y firmas del jefe de playa, la secretaria y el administrador"
        acciones={<SelectorFecha fecha={fecha} hoy={hoy} alCambiar={setFecha} />}
      />
      {cargando || (jornada && verificacion.isLoading) ? (
        <EsqueletoFilas />
      ) : !jornada ? (
        <EstadoVacio icono="event_busy" titulo="No hay jornada ese día" />
      ) : verificacion.isError ? (
        <EstadoVacio
          icono="error"
          titulo="No se pudo cargar el cierre"
          mensaje={verificacion.error.message}
        />
      ) : v ? (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span
              className={`rounded-full px-3 py-1 font-semibold ${
                cerrada ? 'bg-emerald-50 text-emerald-700' : 'bg-sky-50 text-sky-800'
              }`}
            >
              {ESTADO_JORNADA[v.jornada.estado]}
            </span>
            <span className="text-slate-500">
              Jornada del {formatearFecha(v.jornada.fecha)} ·{' '}
              {cerrada
                ? `liquidación definitiva v${v.version_en_curso}`
                : `se cierra como liquidación v${v.version_en_curso}`}
            </span>
          </div>
          <Pasos v={v} />
          <div className="flex flex-wrap gap-2">
            {v.acciones.iniciar ? (
              <Boton
                icono="play_arrow"
                cargando={iniciar.isPending}
                disabled={v.bloqueantes.length > 0}
                title={v.bloqueantes.length > 0 ? 'Resuelva los bloqueantes primero' : undefined}
                onClick={() => iniciar.mutate()}
              >
                Iniciar cierre
              </Boton>
            ) : null}
            {v.acciones.firmar ? (
              <Boton
                icono="draw"
                disabled={v.bloqueantes.length > 0}
                onClick={() => setDialogo('firmar')}
              >
                {v.acciones.firmar === 'revision_jefe' ? 'Firmar revisión' : 'Firmar conciliación'}
              </Boton>
            ) : null}
            {v.acciones.aprobar ? (
              <Boton
                icono="verified"
                disabled={v.bloqueantes.length > 0}
                onClick={() => setDialogo('aprobar')}
              >
                Aprobar cierre
              </Boton>
            ) : null}
            {v.acciones.devolver ? (
              <Boton variante="secundario" icono="undo" onClick={() => setDialogo('devolver')}>
                Devolver
              </Boton>
            ) : null}
            {cerrada ? (
              <Boton
                variante="secundario"
                icono="picture_as_pdf"
                onClick={() =>
                  void abrirPdf(`/jornadas/${v.jornada.id}/reportes/cierre.pdf`).catch((e: Error) =>
                    toast('error', e.message),
                  )
                }
              >
                PDF del cierre
              </Boton>
            ) : null}
            {cerrada && tienePermiso('M19', 'P') ? (
              <Boton variante="secundario" icono="lock_open" onClick={() => setDialogo('reabrir')}>
                Reabrir jornada
              </Boton>
            ) : null}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-4">
              <ListaPuntos
                titulo="Bloqueantes"
                vacio={cerrada ? 'La jornada está cerrada' : 'Nada impide el cierre'}
                puntos={v.bloqueantes}
                tono="peligro"
                {...(tienePermiso('M06', 'A')
                  ? { resolverAqui: { HOROMETRO_PENDIENTE: () => setHorometros(true) } }
                  : {})}
              />
              <ListaPuntos
                titulo="Advertencias"
                vacio="Sin advertencias"
                puntos={v.advertencias}
                tono="alerta"
              />
              {v.dispositivos.length > 0 ? <Dispositivos v={v} alCambiar={refrescar} /> : null}
              <Firmas v={v} />
              {cerrada ? <PdfDuenos jornadaId={v.jornada.id} /> : null}
            </div>
            <Resumen v={v} />
          </div>
          <UsoMotos v={v} />
          {horometros ? (
            <HojaHorometros
              titulo={`Horómetros del ${formatearFecha(v.jornada.fecha)}`}
              jornadaId={v.jornada.id}
              motos={v.uso_motos.map((u) => ({
                moto_id: u.moto.id,
                nombre: u.moto.nombre,
                horometro: {
                  inicial: u.horometro_inicial,
                  inicial_foto_id: u.horometro_inicial_foto_id,
                  final: u.horometro_final,
                  final_foto_id: u.horometro_final_foto_id,
                  minutos: u.minutos_horometro,
                },
              }))}
              alCerrar={() => setHorometros(false)}
            />
          ) : null}
          {dialogo === 'firmar' || dialogo === 'aprobar' ? (
            <PanelFirma
              v={v}
              aprobar={dialogo === 'aprobar'}
              alCerrar={() => setDialogo(null)}
              alGuardar={() => {
                setDialogo(null);
                refrescar();
              }}
            />
          ) : null}
          {dialogo === 'devolver' ? (
            <PanelDevolver
              v={v}
              alCerrar={() => setDialogo(null)}
              alGuardar={() => {
                setDialogo(null);
                refrescar();
              }}
            />
          ) : null}
          {dialogo === 'reabrir' ? (
            <PanelReabrir
              jornadaId={v.jornada.id}
              alCerrar={() => setDialogo(null)}
              alGuardar={() => {
                setDialogo(null);
                refrescar();
              }}
            />
          ) : null}
        </>
      ) : null}
    </div>
  );
}

/** Lo marcado, lo cobrado y lo que dice el horómetro de cada moto. */
function UsoMotos({ v }: { v: VerificacionCierre }) {
  if (v.uso_motos.length === 0) return null;
  return (
    <section className="superficie overflow-x-auto p-4">
      <h2 className="text-sm font-semibold text-slate-700">Uso y horómetro de cada moto</h2>
      <table className="mt-2 w-full min-w-[640px] text-sm">
        <thead className="text-left text-xs text-slate-500">
          <tr>
            <th className="py-1 font-medium">Moto</th>
            <th className="py-1 text-right font-medium">Salidas</th>
            <th className="py-1 text-right font-medium">Tiempo de uso</th>
            <th className="py-1 text-right font-medium">Cobrados</th>
            <th className="py-1 text-right font-medium">Horómetro al abrir</th>
            <th className="py-1 text-right font-medium">Horómetro al cerrar</th>
            <th className="py-1 text-right font-medium">Recorrido</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {v.uso_motos.map((u) => (
            <tr key={u.moto.id}>
              <td className="py-2 font-medium">{u.moto.nombre}</td>
              <td className="cifra text-right">{u.servicios}</td>
              <td className="cifra text-right">{duracion(u.minutos_uso)}</td>
              <td className="cifra text-right">{u.minutos_cobrados} min</td>
              {(
                [
                  [u.horometro_inicial, u.horometro_inicial_foto_id, 'al abrir'],
                  [u.horometro_final, u.horometro_final_foto_id, 'al cerrar'],
                ] as const
              ).map(([lectura, foto, cuando]) => (
                <td key={cuando}>
                  <span className="flex items-center justify-end gap-2">
                    <span className="cifra">{lectura ? formatearHorometro(lectura) : '—'}</span>
                    {foto ? (
                      <MiniaturaArchivo
                        id={foto}
                        etiqueta={`horómetro de ${u.moto.nombre} ${cuando}`}
                      />
                    ) : null}
                  </span>
                </td>
              ))}
              <td className="cifra text-right font-semibold">
                {u.minutos_horometro === null ? '—' : `${u.minutos_horometro} min`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Pasos({ v }: { v: VerificacionCierre }) {
  return (
    <ol className="grid gap-2 sm:grid-cols-4">
      {pasosCierre(v).map((p, i) => (
        <li
          key={p.clave}
          aria-current={p.estado === 'actual' ? 'step' : undefined}
          className={`rounded-lg border p-3 text-sm ${
            p.estado === 'hecho'
              ? 'border-emerald-200 bg-emerald-50'
              : p.estado === 'actual'
                ? 'border-sky-300 bg-sky-50'
                : 'border-slate-200 bg-white'
          }`}
        >
          <div className="flex items-center gap-2 font-semibold">
            <Icono
              nombre={p.estado === 'hecho' ? 'check_circle' : 'radio_button_unchecked'}
              className={`!text-base ${p.estado === 'hecho' ? 'text-emerald-700' : 'text-slate-400'}`}
            />
            {i + 1}. {p.titulo}
          </div>
          <div className="mt-1 text-xs text-slate-600">
            {p.firmante && p.firmadoEn ? `${p.firmante} · ${formatearHora(p.firmadoEn)}` : p.rol}
          </div>
        </li>
      ))}
    </ol>
  );
}

function ListaPuntos({
  titulo,
  vacio,
  puntos,
  tono,
  resolverAqui,
}: {
  titulo: string;
  vacio: string;
  puntos: readonly PuntoVerificacion[];
  tono: 'peligro' | 'alerta';
  /** Lo que se resuelve sin salir del cierre, por código. */
  resolverAqui?: Record<string, () => void>;
}) {
  const clases =
    tono === 'peligro'
      ? 'border-rose-200 bg-rose-50 text-rose-800'
      : 'border-amber-200 bg-amber-50 text-amber-800';
  return (
    <section className="superficie space-y-2 p-4">
      <h2 className="text-sm font-semibold text-slate-700">
        {titulo} {puntos.length > 0 ? `(${puntos.length})` : ''}
      </h2>
      {puntos.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-emerald-700">
          <Icono nombre="check_circle" className="!text-base" /> {vacio}
        </p>
      ) : (
        <ul className="space-y-2">
          {puntos.map((p) => (
            <li key={p.codigo} className={`rounded-lg border p-3 text-sm ${clases}`}>
              <div className="flex items-start justify-between gap-3">
                <span className="flex items-start gap-2">
                  <Icono
                    nombre={tono === 'peligro' ? 'block' : 'warning'}
                    className="mt-0.5 !text-base"
                  />
                  {p.mensaje}
                </span>
                {resolverAqui?.[p.codigo] ? (
                  <button
                    type="button"
                    className="shrink-0 font-semibold underline"
                    onClick={resolverAqui[p.codigo]}
                  >
                    Resolver
                  </button>
                ) : p.casos.length <= 1 && (p.casos[0]?.enlace ?? p.enlace) ? (
                  <Link
                    to={conRegreso(p.casos[0]?.enlace ?? p.enlace!)}
                    className="shrink-0 font-semibold underline"
                  >
                    Resolver
                  </Link>
                ) : null}
              </div>
              {p.casos.length > 1 ? (
                <ul className="ml-6 mt-2 space-y-1">
                  {p.casos.map((c, i) => (
                    <li key={i} className="flex items-start justify-between gap-3">
                      <span>{c.texto}</span>
                      <Link
                        to={conRegreso(c.enlace)}
                        aria-label={`Resolver ${c.texto}`}
                        className="shrink-0 font-semibold underline"
                      >
                        Resolver
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : p.casos[0] && !p.mensaje.includes(p.casos[0].texto) ? (
                <p className="ml-6 mt-1">{p.casos[0].texto}</p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** RF-042: un dispositivo con pendientes bloquea el cierre hasta que sincronice o el jefe lo confirme. */
function Dispositivos({ v, alCambiar }: { v: VerificacionCierre; alCambiar: () => void }) {
  const toast = useToast();
  const [elegido, setElegido] = useState<DispositivoCierre | null>(null);
  const confirmar = useMutation({
    mutationFn: ({ d, motivo }: { d: DispositivoCierre; motivo: string }) =>
      api.post(
        `/jornadas/${v.jornada.id}/cierre/dispositivos/${d.id}/confirmar`,
        { pendientes: d.pendientes, motivo },
        { esquema: DispositivoCierre },
      ),
    onSuccess: (d) => {
      setElegido(null);
      toast('exito', `${d.nombre}: confirmado`);
      alCambiar();
    },
    onError: (e) => {
      setElegido(null);
      toast('error', e.message);
      alCambiar();
    },
  });
  return (
    <section className="superficie space-y-2 p-4">
      <h2 className="text-sm font-semibold text-slate-700">Dispositivos de la jornada</h2>
      <ul className="divide-y divide-slate-100 text-sm">
        {v.dispositivos.map((d) => (
          <li key={d.id} className="space-y-1 py-2">
            <div className="flex justify-between gap-3">
              <span>
                {d.nombre}
                {d.usuario ? <span className="text-slate-500"> · {d.usuario}</span> : null}
              </span>
              <span
                className={
                  d.pendientes === 0
                    ? 'text-emerald-700'
                    : d.confirmacion
                      ? 'text-amber-700'
                      : 'text-rose-700'
                }
              >
                {d.pendientes > 0 ? `${d.pendientes} por sincronizar` : 'Sincronizado'}
              </span>
            </div>
            {d.ultimo_latido ? (
              <p className="text-xs text-slate-500">
                Último contacto: {formatearHora(d.ultimo_latido)}
              </p>
            ) : null}
            {d.confirmacion ? (
              <p className="text-xs text-slate-600">
                Confirmado por {d.confirmacion.por} a las {formatearHora(d.confirmacion.en)}: «
                {d.confirmacion.motivo}»
              </p>
            ) : d.pendientes > 0 && v.acciones.confirmar_dispositivos ? (
              <Boton variante="secundario" onClick={() => setElegido(d)}>
                Confirmar sin sincronizar
              </Boton>
            ) : null}
          </li>
        ))}
      </ul>
      <ModalConfirmacion
        abierto={elegido !== null}
        titulo="Cerrar con operaciones sin sincronizar"
        resumen={
          elegido
            ? `${elegido.nombre} tiene ${elegido.pendientes} por sincronizar. Si continúa, lo que quede en ese dispositivo no entrará en esta liquidación: habría que reabrir la jornada para incluirlo.`
            : ''
        }
        textoConfirmar="Confirmar dispositivo"
        variante="peligro"
        pedirMotivo
        motivoMinimo={15}
        cargando={confirmar.isPending}
        alConfirmar={(motivo) => elegido && confirmar.mutate({ d: elegido, motivo: motivo ?? '' })}
        alCancelar={() => setElegido(null)}
      />
    </section>
  );
}

const NOMBRE_ETAPA = {
  revision_jefe: 'Revisión del jefe de playa',
  conciliacion: 'Conciliación de la secretaria',
  aprobacion: 'Aprobación del administrador',
} as const;

function Firmas({ v }: { v: VerificacionCierre }) {
  return (
    <section className="superficie space-y-2 p-4">
      <h2 className="text-sm font-semibold text-slate-700">Firmas vigentes</h2>
      {v.firmas.length === 0 ? (
        <p className="text-sm text-slate-500">Aún no hay firmas.</p>
      ) : (
        <ul className="divide-y divide-slate-100 text-sm">
          {v.firmas.map((f) => (
            <li key={f.etapa} className="py-2">
              <div className="flex justify-between gap-3">
                <span className="font-medium">{NOMBRE_ETAPA[f.etapa]}</span>
                <span className="text-slate-500">{formatearHora(f.firmado_en)}</span>
              </div>
              <div className="text-slate-600">
                {f.firmante.nombre}
                {f.excepcion ? (
                  <span className="ml-2 rounded-full bg-amber-50 px-2 text-xs text-amber-700">
                    Excepción: sin otro usuario del rol
                  </span>
                ) : null}
              </div>
              {f.comentario ? <p className="text-xs text-slate-500">«{f.comentario}»</p> : null}
              <p className="cifra truncate text-[11px] text-slate-500" title={f.hash_resumen}>
                Huella {f.hash_resumen.slice(0, 16)}…
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Resumen({ v }: { v: VerificacionCierre }) {
  const r = v.resumen_final;
  const filas: [string, string | null][] = [
    ['Total vendido', r.total_vendido],
    ['Producido del dron', r.producido_dron],
    ['Ingreso de los dueños', r.ingreso_duenos],
    ['Ingreso empresa (motos)', r.ingreso_empresa_motos],
    ['Ingreso empresa (dron)', r.ingreso_empresa_dron],
    ['Diferencia de gasolina', r.diferencia_gasolina],
    ['Comisión de motoristas', r.comision_motoristas],
    ['Fondo de mantenimiento', r.fondo_mantenimiento],
    ['Pago neto de motoristas', r.pago_neto_motoristas],
    ['Ahorro de empleados', r.ahorro_empleados],
    ['Transferencia a motoristas', r.transferencia_motoristas],
    ['Pago a la planillera', r.pago_planillera],
    ['Costos de operación', r.costos_operacion],
    ['Novedades con ajuste', r.novedades_con_ajuste],
    ['Recargo del datáfono', r.recargo_medios ?? '0.00'],
    ['Descuadre de caja', r.descuadre_caja],
    ['Total recaudado', r.total_recaudado],
  ];
  return (
    <section className="superficie space-y-3 p-4">
      <h2 className="text-sm font-semibold text-slate-700">Resumen final que se firma</h2>
      <dl className="space-y-1 text-sm">
        {filas.map(([rotulo, valor]) => (
          <div key={rotulo} className="flex justify-between gap-4 border-b border-slate-100 py-1">
            <dt className="text-slate-600">{rotulo}</dt>
            <dd className={`cifra text-right ${valor?.startsWith('-') ? 'text-rose-700' : ''}`}>
              {valor === null ? '—' : formatearMonto(valor)}
            </dd>
          </div>
        ))}
      </dl>
      {r.control_caja !== null ? (
        <p
          className={`flex items-center gap-2 text-sm font-semibold ${r.control_caja ? 'text-emerald-700' : 'text-rose-700'}`}
        >
          <Icono nombre={r.control_caja ? 'check_circle' : 'error'} className="!text-base" />
          {r.control_caja ? 'La caja cuadra con el resumen' : 'La caja no cuadra con el resumen'}
        </p>
      ) : (
        <p className="text-sm text-slate-500">El control de caja aparece con el arqueo completo.</p>
      )}
      <p className="cifra truncate text-[11px] text-slate-500" title={v.hash_resumen}>
        Huella del resumen {v.hash_resumen}
      </p>
    </section>
  );
}

/** PDF de la liquidación de cada dueño (la oficina los descarga para enviarlos). */
function PdfDuenos({ jornadaId }: { jornadaId: string }) {
  const toast = useToast();
  const liq = useQuery({
    queryKey: ['liquidacion', jornadaId, null],
    queryFn: () => api.get(`/jornadas/${jornadaId}/liquidacion`, { esquema: LiquidacionJornada }),
  });
  const duenos = [
    ...new Map((liq.data?.por_moto ?? []).map((m) => [m.dueno.id, m.dueno])).values(),
  ];
  if (duenos.length === 0) return null;
  return (
    <section className="superficie space-y-2 p-4">
      <h2 className="text-sm font-semibold text-slate-700">Liquidación de cada dueño</h2>
      <ul className="flex flex-wrap gap-2">
        {duenos.map((d) => (
          <li key={d.id}>
            <Boton
              variante="secundario"
              icono="picture_as_pdf"
              onClick={() =>
                void abrirPdf(`/jornadas/${jornadaId}/reportes/duenos/${d.id}.pdf`).catch(
                  (e: Error) => toast('error', e.message),
                )
              }
            >
              {d.nombre}
            </Boton>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Firma de la revisión o la conciliación, o aprobación del administrador, con su contraseña. */
function PanelFirma({
  v,
  aprobar,
  alCerrar,
  alGuardar,
}: {
  v: VerificacionCierre;
  aprobar: boolean;
  alCerrar: () => void;
  alGuardar: () => void;
}) {
  const toast = useToast();
  const [contrasena, setContrasena] = useState('');
  const [comentario, setComentario] = useState('');
  const [general, setGeneral] = useState<string | null>(null);
  const [error, setError] = useState<string | undefined>();
  const etapa = aprobar ? 'aprobacion' : v.acciones.firmar!;
  const firmar = useMutation({
    mutationFn: async () => {
      const base = { comentario: comentario.trim() || null, hash_resumen: v.hash_resumen };
      if (aprobar) {
        return api.post(
          `/jornadas/${v.jornada.id}/cierre/aprobar`,
          { ...base, contrasena },
          { esquema: AprobacionRespuesta },
        );
      }
      return api.post(
        `/jornadas/${v.jornada.id}/cierre/firmas`,
        { ...base, etapa, credencial: { contrasena } },
        { esquema: EstadoCierreRespuesta },
      );
    },
    onSuccess: () => {
      toast(
        'exito',
        aprobar
          ? `Jornada cerrada: liquidación definitiva v${v.version_en_curso}. Los PDF se están preparando.`
          : 'Firma registrada',
      );
      alGuardar();
    },
    onError: (e) => setGeneral(erroresDe(e).general ?? e.message),
  });
  return (
    <PanelLateral
      abierto
      titulo={NOMBRE_ETAPA[etapa]}
      alCerrar={alCerrar}
      guardando={firmar.isPending}
      error={general}
      textoGuardar={aprobar ? 'Aprobar y cerrar' : 'Firmar'}
      alGuardar={() => {
        setError(contrasena ? undefined : 'Digite su contraseña');
        if (contrasena) firmar.mutate();
      }}
    >
      <p className="text-sm text-slate-600">
        Firma el resumen final de la jornada del {formatearFecha(v.jornada.fecha)} con un total
        vendido de{' '}
        <span className="cifra font-semibold">{formatearMonto(v.resumen_final.total_vendido)}</span>
        . Si el resumen cambia antes de firmar, se le pedirá revisarlo de nuevo.
      </p>
      {aprobar ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          Al aprobar, la jornada queda cerrada y bloqueada, los servicios pasan a «liquidado» y se
          guarda la liquidación definitiva v{v.version_en_curso}.
        </p>
      ) : null}
      <Campo
        id="contrasena"
        etiqueta="Contraseña"
        type="password"
        autoComplete="current-password"
        value={contrasena}
        error={error}
        onChange={(e) => setContrasena(e.target.value)}
      />
      <Campo
        id="comentario"
        etiqueta="Comentario (opcional)"
        maxLength={500}
        value={comentario}
        onChange={(e) => setComentario(e.target.value)}
      />
    </PanelLateral>
  );
}

function PanelDevolver({
  v,
  alCerrar,
  alGuardar,
}: {
  v: VerificacionCierre;
  alCerrar: () => void;
  alGuardar: () => void;
}) {
  const toast = useToast();
  const [destino, setDestino] = useState<'en_cierre' | 'abierta'>('en_cierre');
  const [motivo, setMotivo] = useState('');
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState<string | null>(null);
  const devolver = useMutation({
    mutationFn: () =>
      api.post(
        `/jornadas/${v.jornada.id}/cierre/devolver`,
        { destino, motivo: motivo.trim() },
        { esquema: EstadoCierreRespuesta },
      ),
    onSuccess: () => {
      toast('exito', destino === 'abierta' ? 'Jornada devuelta a operación' : 'Cierre devuelto');
      alGuardar();
    },
    onError: (e) => {
      const r = erroresDe(e);
      setErrores(r.campos);
      setGeneral(r.general);
    },
  });
  return (
    <PanelLateral
      abierto
      titulo="Devolver el cierre"
      alCerrar={alCerrar}
      guardando={devolver.isPending}
      error={general}
      textoGuardar="Devolver"
      alGuardar={() => {
        const n = motivo.trim().length;
        const p: Record<string, string> =
          n < 10 || n > 300 ? { motivo: 'El motivo tiene de 10 a 300 caracteres' } : {};
        setErrores(p);
        if (Object.keys(p).length === 0) devolver.mutate();
      }}
    >
      <p className="text-sm text-slate-600">
        Las firmas vigentes quedan sin efecto y se avisa a quienes firmaron.
      </p>
      {v.acciones.devolver_a_operacion ? (
        <Selector
          id="destino"
          etiqueta="Devolver a"
          value={destino}
          onChange={(e) => setDestino(e.target.value as 'en_cierre' | 'abierta')}
          opciones={[
            { valor: 'en_cierre', texto: 'En cierre (repetir las firmas)' },
            { valor: 'abierta', texto: 'Operación (jornada abierta)' },
          ]}
        />
      ) : null}
      <Campo
        id="motivo"
        etiqueta="Motivo"
        maxLength={300}
        value={motivo}
        error={errores.motivo}
        onChange={(e) => setMotivo(e.target.value)}
      />
    </PanelLateral>
  );
}

function PanelReabrir({
  jornadaId,
  alCerrar,
  alGuardar,
}: {
  jornadaId: string;
  alCerrar: () => void;
  alGuardar: () => void;
}) {
  const toast = useToast();
  const [motivo, setMotivo] = useState('');
  const [contrasena, setContrasena] = useState('');
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState<string | null>(null);
  const reabrir = useMutation({
    mutationFn: () =>
      api.post(
        `/jornadas/${jornadaId}/reabrir`,
        { motivo: motivo.trim(), contrasena },
        { esquema: EstadoCierreRespuesta },
      ),
    onSuccess: () => {
      toast('exito', 'Jornada reabierta: queda en cierre para corregir y volver a firmar');
      alGuardar();
    },
    onError: (e) => {
      const r = erroresDe(e);
      setErrores(r.campos);
      setGeneral(r.general);
    },
  });
  return (
    <PanelLateral
      abierto
      titulo="Reabrir jornada"
      alCerrar={alCerrar}
      guardando={reabrir.isPending}
      error={general}
      textoGuardar="Reabrir"
      alGuardar={() => {
        const p = validarReapertura(motivo, contrasena);
        setErrores(p);
        if (Object.keys(p).length === 0) reabrir.mutate();
      }}
    >
      <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
        La liquidación vigente queda sin efecto, los servicios vuelven a «finalizado» y la jornada
        pasa a «en cierre». Al aprobar de nuevo se guarda una versión nueva con las diferencias.
      </p>
      <div>
        <label htmlFor="motivo-reapertura" className="text-sm text-slate-600">
          Motivo (al menos 30 caracteres)
        </label>
        <textarea
          id="motivo-reapertura"
          rows={4}
          maxLength={1000}
          className={`mt-1 block w-full rounded-lg text-sm ${errores.motivo ? 'border-rose-500' : 'border-campo'}`}
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
        />
        {errores.motivo ? <p className="mt-1 text-xs text-rose-700">{errores.motivo}</p> : null}
      </div>
      <Campo
        id="contrasena-reapertura"
        etiqueta="Contraseña"
        type="password"
        autoComplete="current-password"
        value={contrasena}
        error={errores.contrasena}
        onChange={(e) => setContrasena(e.target.value)}
      />
    </PanelLateral>
  );
}
