// T154 · M-10 Sincronización (SRS 7.3, RF-062, RF-063): qué falta por enviar, qué no se pudo aplicar y
// cómo resolverlo: cambiar la moto, reintentar o descartar. Nada se descarta sin confirmarlo.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { EstadoJornadaActual } from '@malibu/contratos';
import { DesbloquearPinRespuesta } from '@malibu/contratos';
import { api } from '../comun/api/cliente.js';
import { Boton } from '../comun/componentes/Boton.js';
import { EstadoVacio } from '../comun/componentes/EstadoVacio.js';
import { Icono } from '../comun/componentes/Icono.js';
import { ModalConfirmacion } from '../comun/componentes/ModalConfirmacion.js';
import { useToast } from '../comun/componentes/Toast.js';
import { useEnLinea } from '../comun/conexion.js';
import { formatearFecha, formatearHora } from '../comun/formato.js';
import { useSesion, useYo } from '../comun/sesion/ContextoSesion.js';
import { CLAVE_ESTADO, CLAVE_JORNADA } from '../comun/tiempo-real.js';
import { conDependientes, type OperacionLocal } from '../offline/cola.js';
import { cola, operaSinConexion, pinSinConexion, sincronizador } from '../offline/offline.js';
import {
  detalleOperacion,
  ICONO_OPERACION,
  NOMBRE_OPERACION,
} from '../offline/resumen-operacion.js';
import { useCola, useSincronizador } from '../offline/SincronizacionPlaya.js';
import { useJornada } from './hooks/useJornada.js';

const CAMPO = 'min-h-tactil w-full rounded-lg border-campo focus:border-cian focus:ring-cian';

export default function Sincronizacion() {
  const yo = useYo();
  const { operaciones } = useCola();
  const { data: estado } = useJornada();
  const conProblema = operaciones.filter((o) => o.situacion !== 'pendiente');
  const porEnviar = operaciones.filter((o) => o.situacion === 'pendiente');

  if (!operaSinConexion(yo.rol)) {
    return (
      <EstadoVacio
        icono="cloud_done"
        titulo="Su rol trabaja en línea"
        mensaje="La operación sin señal es para el equipo de playa: jefe de playa, planillero, motoristas y vendedores."
      />
    );
  }
  return (
    <div className="space-y-4">
      <h1 className="text-lg font-semibold">Sincronización</h1>
      <Resumen pendientes={porEnviar.length} />

      {conProblema.length > 0 ? (
        <section className="space-y-2" aria-label="Por resolver">
          <h2 className="text-sm font-semibold text-rose-700">Por resolver</h2>
          {conProblema.map((op) => (
            <ConProblema key={op.id} op={op} todas={operaciones} estado={estado} />
          ))}
        </section>
      ) : null}

      {porEnviar.length > 0 ? (
        <section className="space-y-2" aria-label="Por enviar">
          <h2 className="text-sm font-semibold text-slate-700">Por enviar</h2>
          <ul className="superficie divide-y divide-slate-100">
            {porEnviar.map((op) => (
              <li key={op.id} className="p-3">
                <Renglon op={op} todas={operaciones} estado={estado} />
                {op.en_espera ? (
                  <p className="mt-1 pl-8 text-xs text-amber-700">
                    Espera a que se resuelva una operación anterior
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {operaciones.length === 0 ? (
        <EstadoVacio
          icono="cloud_done"
          titulo="Todo está sincronizado"
          mensaje="No hay operaciones guardadas en este dispositivo."
        />
      ) : null}
      <ActivarPin />
    </div>
  );
}

function Resumen({ pendientes }: { pendientes: number }) {
  const enLinea = useEnLinea();
  const s = useSincronizador();
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    if (s.proximoEn === null) return;
    setAhora(Date.now());
    const t = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(t);
  }, [s.proximoEn]);
  const faltan = s.proximoEn === null ? null : Math.max(0, Math.ceil((s.proximoEn - ahora) / 1000));
  return (
    <section className="superficie space-y-3 p-4">
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-slate-500">Conexión</dt>
          <dd className="font-semibold">{enLinea ? 'En línea' : 'Sin conexión'}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Por enviar</dt>
          <dd className="cifra font-semibold">{pendientes}</dd>
        </div>
        <div className="col-span-2">
          <dt className="text-slate-500">Último envío</dt>
          <dd className="font-semibold">
            {s.ultimaEn
              ? formatearHora(new Date(s.ultimaEn))
              : 'Ninguno desde que abrió la aplicación'}
          </dd>
        </div>
      </dl>
      {s.error && pendientes > 0 ? (
        <p className="text-sm text-amber-700">
          {s.error}
          {faltan !== null ? ` Próximo intento en ${faltan} s.` : ''}
        </p>
      ) : null}
      {pendientes > 0 ? (
        <Boton
          tactil
          className="w-full"
          icono="sync"
          cargando={s.enviando}
          onClick={() => void sincronizador.ahora()}
        >
          Reintentar ahora
        </Boton>
      ) : null}
    </section>
  );
}

interface PropsOperacion {
  op: OperacionLocal;
  todas: readonly OperacionLocal[];
  estado: EstadoJornadaActual | null | undefined;
}

function Renglon({ op, todas, estado }: PropsOperacion) {
  const yo = useYo();
  const fecha = formatearFecha(op.creada_en_disp);
  return (
    <div className="flex items-start gap-2 text-sm">
      <Icono nombre={ICONO_OPERACION[op.tipo]} className="!text-xl text-slate-500" />
      <div className="flex-1">
        <p className="font-medium">
          {NOMBRE_OPERACION[op.tipo]}
          <span className="font-normal text-slate-600"> {detalleOperacion(op, estado, todas)}</span>
        </p>
        <p className="text-xs text-slate-500">
          {fecha === formatearFecha(new Date()) ? '' : `${fecha}, `}
          {formatearHora(op.creada_en_disp)}
          {op.archivos.length > 0
            ? ` · ${op.archivos.length} ${op.archivos.length === 1 ? 'foto' : 'fotos'}`
            : ''}
          {op.usuario_id !== yo.id ? ' · registrada por otro usuario' : ''}
        </p>
      </div>
    </div>
  );
}

function ConProblema({ op, todas, estado }: PropsOperacion) {
  const yo = useYo();
  const consultas = useQueryClient();
  const toast = useToast();
  const [eligiendo, setEligiendo] = useState(false);
  const [descartando, setDescartando] = useState(false);
  const puedeModificar = op.usuario_id === yo.id || yo.rol === 'jefe_playa';
  const dependientes = conDependientes(todas, op.id).length - 1;
  const libres =
    estado?.motos.filter((m) => m.estado === 'disponible' && m.servicio_actual_id === null) ?? [];

  const reintentar = useMutation({
    mutationFn: async (cambios: Record<string, unknown> | null) => {
      if (cambios) await cola.resolver(op.id, cambios);
      else if (op.version_previa !== null) {
        // El servicio pudo cambiar en la oficina: se intenta sobre la versión que tiene ahora el servidor.
        await consultas.refetchQueries({ queryKey: CLAVE_ESTADO });
        const actual = consultas
          .getQueryData<EstadoJornadaActual | null>(CLAVE_ESTADO)
          ?.servicios.find((s) => s.id === op.entidad_id);
        await cola.alinearVersion(op.id, actual?.version ?? op.version_previa);
      } else await cola.resolver(op.id);
      await sincronizador.ahora();
    },
    onSuccess: () => setEligiendo(false),
    onError: (e) => toast('error', e.message),
  });
  const descartar = useMutation({
    mutationFn: () => cola.descartar(op.id),
    onSuccess: () => {
      void consultas.invalidateQueries({ queryKey: CLAVE_JORNADA });
      void sincronizador.ahora();
      toast('info', 'Operación descartada');
    },
  });

  return (
    <article className="superficie space-y-3 border-l-4 border-l-peligro p-3">
      <Renglon op={op} todas={todas} estado={estado} />
      <p className="text-sm text-rose-700">{op.mensaje ?? 'El servidor no pudo aplicarla.'}</p>
      {eligiendo ? (
        <div className="space-y-2" role="group" aria-label="Otra moto">
          <p className="text-sm text-slate-700">
            {op.tipo === 'servicio.cambiar_moto' ? '¿A cuál moto cambió?' : '¿En cuál moto salió?'}
          </p>
          {libres.length === 0 ? (
            <p className="text-sm text-slate-500">No hay otra moto disponible ahora.</p>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {libres.map((m) => (
                <Boton
                  key={m.moto_id}
                  tactil
                  variante="secundario"
                  disabled={reintentar.isPending}
                  onClick={() => reintentar.mutate({ moto_id: m.moto_id })}
                >
                  {m.nombre}
                </Boton>
              ))}
            </div>
          )}
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {puedeModificar && op.opciones.includes('cambiar_moto') ? (
          <Boton tactil icono="swap_horiz" onClick={() => setEligiendo(!eligiendo)}>
            Cambiar moto
          </Boton>
        ) : null}
        {op.opciones.includes('reintentar') ? (
          <Boton
            tactil
            icono="refresh"
            cargando={reintentar.isPending}
            onClick={() => reintentar.mutate(null)}
          >
            Reintentar
          </Boton>
        ) : null}
        {puedeModificar ? (
          <Boton
            tactil
            variante="secundario"
            icono="delete"
            className="text-rose-700"
            onClick={() => setDescartando(true)}
          >
            Descartar
          </Boton>
        ) : null}
      </div>
      {!puedeModificar ? (
        <p className="text-xs text-slate-500">
          Solo quien registró esta operación o el jefe de playa puede modificarla o descartarla.
        </p>
      ) : null}
      <ModalConfirmacion
        abierto={descartando}
        titulo={`Descartar: ${NOMBRE_OPERACION[op.tipo].toLowerCase()}`}
        resumen={
          dependientes > 0
            ? `Esta operación y ${dependientes === 1 ? 'la que depende' : `las ${dependientes} que dependen`} de ella se borran de este dispositivo y no quedarán en el sistema.`
            : 'Esta operación se borra de este dispositivo y no quedará en el sistema.'
        }
        textoConfirmar="Descartar"
        variante="peligro"
        cargando={descartar.isPending}
        alConfirmar={() => descartar.mutate()}
        alCancelar={() => setDescartando(false)}
      />
    </article>
  );
}

/** El desbloqueo sin señal necesita que el PIN se haya confirmado una vez en línea en este dispositivo. */
function ActivarPin() {
  const yo = useYo();
  const enLinea = useEnLinea();
  const toast = useToast();
  const { adoptarToken } = useSesion();
  const [falta, setFalta] = useState(false);
  const [pin, setPin] = useState('');
  useEffect(() => {
    void pinSinConexion
      .listo(yo.id)
      .then((listo) => setFalta(!listo))
      .catch(() => undefined);
  }, [yo.id]);
  const activar = useMutation({
    mutationFn: async () => {
      const r = await api.post(
        '/auth/pin/desbloquear',
        { usuario: yo.usuario, pin },
        { esquema: DesbloquearPinRespuesta },
      );
      await adoptarToken(r.token_acceso);
      await pinSinConexion.recordar(yo.id, pin);
    },
    onSuccess: () => {
      setFalta(false);
      toast('exito', 'Listo: ya puede desbloquear este dispositivo sin señal');
    },
    onError: (e) => {
      setPin('');
      toast('error', e.message);
    },
  });
  if (!falta || !enLinea) return null;
  return (
    <form
      className="superficie space-y-2 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (pin.length === 6) activar.mutate();
      }}
    >
      <h2 className="text-sm font-semibold text-slate-700">Desbloqueo sin señal</h2>
      <p className="text-sm text-slate-600">
        Confirme su PIN una vez con señal para poder desbloquear este dispositivo cuando no la haya.
      </p>
      <label className="block text-sm text-slate-700">
        PIN de 6 dígitos
        <input
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={6}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          className={CAMPO}
        />
      </label>
      <Boton
        type="submit"
        tactil
        variante="secundario"
        className="w-full"
        disabled={pin.length !== 6}
        cargando={activar.isPending}
      >
        Confirmar PIN
      </Boton>
    </form>
  );
}
