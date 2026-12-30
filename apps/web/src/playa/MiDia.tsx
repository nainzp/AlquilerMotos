// T127 · M-11 Mi día (RF-034, RF-036, RF-064, RF-065, SRS 7.3): el motorista ve sus servicios, minutos,
// comisión por moto y total, mantenimiento, pago neto, el ahorro voluntario de hoy, la transferencia
// (neto − ahorro retenido), su saldo de ahorro, el estado de la firma y de la transferencia, y firma su
// día con el PIN. La planillera ve su pago por moto y el total; el vendedor, sus ventas del día.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import {
  MiDia as EsquemaMiDia,
  type MiDiaMotorista,
  type MiDiaPlanillero,
  type MiDiaVendedor,
  MotoristaJornada,
  type ServicioMiDia,
  type TransferenciaMiDia,
} from '@malibu/contratos';
import { api, ErrorApi } from '../comun/api/cliente.js';
import { Boton } from '../comun/componentes/Boton.js';
import { EsqueletoFilas } from '../comun/componentes/Esqueleto.js';
import { EstadoVacio } from '../comun/componentes/EstadoVacio.js';
import { HojaInferior } from '../comun/componentes/HojaInferior.js';
import { Icono } from '../comun/componentes/Icono.js';
import { Insignia } from '../comun/componentes/Insignia.js';
import { useToast } from '../comun/componentes/Toast.js';
import { formatearFecha, formatearHora, formatearMonto } from '../comun/formato.js';
import { useSesion, useYo } from '../comun/sesion/ContextoSesion.js';
import { useEnLinea } from '../comun/conexion.js';
import { CLAVE_MI_DIA } from '../comun/tiempo-real.js';
import { conCopia, COPIA } from '../offline/offline.js';
import { aplicarAhorro, visibles } from '../offline/optimista.js';
import { useCola } from '../offline/SincronizacionPlaya.js';
import { useOperacion } from '../offline/useOperacion.js';
import { AvisoPendiente, SoloConSenal } from './componentes/SinConexion.js';
import { validarAhorro } from '../oficina/liquidaciones/liquidacion.js';
import { useJornada } from './hooks/useJornada.js';

const ROLES_MI_DIA = ['motorista', 'planillero', 'vendedor'];

export default function MiDia() {
  const yo = useYo();
  const { tiempoReal } = useSesion();
  const consultas = useQueryClient();
  const propio = ROLES_MI_DIA.includes(yo.rol);
  const consulta = useQuery({
    queryKey: CLAVE_MI_DIA,
    enabled: propio,
    queryFn: () =>
      conCopia(COPIA.miDia, yo.rol, () => api.get('/yo/mi-dia', { esquema: EsquemaMiDia })),
  });
  const { operaciones } = useCola();
  const pendiente = operaciones.some((o) => o.tipo === 'motorista.ahorro');
  const enLinea = useEnLinea();

  // Cualquier cambio que afecte la liquidación llega como `liquidacion.preliminar` (D-6).
  useEffect(() => {
    if (!tiempoReal) return;
    const refrescar = () => void consultas.invalidateQueries({ queryKey: CLAVE_MI_DIA });
    const bajas = ['liquidacion.preliminar', 'notificacion.nueva'].map((e) =>
      tiempoReal.escuchar(e, refrescar, `aviso:${e}`),
    );
    return () => bajas.forEach((b) => b());
  }, [tiempoReal, consultas]);

  if (!propio) {
    return (
      <EstadoVacio
        icono="today"
        titulo="Mi día"
        mensaje="Esta pantalla es para motoristas, planilleras y vendedores."
      />
    );
  }
  if (consulta.isLoading) return <EsqueletoFilas />;
  if (consulta.isError) {
    return (
      <EstadoVacio icono="error" titulo="No se pudo cargar" mensaje={consulta.error.message} />
    );
  }
  const d = consulta.data && aplicarAhorro(consulta.data, visibles(operaciones));
  if (!d?.jornada) {
    return <EstadoVacio icono="event_busy" titulo="No hay jornada abierta hoy" />;
  }
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">Mi día</h1>
          <p className="text-sm text-slate-500">{formatearFecha(d.jornada.fecha)}</p>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold ${
            d.tipo === 'definitiva'
              ? 'bg-emerald-50 text-emerald-700'
              : 'bg-amber-50 text-amber-700'
          }`}
        >
          {d.tipo === 'definitiva' ? `Definitiva v${d.version}` : 'Preliminar'}
        </span>
      </div>
      {pendiente ? <AvisoPendiente /> : null}
      {!enLinea ? (
        <p className="rounded-lg bg-slate-100 p-3 text-sm text-slate-600">
          Sin conexión: son los valores de la última vez que hubo señal. Se recalculan al
          sincronizar.
        </p>
      ) : null}
      {d.advertencias.map((a) => (
        <p
          key={a.codigo}
          role="alert"
          className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800"
        >
          {a.mensaje}
        </p>
      ))}
      {d.motorista ? <DiaMotorista m={d.motorista} jornadaId={d.jornada.id} /> : null}
      {d.planillero ? <DiaPlanillera p={d.planillero} /> : null}
      {d.vendedor ? <DiaVendedor v={d.vendedor} /> : null}
    </div>
  );
}

function Cifra({
  rotulo,
  valor,
  destacado = false,
  detalle,
}: {
  rotulo: string;
  valor: string;
  destacado?: boolean;
  detalle?: string;
}) {
  return (
    <div className={`superficie p-3 ${destacado ? 'ring-2 ring-primario/30' : ''}`}>
      <p className="text-xs text-slate-500">{rotulo}</p>
      <p className={`cifra font-semibold ${destacado ? 'text-2xl text-primario' : 'text-lg'}`}>
        {formatearMonto(valor)}
      </p>
      {detalle ? <p className="text-xs text-slate-500">{detalle}</p> : null}
    </div>
  );
}

function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{titulo}</h2>
      {children}
    </section>
  );
}

function ListaServicios({ servicios, vacio }: { servicios: ServicioMiDia[]; vacio: string }) {
  if (servicios.length === 0) return <p className="text-sm text-slate-500">{vacio}</p>;
  return (
    <ul className="superficie divide-y divide-slate-100">
      {servicios.map((s) => (
        <li key={s.id} className="flex items-center justify-between gap-2 p-3 text-sm">
          <span>
            <span className="font-medium">{s.moto?.nombre ?? 'En la fila'}</span>
            <span className="text-slate-500">
              {' '}
              · {s.minutos} min{s.salida_en ? ` · ${formatearHora(s.salida_en)}` : ''}
            </span>
          </span>
          <span className="cifra">{formatearMonto(s.valor_total)}</span>
        </li>
      ))}
    </ul>
  );
}

function EstadoPago({ pago }: { pago: TransferenciaMiDia | null }) {
  if (!pago) {
    return (
      <p className="text-sm text-slate-500">
        La transferencia se registra cuando la oficina cierre la jornada.
      </p>
    );
  }
  return (
    <div className="superficie flex items-center justify-between p-3 text-sm">
      <span className="cifra font-semibold">{formatearMonto(pago.valor)}</span>
      <span className="flex items-center gap-2">
        {pago.referencia ? <span className="text-slate-500">Ref. {pago.referencia}</span> : null}
        <Insignia estado={pago.estado} />
      </span>
    </div>
  );
}

function DiaMotorista({ m, jornadaId }: { m: MiDiaMotorista; jornadaId: string }) {
  const [firmar, setFirmar] = useState(false);
  const enLinea = useEnLinea();
  const ahorroPendiente = useCola().operaciones.some((o) => o.tipo === 'motorista.ahorro');
  // Las copias guardadas en el celular antes de la bolsa común no traen estos campos: solo cuenta el `false`.
  const fueraDeTurno = m.en_turno === false;
  const porFirmar =
    m.editable && m.firmable !== false && !fueraDeTurno && m.firma.estado !== 'firmada';
  return (
    <>
      {fueraDeTurno ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          No está en la lista de motoristas de hoy: si está trabajando, pida al jefe de playa que lo
          agregue.
        </p>
      ) : m.bolsa ? (
        <p className="superficie p-3 text-sm text-slate-600">
          Entre todos llevan{' '}
          <span className="cifra font-semibold">{formatearMonto(m.bolsa.total)}</span> en
          comisiones. Se reparten en partes iguales entre {m.bolsa.motoristas}{' '}
          {m.bolsa.motoristas === 1 ? 'motorista' : 'motoristas'}.
        </p>
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        <Cifra rotulo={m.bolsa ? 'Su parte' : 'Comisión (20 %)'} valor={m.comision} />
        <Cifra
          rotulo="Mantenimiento (10 %)"
          valor={m.mantenimiento}
          detalle="Va al fondo de mantenimiento"
        />
        <Cifra rotulo="Pago neto" valor={m.neto} />
        <Cifra rotulo="Ahorro de hoy" valor={m.ahorro} />
        <Cifra
          rotulo="Transferencia"
          valor={m.transferencia}
          destacado
          detalle="Pago neto menos el ahorro"
        />
        <Cifra rotulo="Saldo de ahorro" valor={m.saldo_ahorro} detalle="Retenido por la empresa" />
      </div>

      {m.por_moto.length > 0 ? (
        <Seccion titulo="Por moto">
          <ul className="superficie divide-y divide-slate-100">
            {m.por_moto.map((p) => (
              <li key={p.moto.id} className="flex items-center justify-between p-3 text-sm">
                <span className="font-medium">{p.moto.nombre}</span>
                <span className="text-right">
                  <span className="cifra block">{formatearMonto(p.comision)}</span>
                  <span className="cifra block text-xs text-slate-500">
                    ventas {formatearMonto(p.ventas)} · pago neto {formatearMonto(p.neto)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </Seccion>
      ) : null}

      <Seccion
        titulo={`${m.bolsa ? 'Alquileres que atendió' : 'Servicios'} (${m.servicios.length})`}
      >
        <ListaServicios servicios={m.servicios} vacio="Aún no tiene servicios hoy." />
      </Seccion>

      {m.editable && !fueraDeTurno ? <AhorroDeHoy m={m} jornadaId={jornadaId} /> : null}

      <Seccion titulo="Firma">
        <div className="superficie flex items-center justify-between gap-2 p-3">
          {m.firma.estado === 'firmada' && m.firma.firmado_en ? (
            <Insignia estado="firmado" texto={`Firmó a las ${formatearHora(m.firma.firmado_en)}`} />
          ) : (
            <Insignia estado="pendiente" texto="Sin firmar" />
          )}
          {porFirmar ? (
            <Boton
              icono="draw"
              tactil
              // Se firma lo que calculó el servidor: con el ahorro en la cola, primero se sincroniza.
              disabled={!enLinea || ahorroPendiente}
              onClick={() => setFirmar(true)}
            >
              Firmar mi día
            </Boton>
          ) : null}
        </div>
        {porFirmar ? <SoloConSenal accion="Firmar el día" /> : null}
        {m.editable && !fueraDeTurno && m.firmable === false ? (
          <p className="text-xs text-slate-500">
            Podrá firmar cuando la oficina inicie el cierre: hasta entonces, cada alquiler cambia su
            parte.
          </p>
        ) : null}
      </Seccion>

      <Seccion titulo="Transferencia">
        <EstadoPago pago={m.pago} />
      </Seccion>

      {firmar ? <FirmarDia m={m} jornadaId={jornadaId} alCerrar={() => setFirmar(false)} /> : null}
    </>
  );
}

function AhorroDeHoy({ m, jornadaId }: { m: MiDiaMotorista; jornadaId: string }) {
  const toast = useToast();
  const consultas = useQueryClient();
  const { data: estado } = useJornada();
  const retiene = estado?.snapshot.parametros['motorista.retiene_ahorro'] ?? true;
  const [texto, setTexto] = useState(String(Number(m.ahorro)));
  const [error, setError] = useState<string | null>(null);
  const operar = useOperacion();
  const guardar = useMutation({
    mutationFn: (valor: string) =>
      operar({
        tipo: 'motorista.ahorro',
        entidadId: m.empleado_id,
        carga: { jornada_id: jornadaId, valor },
      }),
    onSuccess: (r) => {
      if (r.encolada) toast('info', 'Ahorro guardado: se envía al volver la señal');
      else toast('exito', 'Ahorro guardado');
      void consultas.invalidateQueries({ queryKey: CLAVE_MI_DIA });
    },
    onError: (e) => setError(e.message),
  });
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const v = validarAhorro(texto, m.neto, retiene);
    if ('error' in v) setError(v.error);
    else {
      setError(null);
      guardar.mutate(v.valor);
    }
  };
  return (
    <Seccion titulo="Ahorro voluntario de hoy">
      <form onSubmit={enviar} className="superficie space-y-2 p-3">
        <div className="flex gap-2">
          <label className="flex-1 text-sm">
            <span className="sr-only">Ahorro voluntario de hoy</span>
            <input
              inputMode="numeric"
              className="block w-full rounded-lg border-campo text-lg cifra"
              value={texto}
              aria-invalid={Boolean(error)}
              onChange={(e) => setTexto(e.target.value)}
            />
          </label>
          <Boton type="submit" variante="secundario" tactil cargando={guardar.isPending}>
            Guardar
          </Boton>
        </div>
        <p className="text-xs text-slate-500">
          La empresa lo guarda a su nombre y lo descuenta de la transferencia. Máximo{' '}
          {formatearMonto(m.neto)}.
        </p>
        {error ? (
          <p role="alert" className="text-sm text-rose-700">
            {error}
          </p>
        ) : null}
      </form>
    </Seccion>
  );
}

function FirmarDia({
  m,
  jornadaId,
  alCerrar,
}: {
  m: MiDiaMotorista;
  jornadaId: string;
  alCerrar: () => void;
}) {
  const toast = useToast();
  const consultas = useQueryClient();
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const firma = useMutation({
    mutationFn: () =>
      api.post(
        `/jornadas/${jornadaId}/motoristas/${m.empleado_id}/firma`,
        { pin, hash: m.huella },
        { esquema: MotoristaJornada },
      ),
    onSuccess: () => {
      toast('exito', 'Su día quedó firmado');
      void consultas.invalidateQueries({ queryKey: CLAVE_MI_DIA });
      alCerrar();
    },
    onError: (e) => {
      setPin('');
      if (e instanceof ErrorApi && e.codigo === 'HUELLA_DESACTUALIZADA') {
        void consultas.invalidateQueries({ queryKey: CLAVE_MI_DIA });
        toast('alerta', e.message);
        alCerrar();
      } else setError(e.message);
    },
  });
  return (
    <HojaInferior
      abierta
      titulo="Firmar mi día"
      alCerrar={alCerrar}
      pie={
        <Boton
          icono="draw"
          tactil
          className="w-full"
          disabled={!/^\d{6}$/.test(pin)}
          cargando={firma.isPending}
          onClick={() => firma.mutate()}
        >
          Firmar
        </Boton>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-slate-600">
          Con su PIN confirma su comisión de{' '}
          <span className="cifra font-semibold">{formatearMonto(m.comision)}</span> y su ahorro de{' '}
          <span className="cifra font-semibold">{formatearMonto(m.ahorro)}</span>. Si alguno cambia,
          tendrá que firmar de nuevo.
        </p>
        <label className="block text-sm">
          PIN
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            autoComplete="off"
            autoFocus
            className="cifra mt-1 block w-full rounded-lg border-campo text-center text-2xl tracking-[0.5em]"
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          />
        </label>
        {error ? (
          <p role="alert" className="flex items-center gap-1 text-sm text-rose-700">
            <Icono nombre="error" className="!text-base" />
            {error}
          </p>
        ) : null}
      </div>
    </HojaInferior>
  );
}

function DiaPlanillera({ p }: { p: MiDiaPlanillero }) {
  return (
    <>
      <Cifra
        rotulo="Total del día"
        valor={p.total}
        destacado
        detalle={`${p.minutos} min cobrados entre todas las motos`}
      />
      <Seccion titulo="Lo que aporta cada moto">
        {p.por_moto.length === 0 ? (
          <p className="text-sm text-slate-500">Aún no hay minutos cobrados hoy.</p>
        ) : (
          <ul className="superficie divide-y divide-slate-100">
            {p.por_moto.map((x) => (
              <li key={x.moto.id} className="flex items-center justify-between p-3 text-sm">
                <span>
                  <span className="font-medium">{x.moto.nombre}</span>
                  <span className="text-slate-500"> · {x.minutos} min</span>
                </span>
                <span className="cifra">{formatearMonto(x.pago)}</span>
              </li>
            ))}
          </ul>
        )}
      </Seccion>
      <Seccion titulo="Transferencia">
        <EstadoPago pago={p.pago} />
      </Seccion>
    </>
  );
}

function DiaVendedor({ v }: { v: MiDiaVendedor }) {
  return (
    <>
      <Cifra
        rotulo="Ventas del día"
        valor={v.total}
        destacado
        detalle={`${v.ventas.length} servicio(s)`}
      />
      <Seccion titulo="Mis ventas">
        <ListaServicios servicios={v.ventas} vacio="Aún no tiene ventas hoy." />
      </Seccion>
    </>
  );
}
