// T083 · M-12 Más (SRS 7.3): alto contraste y silencio recordados en este dispositivo, cambio de PIN de
// playa (con la contraseña actual, sin secuencias triviales), versión de la app y cierre de sesión.
import { useMutation, useQuery } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { Link } from 'react-router';
import { pinTrivial } from '@malibu/contratos';
import { api, ErrorApi } from '../comun/api/cliente.js';
import {
  activarPush,
  admitePush,
  configuracionPush,
  desactivarPush,
  quierePush,
  ROLES_PUSH,
} from '../comun/avisos.js';
import { Boton } from '../comun/componentes/Boton.js';
import { Icono } from '../comun/componentes/Icono.js';
import { NOMBRE_ROL } from '../comun/componentes/Perfil.js';
import { useToast } from '../comun/componentes/Toast.js';
import { ModalConfirmacion } from '../comun/componentes/ModalConfirmacion.js';
import { altoContrasteGuardado, aplicarAltoContraste, useEnLinea } from '../comun/conexion.js';
import { nombreEmpresa, useEmpresa } from '../comun/empresa.js';
import { fijarSilencio, sonidoSilenciado, VERSION_APP } from '../comun/preferencias.js';
import { avisar } from '../comun/sonido.js';
import { useSesion, useYo } from '../comun/sesion/ContextoSesion.js';
import { puedeEntrar } from '../comun/sesion/experiencias.js';
import { pinSinConexion } from '../offline/offline.js';
import { useCola } from '../offline/SincronizacionPlaya.js';
import { usePorAprobar } from './PorAprobar.js';
import { SoloConSenal } from './componentes/SinConexion.js';

/** Problema del PIN nuevo antes de enviarlo, o `null`. */
export function problemaPin(pin: string, confirmacion: string): string | null {
  if (!/^\d{6}$/.test(pin)) return 'El PIN tiene 6 dígitos';
  if (pinTrivial(pin)) return 'El PIN no puede ser una secuencia trivial (123456, 111111…)';
  if (pin !== confirmacion) return 'Los dos PIN no coinciden';
  return null;
}

function Ajuste({
  icono,
  texto,
  marcado,
  ocupado = false,
  alCambiar,
}: {
  icono: string;
  texto: string;
  marcado: boolean;
  ocupado?: boolean;
  alCambiar: (v: boolean) => void;
}) {
  return (
    <label className="superficie flex min-h-tactil items-center justify-between p-4">
      <span className="flex items-center gap-2 text-slate-700">
        <Icono nombre={icono} />
        {texto}
      </span>
      <input
        type="checkbox"
        role="switch"
        className="h-6 w-6 rounded border-campo text-primario"
        checked={marcado}
        disabled={ocupado}
        onChange={(e) => alCambiar(e.target.checked)}
      />
    </label>
  );
}

/** T169 · Avisos con la aplicación cerrada: solo JP y PLA, opcional y de cada usuario en este celular. */
function AvisosPush() {
  const yo = useYo();
  const toast = useToast();
  const enLinea = useEnLinea();
  const [activo, setActivo] = useState(() => quierePush(yo.id));
  const aplica = ROLES_PUSH.includes(yo.rol) && admitePush();
  const { data } = useQuery({
    queryKey: ['push'],
    enabled: aplica && enLinea,
    queryFn: configuracionPush,
    staleTime: Infinity,
  });
  const clave = data?.clave_publica ?? null;
  const cambiar = useMutation({
    mutationFn: (v: boolean) => (v ? activarPush(yo.id, clave!) : desactivarPush(yo.id)),
    onSuccess: (_, v) => {
      setActivo(v);
      toast('exito', v ? 'Este celular recibirá los avisos' : 'Avisos desactivados');
    },
    onError: (e) => toast('error', e.message),
  });
  // Sin claves en el servidor, la opción no existe.
  if (!aplica || !clave) return null;
  return (
    <div>
      <Ajuste
        icono="notifications_active"
        texto="Recibir avisos aunque la app esté cerrada"
        marcado={activo}
        ocupado={cambiar.isPending || !enLinea}
        alCambiar={(v) => cambiar.mutate(v)}
      />
      <p className="px-1 pt-1 text-xs text-slate-500">
        Tiempos vencidos y novedades. Deja de recibirlos al cerrar la sesión.
      </p>
    </div>
  );
}

function CambiarPin() {
  const toast = useToast();
  const yo = useYo();
  const enLinea = useEnLinea();
  const [abierto, setAbierto] = useState(false);
  const [contrasena, setContrasena] = useState('');
  const [pin, setPin] = useState('');
  const [confirmacion, setConfirmacion] = useState('');
  const [error, setError] = useState<string | null>(null);
  const guardar = useMutation({
    mutationFn: () => api.put('/auth/pin', { contrasena, pin }),
    onSuccess: () => {
      toast('exito', 'PIN actualizado');
      void pinSinConexion.recordar(yo.id, pin).catch(() => undefined);
      setAbierto(false);
      setContrasena('');
      setPin('');
      setConfirmacion('');
    },
    onError: (e) => setError(e instanceof ErrorApi ? e.message : 'No se pudo guardar'),
  });
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const problema = problemaPin(pin, confirmacion);
    setError(problema);
    if (!problema) guardar.mutate();
  };
  const entrada = 'mt-1 block w-full rounded-lg border-campo text-lg';
  if (!abierto) {
    return (
      <>
        <button
          type="button"
          disabled={!enLinea}
          onClick={() => setAbierto(true)}
          className="superficie flex min-h-tactil w-full items-center gap-2 p-4 text-left text-slate-700 disabled:opacity-50"
        >
          <Icono nombre="pin" />
          Cambiar PIN
        </button>
        <SoloConSenal accion="Cambiar el PIN" />
      </>
    );
  }
  return (
    <form onSubmit={enviar} className="superficie space-y-3 p-4">
      <p className="font-medium text-slate-900">Cambiar PIN</p>
      <label className="block text-sm">
        Contraseña actual
        <input
          type="password"
          autoComplete="current-password"
          className={entrada}
          value={contrasena}
          onChange={(e) => setContrasena(e.target.value)}
        />
      </label>
      <label className="block text-sm">
        PIN nuevo (6 dígitos)
        <input
          type="password"
          inputMode="numeric"
          maxLength={6}
          autoComplete="off"
          className={`${entrada} cifra`}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
        />
      </label>
      <label className="block text-sm">
        Repita el PIN
        <input
          type="password"
          inputMode="numeric"
          maxLength={6}
          autoComplete="off"
          className={`${entrada} cifra`}
          value={confirmacion}
          onChange={(e) => setConfirmacion(e.target.value.replace(/\D/g, ''))}
        />
      </label>
      {error ? (
        <p role="alert" className="text-sm text-rose-700">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Boton type="button" variante="secundario" tactil onClick={() => setAbierto(false)}>
          Cancelar
        </Boton>
        <Boton type="submit" tactil cargando={guardar.isPending}>
          Guardar PIN
        </Boton>
      </div>
    </form>
  );
}

export default function Mas() {
  const yo = useYo();
  const { salir, tienePermiso } = useSesion();
  const porAprobar = usePorAprobar().data?.total ?? 0;
  const [contraste, setContraste] = useState(altoContrasteGuardado);
  const [silencio, setSilencio] = useState(sonidoSilenciado);
  const [saliendo, setSaliendo] = useState(false);
  const pendientes = useCola().operaciones.length;
  const empresa = useEmpresa();
  return (
    <div className="space-y-2">
      <div className="superficie p-4">
        <p className="font-medium text-slate-900">{yo.nombre}</p>
        <p className="text-sm text-slate-500">
          {NOMBRE_ROL[yo.rol]} · {yo.usuario}
        </p>
      </div>
      {tienePermiso('M12', 'P') ? (
        <Link
          to="/playa/por-aprobar"
          className="superficie flex min-h-tactil w-full items-center gap-2 p-4 text-left text-slate-700"
        >
          <Icono nombre="task_alt" />
          <span className="flex-1">Por aprobar</span>
          {porAprobar > 0 ? (
            <span className="cifra rounded-full bg-amber-50 px-2 text-sm text-amber-700">
              {porAprobar}
            </span>
          ) : null}
        </Link>
      ) : null}
      {puedeEntrar(yo.rol, 'admin') ? (
        <Link
          to="/admin"
          className="superficie flex min-h-tactil w-full items-center gap-2 p-4 text-left text-slate-700"
        >
          <Icono nombre="dashboard" />
          <span className="flex-1">Ir a la oficina</span>
          <Icono nombre="chevron_right" className="text-slate-400" />
        </Link>
      ) : null}
      <Ajuste
        icono="contrast"
        texto="Alto contraste"
        marcado={contraste}
        alCambiar={(v) => {
          setContraste(v);
          aplicarAltoContraste(v);
        }}
      />
      <Ajuste
        icono="volume_off"
        texto="Silenciar sonido en este dispositivo"
        marcado={silencio}
        alCambiar={(v) => {
          setSilencio(v);
          fijarSilencio(v);
        }}
      />
      <button
        type="button"
        onClick={() => avisar('vencido', true)}
        className="superficie flex min-h-tactil w-full items-center gap-2 p-4 text-left text-slate-700"
      >
        <Icono nombre="volume_up" />
        Probar el sonido de la alerta
      </button>
      <p className="px-1 text-xs text-slate-500">
        El volumen lo pone el celular: súbalo al máximo y quite el modo silencio o vibración.
      </p>
      <AvisosPush />
      <Link
        to="/playa/sincronizacion"
        className="superficie flex min-h-tactil w-full items-center gap-2 p-4 text-left text-slate-700"
      >
        <Icono nombre="sync" />
        <span className="flex-1">Sincronización</span>
        {pendientes > 0 ? (
          <span className="cifra rounded-full bg-sky-50 px-2 text-sm text-sky-700">
            {pendientes} por enviar
          </span>
        ) : null}
      </Link>
      <CambiarPin />
      <Link
        to="/cambiar-clave"
        className="superficie flex min-h-tactil w-full items-center gap-2 p-4 text-left text-slate-700"
      >
        <Icono nombre="lock" />
        Cambiar contraseña
      </Link>
      <p className="px-1 py-2 text-xs text-slate-500">
        {nombreEmpresa(empresa)} · versión {VERSION_APP}
      </p>
      <button
        type="button"
        onClick={() => (pendientes > 0 ? setSaliendo(true) : void salir())}
        className="superficie flex min-h-tactil w-full items-center gap-2 p-4 text-left text-rose-700"
      >
        <Icono nombre="logout" />
        Cerrar sesión
      </button>
      <ModalConfirmacion
        abierto={saliendo}
        titulo="Hay operaciones sin enviar"
        resumen={`Quedan ${pendientes} por sincronizar. Siguen guardadas en este dispositivo y se envían cuando alguien de la playa vuelva a ingresar aquí con señal; pasadas 24 horas el servidor ya no las acepta.`}
        textoConfirmar="Cerrar sesión"
        variante="peligro"
        alConfirmar={() => void salir()}
        alCancelar={() => setSaliendo(false)}
      />
    </div>
  );
}
