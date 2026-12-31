// T126 · O-11 Liquidaciones (RF-032 a RF-037, RF-064, RF-065, SRS 7.4): selector de jornada y versión con
// la marca «Preliminar» o «Definitiva vN» y las pestañas Por moto (columnas de la planilla con totales y
// resumen final), Motoristas (comisión, mantenimiento, pago neto, ahorro editable, transferencia, saldo
// y firma), Fondos (bolsa común del mantenimiento y diferencia de gasolina) y Por beneficiario
// (cuenta tal como la entrega la API, estado, referencia, transferir y retener).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useEffect, useState } from 'react';
import {
  type LineaBeneficiario,
  LineaBeneficiario as EsquemaLinea,
  LiquidacionJornada,
  type LiquidacionMotorista,
  MotoristaJornada,
} from '@malibu/contratos';
import { api } from '../../comun/api/cliente.js';
import { Boton } from '../../comun/componentes/Boton.js';
import { EsqueletoFilas } from '../../comun/componentes/Esqueleto.js';
import { EstadoVacio } from '../../comun/componentes/EstadoVacio.js';
import { Icono } from '../../comun/componentes/Icono.js';
import { Insignia } from '../../comun/componentes/Insignia.js';
import { ModalConfirmacion } from '../../comun/componentes/ModalConfirmacion.js';
import { TarjetaKpi } from '../../comun/componentes/TarjetaKpi.js';
import { useToast } from '../../comun/componentes/Toast.js';
import { abrirPdf } from '../../comun/descargas.js';
import { formatearFecha, formatearHora, formatearMonto } from '../../comun/formato.js';
import { useSesion, useYo } from '../../comun/sesion/ContextoSesion.js';
import { useJornada } from '../../playa/hooks/useJornada.js';
import { instanteLocal } from '../../playa/logica.js';
import { Campo, Selector } from '../comun/Campo.js';
import { AccionFila, Encabezado } from '../comun/Encabezado.js';
import { erroresDe } from '../comun/formularios.js';
import { Pestanas, SelectorFecha, useJornadaDelDia } from '../comun/jornada.js';
import { PanelLateral } from '../comun/PanelLateral.js';
import { AjustarReparto } from './AjustarReparto.js';
import { CompartirDueno } from './CompartirDueno.js';
import {
  accionesLinea,
  marcaVersion,
  NOMBRE_TIPO,
  totalesPorMoto,
  validarAhorro,
} from './liquidacion.js';

type Pestana = 'motos' | 'motoristas' | 'fondos' | 'beneficiarios';

export default function Liquidaciones() {
  const { tiempoReal } = useSesion();
  const consultas = useQueryClient();
  const { fecha, setFecha, hoy, jornada, cargando } = useJornadaDelDia();
  const [version, setVersion] = useState<number | null>(null);
  const [pestana, setPestana] = useState<Pestana>('motos');
  const qs = version ? `?version=${version}` : '';
  const liquidacion = useQuery({
    queryKey: ['liquidacion', jornada?.id, version],
    enabled: !!jornada,
    queryFn: () =>
      api.get(`/jornadas/${jornada!.id}/liquidacion${qs}`, { esquema: LiquidacionJornada }),
  });

  // La preliminar se recalcula en el servidor y llega por tiempo real (D-6).
  useEffect(() => {
    if (!tiempoReal) return;
    return tiempoReal.escuchar(
      'liquidacion.preliminar',
      () => void consultas.invalidateQueries({ queryKey: ['liquidacion'] }),
      'aviso:liquidacion',
    );
  }, [tiempoReal, consultas]);

  const l = liquidacion.data;
  const refrescar = () => void consultas.invalidateQueries({ queryKey: ['liquidacion'] });

  return (
    <div className="space-y-4">
      <Encabezado
        titulo="Liquidaciones"
        descripcion="Liquidación por moto, motoristas, fondos y pagos a cada beneficiario"
        acciones={
          <>
            <SelectorFecha
              fecha={fecha}
              hoy={hoy}
              alCambiar={(f) => {
                setFecha(f);
                setVersion(null);
              }}
            />
            {l && l.versiones.length > 0 ? (
              <Selector
                id="version"
                etiqueta="Versión"
                value={version ?? ''}
                onChange={(e) => setVersion(e.target.value ? Number(e.target.value) : null)}
                opciones={[
                  { valor: '', texto: 'Vigente' },
                  ...l.versiones.map((v) => ({ valor: String(v), texto: `Definitiva v${v}` })),
                ]}
              />
            ) : null}
          </>
        }
      />
      {cargando || (jornada && liquidacion.isLoading) ? (
        <EsqueletoFilas />
      ) : !jornada ? (
        <EstadoVacio icono="event_busy" titulo="No hay jornada ese día" />
      ) : liquidacion.isError ? (
        <EstadoVacio
          icono="error"
          titulo="No se pudo calcular la liquidación"
          mensaje={liquidacion.error.message}
        />
      ) : l ? (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span
              className={`rounded-full px-3 py-1 font-semibold ${
                l.tipo === 'preliminar'
                  ? 'bg-amber-50 text-amber-700'
                  : 'bg-emerald-50 text-emerald-700'
              }`}
            >
              {marcaVersion(l)}
            </span>
            <span className="text-slate-500">
              Jornada del {formatearFecha(l.jornada.fecha)} · calculada a las{' '}
              {formatearHora(l.calculado_en)}
            </span>
          </div>
          {l.advertencias.length > 0 ? (
            <ul className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
              {l.advertencias.map((a) => (
                <li key={a.codigo + a.mensaje} className="flex items-start gap-2">
                  <Icono nombre="warning" className="!text-base" />
                  {a.mensaje}
                </li>
              ))}
            </ul>
          ) : null}
          <Kpis l={l} />
          <Pestanas
            valor={pestana}
            alCambiar={setPestana}
            opciones={[
              { valor: 'motos', texto: 'Por moto' },
              { valor: 'motoristas', texto: 'Motoristas' },
              { valor: 'fondos', texto: 'Fondos' },
              { valor: 'beneficiarios', texto: 'Por beneficiario' },
            ]}
          />
          {pestana === 'motos' ? <PorMoto l={l} alCambiar={refrescar} /> : null}
          {pestana === 'motoristas' ? <Motoristas l={l} alCambiar={refrescar} /> : null}
          {pestana === 'fondos' ? <Fondos l={l} /> : null}
          {pestana === 'beneficiarios' ? <Beneficiarios l={l} alCambiar={refrescar} /> : null}
        </>
      ) : null}
    </div>
  );
}

function Kpis({ l }: { l: LiquidacionJornada }) {
  const r = l.resumen_final;
  if (!r) return null;
  const empresa = Number(r.ingreso_empresa_motos) + Number(r.ingreso_empresa_dron);
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <TarjetaKpi rotulo="Total vendido" icono="sell" valor={formatearMonto(r.total_vendido)} />
      <TarjetaKpi
        rotulo="Ingreso dueños"
        icono="person"
        tono="exito"
        valor={formatearMonto(r.ingreso_duenos)}
      />
      <TarjetaKpi
        rotulo="Empresa"
        icono="storefront"
        valor={formatearMonto(empresa)}
        detalle={`Diferencia de gasolina ${formatearMonto(r.diferencia_gasolina)}`}
      />
      <TarjetaKpi
        rotulo="Motoristas (neto)"
        icono="sailing"
        valor={formatearMonto(r.pago_neto_motoristas)}
        detalle={`Fondo de mantenimiento ${formatearMonto(r.fondo_mantenimiento)}`}
      />
    </div>
  );
}

/** Tabla sin paginación con fila de totales (la planilla de un día cabe en una pantalla). */
function TablaPlanilla<T>({
  columnas,
  filas,
  claveFila,
  pie,
  vacio,
}: {
  columnas: { clave: string; titulo: string; numerica?: boolean; celda: (f: T) => ReactNode }[];
  filas: readonly T[];
  claveFila: (f: T) => string;
  pie?: Record<string, ReactNode>;
  vacio: string;
}) {
  return (
    <div
      tabIndex={0}
      className="superficie overflow-x-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-primario"
    >
      <table className="min-w-full text-sm">
        <thead className="bg-slate-50/80 text-[11px] uppercase tracking-wider text-slate-500">
          <tr>
            {columnas.map((c) => (
              <th
                key={c.clave}
                scope="col"
                className={`whitespace-nowrap px-3 py-2.5 font-semibold ${c.numerica ? 'text-right' : 'text-left'}`}
              >
                {c.titulo}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {filas.length === 0 ? (
            <tr>
              <td colSpan={columnas.length} className="px-4 py-8 text-center text-slate-500">
                {vacio}
              </td>
            </tr>
          ) : (
            filas.map((f) => (
              <tr key={claveFila(f)} className="hover:bg-slate-50/60">
                {columnas.map((c) => (
                  <td
                    key={c.clave}
                    className={`whitespace-nowrap px-3 py-2 ${c.numerica ? 'cifra text-right' : ''}`}
                  >
                    {c.celda(f)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
        {pie && filas.length > 0 ? (
          <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-semibold">
            <tr>
              {columnas.map((c) => (
                <td
                  key={c.clave}
                  className={`whitespace-nowrap px-3 py-2 ${c.numerica ? 'cifra text-right' : ''}`}
                >
                  {pie[c.clave] ?? null}
                </td>
              ))}
            </tr>
          </tfoot>
        ) : null}
      </table>
    </div>
  );
}

const monto = (v: string) => formatearMonto(v);
const negativo = (v: string) => (v.startsWith('-') ? 'text-rose-700' : '');

function PorMoto({ l, alCambiar }: { l: LiquidacionJornada; alCambiar: () => void }) {
  const { tienePermiso } = useSesion();
  const [ajustando, setAjustando] = useState(false);
  const repartos = l.jornada.estado === 'cerrada' ? null : l.repartos;
  const aMano = [repartos?.planillera, repartos?.almuerzo].some((r) => r?.estado === 'ajustado');
  const repartible = [repartos?.planillera, repartos?.almuerzo].some((r) =>
    r?.por_moto.some((p) => p.activa),
  );
  const t = totalesPorMoto(l.por_moto);
  type Fila = LiquidacionJornada['por_moto'][number];
  const col = (clave: keyof Fila & string, titulo: string) => ({
    clave,
    titulo,
    numerica: true,
    celda: (f: Fila) => (
      <span className={negativo(String(f[clave]))}>{monto(String(f[clave]))}</span>
    ),
  });
  const r = l.resumen_final;
  return (
    <div className="space-y-4">
      <TablaPlanilla<Fila>
        filas={l.por_moto}
        claveFila={(f) => f.moto.id}
        vacio="No hay motos en esta jornada"
        columnas={[
          {
            clave: 'moto',
            titulo: 'Moto',
            celda: (f) => (
              <div>
                <div className="font-medium">{f.moto.nombre}</div>
                <div className="text-xs text-slate-500">{f.dueno.nombre}</div>
              </div>
            ),
          },
          {
            clave: 'minutos',
            titulo: 'Minutos',
            numerica: true,
            celda: (f) => f.minutos_facturados,
          },
          col('valor_venta', 'Venta'),
          {
            clave: 'ingreso_empresa',
            titulo: 'Empresa',
            numerica: true,
            celda: (f) => (
              <span title={`${Number(f.pct_empresa)} %`}>{monto(f.ingreso_empresa)}</span>
            ),
          },
          col('neto', 'Neto'),
          { clave: 'galones', titulo: 'Galones', numerica: true, celda: (f) => f.galones },
          col('gasolina', 'Gasolina'),
          col('otros_playa', 'Otros'),
          col('planillera', 'Planillera'),
          col('almuerzo', 'Almuerzo'),
          col('base_calculo', 'Base'),
          col('motorista', 'Motorista 20 %'),
          col('mantenimiento', 'Mant. 10 %'),
          col('motorista_neto', 'Motorista neto'),
          col('ingreso_dueno', 'Dueño'),
        ]}
        pie={{
          moto: 'Totales',
          minutos: t.minutos,
          valor_venta: monto(t.valor_venta),
          ingreso_empresa: monto(t.ingreso_empresa),
          neto: monto(t.neto),
          galones: t.galones,
          gasolina: monto(t.gasolina),
          otros_playa: monto(t.otros_playa),
          planillera: monto(t.planillera),
          almuerzo: monto(t.almuerzo),
          base_calculo: monto(t.base_calculo),
          motorista: monto(t.motorista),
          mantenimiento: monto(t.mantenimiento),
          motorista_neto: monto(t.motorista_neto),
          ingreso_dueno: monto(t.ingreso_dueno),
        }}
      />
      {l.almuerzos ? (
        <p className="superficie p-4 text-sm text-slate-600">
          Almuerzos: {l.almuerzos.motoristas}{' '}
          {l.almuerzos.motoristas === 1 ? 'motorista' : 'motoristas'} ×{' '}
          {monto(l.almuerzos.valor_motorista)} ={' '}
          <span className="cifra font-semibold text-slate-900">{monto(l.almuerzos.total)}</span>,
          repartidos entre las motos que salieron y descontados antes de la comisión de los
          motoristas.
        </p>
      ) : null}
      {repartos && repartible && tienePermiso('M16', 'A') ? (
        <div className="superficie flex flex-wrap items-center justify-between gap-3 p-4 text-sm text-slate-600">
          <p>
            {aMano
              ? 'La planillera o los almuerzos están repartidos a mano entre las motos.'
              : 'La planillera y los almuerzos se reparten solos entre las motos que salieron.'}
          </p>
          <Boton variante="secundario" icono="tune" onClick={() => setAjustando(true)}>
            Ajustar el reparto
          </Boton>
        </div>
      ) : null}
      {ajustando && repartos ? (
        <AjustarReparto
          jornadaId={l.jornada.id}
          repartos={repartos}
          alCerrar={() => setAjustando(false)}
          alGuardar={alCambiar}
        />
      ) : null}
      {r ? (
        <section className="superficie p-4">
          <h2 className="mb-3 text-sm font-semibold text-slate-700">Resumen final</h2>
          <dl className="grid gap-x-8 gap-y-1.5 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {(
              [
                ['Ingreso dueños', r.ingreso_duenos],
                ['Ingreso empresa (motos)', r.ingreso_empresa_motos],
                ['Ingreso empresa (dron)', r.ingreso_empresa_dron],
                ['Diferencia gasolina', r.diferencia_gasolina],
                ['Comisión motoristas', r.comision_motoristas],
                ['Fondo de mantenimiento 10 %', r.fondo_mantenimiento],
                ['Ahorro empleados', r.ahorro_empleados],
                ['Transferencia motoristas', r.transferencia_motoristas],
                ['Pago planillera', r.pago_planillera],
                ['Costos de operación', r.costos_operacion],
                ['Producido dron', r.producido_dron],
                ['Ajustes por novedades', r.novedades_con_ajuste],
              ] as const
            ).map(([rotulo, valor]) => (
              <div
                key={rotulo}
                className="flex justify-between gap-4 border-b border-slate-100 py-1"
              >
                <dt className="text-slate-600">{rotulo}</dt>
                <dd className={`cifra ${negativo(valor)}`}>{monto(valor)}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}
    </div>
  );
}

function Motoristas({ l, alCambiar }: { l: LiquidacionJornada; alCambiar: () => void }) {
  const { tienePermiso } = useSesion();
  const [editar, setEditar] = useState<LiquidacionMotorista | null>(null);
  const { data: estado } = useJornada();
  const retiene = estado?.snapshot.parametros['motorista.retiene_ahorro'] ?? true;
  const edita = tienePermiso('M16', 'A') && l.tipo === 'preliminar' && l.vigente;
  return (
    <>
      {l.bolsa ? (
        <p className="superficie p-4 text-sm text-slate-600">
          Bolsa de comisiones del día:{' '}
          <span className="cifra font-semibold text-slate-900">{monto(l.bolsa.total)}</span>, en
          partes iguales entre {l.bolsa.motoristas}{' '}
          {l.bolsa.motoristas === 1 ? 'motorista' : 'motoristas'}.
        </p>
      ) : null}
      <TablaPlanilla<LiquidacionMotorista>
        filas={l.motoristas}
        claveFila={(m) => m.motorista.id}
        vacio="Ningún motorista ha trabajado en esta jornada"
        columnas={[
          { clave: 'funcionario', titulo: 'Funcionario', celda: (m) => m.motorista.nombre },
          ...(l.bolsa
            ? []
            : [
                {
                  clave: 'motos',
                  titulo: 'Motos',
                  celda: (m: LiquidacionMotorista) =>
                    m.por_moto.map((p) => p.moto.nombre).join(', ') || '—',
                },
              ]),
          {
            clave: 'comision',
            titulo: 'Comisión',
            numerica: true,
            celda: (m) => monto(m.comision),
          },
          {
            clave: 'mantenimiento',
            titulo: 'Mant. 10 %',
            numerica: true,
            celda: (m) => monto(m.mantenimiento),
          },
          { clave: 'neto', titulo: 'Pago neto', numerica: true, celda: (m) => monto(m.neto) },
          {
            clave: 'ahorro',
            titulo: 'Ahorro',
            numerica: true,
            celda: (m) => (
              <span className="inline-flex items-center gap-1">
                <span
                  className={m.ahorro_excede_neto ? 'font-semibold text-rose-700' : ''}
                  title={m.ahorro_excede_neto ? 'Supera el pago neto: corríjalo' : undefined}
                >
                  {monto(m.ahorro)}
                </span>
                {edita ? (
                  <AccionFila icono="edit" etiqueta="Editar ahorro" alPulsar={() => setEditar(m)} />
                ) : null}
              </span>
            ),
          },
          {
            clave: 'transferencia',
            titulo: 'Transferencia',
            numerica: true,
            celda: (m) => monto(m.transferencia),
          },
          {
            clave: 'saldo',
            titulo: 'Saldo de ahorro',
            numerica: true,
            celda: (m) => monto(m.saldo_ahorro),
          },
          {
            clave: 'firma',
            titulo: 'Firma',
            celda: (m) =>
              m.firma.estado === 'firmada' && m.firma.firmado_en ? (
                <Insignia estado="firmado" texto={`Firmó ${formatearHora(m.firma.firmado_en)}`} />
              ) : (
                <Insignia estado="pendiente" />
              ),
          },
        ]}
      />
      {editar ? (
        <PanelAhorro
          jornadaId={l.jornada.id}
          motorista={editar}
          retiene={retiene}
          alCerrar={() => setEditar(null)}
          alGuardar={() => {
            setEditar(null);
            alCambiar();
          }}
        />
      ) : null}
    </>
  );
}

function PanelAhorro({
  jornadaId,
  motorista,
  retiene,
  alCerrar,
  alGuardar,
}: {
  jornadaId: string;
  motorista: LiquidacionMotorista;
  retiene: boolean;
  alCerrar: () => void;
  alGuardar: () => void;
}) {
  const toast = useToast();
  const [texto, setTexto] = useState(String(Number(motorista.ahorro)));
  const [error, setError] = useState<string | null>(null);
  const guardar = useMutation({
    mutationFn: (valor: string) =>
      api.put(
        `/jornadas/${jornadaId}/motoristas/${motorista.motorista.id}/ahorro`,
        { valor },
        { esquema: MotoristaJornada },
      ),
    onSuccess: () => {
      toast('exito', `Ahorro de ${motorista.motorista.nombre} guardado`);
      alGuardar();
    },
    onError: (e) => setError(erroresDe(e).general ?? erroresDe(e).campos.valor ?? e.message),
  });
  return (
    <PanelLateral
      abierto
      titulo={`Ahorro de ${motorista.motorista.nombre}`}
      alCerrar={alCerrar}
      guardando={guardar.isPending}
      error={error}
      alGuardar={() => {
        const v = validarAhorro(texto, motorista.neto, retiene);
        if ('error' in v) setError(v.error);
        else guardar.mutate(v.valor);
      }}
    >
      <p className="text-sm text-slate-600">
        Pago neto de hoy: <span className="cifra font-semibold">{monto(motorista.neto)}</span>. La
        empresa retiene el ahorro y lo descuenta de la transferencia. Si el motorista ya firmó, la
        firma queda sin efecto y se le avisa.
      </p>
      <Campo
        id="ahorro"
        etiqueta="Ahorro voluntario de hoy"
        inputMode="numeric"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
      />
    </PanelLateral>
  );
}

function Fondos({ l }: { l: LiquidacionJornada }) {
  const f = l.fondos;
  if (!f) return null;
  const origen = {
    real: 'fijado por la oficina',
    sugerido: 'sugerido por las compras (falta confirmarlo)',
    precio_fijo: 'sin compras: se usa el precio fijo',
  }[f.gasolina.precio_origen];
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="superficie space-y-3 p-4">
        <h2 className="text-sm font-semibold text-slate-700">Fondo de mantenimiento</h2>
        <div className="grid grid-cols-2 gap-3">
          <TarjetaKpi
            rotulo="Aporte del día"
            icono="build"
            valor={monto(f.mantenimiento.aporte_dia)}
          />
          <TarjetaKpi
            rotulo="Saldo de la bolsa común"
            icono="savings"
            tono="exito"
            valor={monto(f.mantenimiento.saldo)}
            detalle="Liquidaciones definitivas"
          />
        </div>
        <TablaPlanilla
          filas={f.mantenimiento.por_moto}
          claveFila={(m) => m.moto.id}
          vacio="Sin aportes"
          columnas={[
            { clave: 'moto', titulo: 'Moto', celda: (m) => m.moto.nombre },
            {
              clave: 'dia',
              titulo: 'Aporte del día',
              numerica: true,
              celda: (m) => monto(m.aporte_dia),
            },
            {
              clave: 'acumulado',
              titulo: 'Acumulado',
              numerica: true,
              celda: (m) => monto(m.acumulado),
            },
          ]}
        />
      </section>
      <section className="superficie space-y-3 p-4">
        <h2 className="text-sm font-semibold text-slate-700">Diferencia de gasolina</h2>
        <dl className="space-y-1.5 text-sm">
          {(
            [
              ['Precio fijo del galón', monto(f.gasolina.precio_fijo)],
              ['Precio real del galón', `${monto(f.gasolina.precio_real)} (${origen})`],
              ['Diferencia del día', monto(f.gasolina.diferencia_dia)],
              ['Diferencia acumulada', monto(f.gasolina.acumulada)],
            ] as const
          ).map(([rotulo, valor]) => (
            <div key={rotulo} className="flex justify-between gap-4 border-b border-slate-100 py-1">
              <dt className="text-slate-600">{rotulo}</dt>
              <dd className="cifra text-right">{valor}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}

function Beneficiarios({ l, alCambiar }: { l: LiquidacionJornada; alCambiar: () => void }) {
  const yo = useYo();
  const toast = useToast();
  const [transferir, setTransferir] = useState<LineaBeneficiario | null>(null);
  const [retener, setRetener] = useState<LineaBeneficiario | null>(null);
  const [compartir, setCompartir] = useState<{ id: string; nombre: string } | null>(null);
  const reporteDueno = (b: LineaBeneficiario) =>
    l.tipo === 'definitiva' && l.vigente && b.tipo === 'dueno' && b.beneficiario.id
      ? { id: b.beneficiario.id, nombre: b.beneficiario.nombre }
      : null;
  const retencion = useMutation({
    mutationFn: ({ linea, motivo }: { linea: LineaBeneficiario; motivo: string }) =>
      api.post(`/beneficiarios/${linea.id}/retener`, { motivo }, { esquema: EsquemaLinea }),
    onSuccess: () => {
      toast('exito', 'Línea retenida');
      setRetener(null);
      alCambiar();
    },
    onError: (e) => toast('error', e.message),
  });
  return (
    <>
      {l.tipo === 'preliminar' ? (
        <p className="text-sm text-slate-500">
          Las transferencias se registran sobre la liquidación definitiva, al aprobar el cierre.
        </p>
      ) : null}
      <TablaPlanilla<LineaBeneficiario>
        filas={l.beneficiarios}
        claveFila={(b) =>
          b.id ?? `${b.tipo}-${b.beneficiario.id ?? b.beneficiario.nombre}-${b.moto?.id ?? ''}`
        }
        vacio="Sin líneas"
        columnas={[
          { clave: 'tipo', titulo: 'Tipo', celda: (b) => NOMBRE_TIPO[b.tipo] },
          {
            clave: 'beneficiario',
            titulo: 'Beneficiario',
            celda: (b) =>
              b.moto ? `${b.beneficiario.nombre} · ${b.moto.nombre}` : b.beneficiario.nombre,
          },
          {
            clave: 'valor',
            titulo: 'Valor',
            numerica: true,
            celda: (b) => <span className={negativo(b.valor)}>{monto(b.valor)}</span>,
          },
          {
            clave: 'delta',
            titulo: 'Delta',
            numerica: true,
            celda: (b) =>
              Number(b.delta_version_anterior) === 0 ? '—' : monto(b.delta_version_anterior),
          },
          {
            clave: 'cuenta',
            titulo: 'Cuenta',
            celda: (b) =>
              b.cuenta?.numero_cuenta
                ? `${b.cuenta.banco ?? ''} ${b.cuenta.numero_cuenta}`.trim()
                : '—',
          },
          {
            clave: 'estado',
            titulo: 'Estado',
            celda: (b) => (
              <span title={b.motivo_retencion ?? undefined}>
                <Insignia estado={b.estado_transferencia} />
              </span>
            ),
          },
          {
            clave: 'referencia',
            titulo: 'Referencia',
            celda: (b) =>
              b.referencia
                ? `${b.referencia}${b.transferido_en ? ` · ${formatearFecha(b.transferido_en)}` : ''}`
                : '—',
          },
          {
            clave: 'acciones',
            titulo: '',
            celda: (b) => {
              const a = accionesLinea(b, yo.rol, l.vigente);
              const dueno = reporteDueno(b);
              const oficina = yo.rol === 'administrador' || yo.rol === 'secretaria';
              return (
                <div className="flex justify-end gap-1">
                  {dueno && oficina ? (
                    <>
                      <AccionFila
                        icono="picture_as_pdf"
                        etiqueta="Ver el PDF del dueño"
                        alPulsar={() =>
                          void abrirPdf(
                            `/jornadas/${l.jornada.id}/reportes/duenos/${dueno.id}.pdf`,
                          ).catch((e: Error) => toast('error', e.message))
                        }
                      />
                      <AccionFila
                        icono="share"
                        etiqueta="Compartir con el dueño"
                        alPulsar={() => setCompartir(dueno)}
                      />
                    </>
                  ) : null}
                  {a.transferir ? (
                    <AccionFila
                      icono="send_money"
                      etiqueta="Registrar transferencia"
                      alPulsar={() => setTransferir(b)}
                    />
                  ) : null}
                  {a.retener ? (
                    <AccionFila
                      icono="block"
                      etiqueta="Retener"
                      peligro
                      alPulsar={() => setRetener(b)}
                    />
                  ) : null}
                </div>
              );
            },
          },
        ]}
      />
      {transferir ? (
        <PanelTransferencia
          linea={transferir}
          alCerrar={() => setTransferir(null)}
          alGuardar={() => {
            setTransferir(null);
            alCambiar();
          }}
        />
      ) : null}
      {compartir ? (
        <CompartirDueno
          jornadaId={l.jornada.id}
          dueno={compartir}
          alCerrar={() => setCompartir(null)}
        />
      ) : null}
      <ModalConfirmacion
        abierto={retener !== null}
        titulo="Retener pago"
        resumen={`${retener ? NOMBRE_TIPO[retener.tipo] : ''} ${retener?.beneficiario.nombre ?? ''}: ${retener ? monto(retener.valor) : ''}`}
        textoConfirmar="Retener"
        variante="peligro"
        pedirMotivo
        motivoMinimo={10}
        cargando={retencion.isPending}
        alConfirmar={(motivo) => retener && retencion.mutate({ linea: retener, motivo: motivo! })}
        alCancelar={() => setRetener(null)}
      />
    </>
  );
}

function PanelTransferencia({
  linea,
  alCerrar,
  alGuardar,
}: {
  linea: LineaBeneficiario;
  alCerrar: () => void;
  alGuardar: () => void;
}) {
  const toast = useToast();
  const ahora = new Date();
  const [referencia, setReferencia] = useState('');
  const [dia, setDia] = useState(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(ahora),
  );
  const [hora, setHora] = useState(formatearHora(ahora));
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState<string | null>(null);
  const guardar = useMutation({
    mutationFn: (cuerpo: { referencia: string; transferido_en: string }) =>
      api.post(`/beneficiarios/${linea.id}/transferencia`, cuerpo, { esquema: EsquemaLinea }),
    onSuccess: () => {
      toast('exito', 'Transferencia registrada');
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
      titulo="Registrar transferencia"
      alCerrar={alCerrar}
      guardando={guardar.isPending}
      error={general}
      alGuardar={() => {
        const instante = instanteLocal(dia, hora);
        const problemas: Record<string, string> = {};
        if (referencia.trim().length < 4)
          problemas.referencia = 'La referencia tiene de 4 a 60 caracteres';
        if (!instante) problemas.transferido_en = 'Indique la fecha y la hora';
        setErrores(problemas);
        if (Object.keys(problemas).length === 0)
          guardar.mutate({ referencia: referencia.trim(), transferido_en: instante! });
      }}
    >
      <p className="text-sm text-slate-600">
        {NOMBRE_TIPO[linea.tipo]} {linea.beneficiario.nombre}:{' '}
        <span className="cifra font-semibold">{monto(linea.valor)}</span>
        {linea.cuenta?.numero_cuenta
          ? ` · ${linea.cuenta.banco ?? ''} ${linea.cuenta.numero_cuenta}`
          : ''}
      </p>
      <Campo
        id="referencia"
        etiqueta="Referencia"
        maxLength={60}
        value={referencia}
        error={errores.referencia}
        onChange={(e) => setReferencia(e.target.value)}
      />
      <div className="grid grid-cols-2 gap-3">
        <Campo
          id="dia"
          etiqueta="Fecha"
          type="date"
          value={dia}
          error={errores.transferido_en}
          onChange={(e) => setDia(e.target.value)}
        />
        <Campo
          id="hora"
          etiqueta="Hora"
          type="time"
          value={hora}
          onChange={(e) => setHora(e.target.value)}
        />
      </div>
    </PanelLateral>
  );
}
