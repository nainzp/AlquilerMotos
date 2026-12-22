// T083 · Bloqueo de la playa (RF-059): tras 5 min sin actividad la pantalla se cubre y se desbloquea
// con el PIN de 6 dígitos en un teclado numérico grande. «Cambiar de usuario» deja que otro usuario de
// playa tome el dispositivo con su usuario y PIN (la API audita el cambio de operador). Tras 5 PIN
// errados hay que ingresar con la contraseña. Sin señal se desbloquea el mismo usuario si ya confirmó su
// PIN en este dispositivo (offline/pin.ts); cambiar de usuario o ingresar de nuevo exigen conexión.
// Recargar, cerrar la aplicación o abrir la oficina no quitan el bloqueo (comun/sesion/bloqueo.ts).
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { DesbloquearPinRespuesta } from '@malibu/contratos';
import { api, ErrorApi, esSinConexion } from '../../comun/api/cliente.js';
import { Icono } from '../../comun/componentes/Icono.js';
import { NOMBRE_ROL } from '../../comun/componentes/Perfil.js';
import { enLinea } from '../../comun/conexion.js';
import { useSesion, useYo } from '../../comun/sesion/ContextoSesion.js';
import { operaSinConexion, pinSinConexion } from '../../offline/offline.js';
import { INTENTOS_PIN } from '../../offline/pin.js';
import { teclear, useInactividad } from './inactividad.js';

const TECLAS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'borrar', '0', 'ok'] as const;

function PantallaBloqueo({ alDesbloquear }: { alDesbloquear: () => void }) {
  const yo = useYo();
  const { adoptarToken, salir } = useSesion();
  const [otro, setOtro] = useState(false);
  const [usuario, setUsuario] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  /** El PIN es de los usuarios de playa: el administrador vuelve con su contraseña. */
  const tienePin = operaSinConexion(yo.rol);
  const [bloqueoPin, setBloqueoPin] = useState(!tienePin);
  const [enviando, setEnviando] = useState(false);

  /** Sin señal: solo el mismo usuario, con el verificador de este dispositivo. */
  const desbloquearSinSenal = async (valor: string) => {
    setPin('');
    if (otro) return setError('Sin conexión: cambiar de usuario exige señal');
    const r = operaSinConexion(yo.rol)
      ? await pinSinConexion.verificar(yo.id, valor)
      : ({ resultado: 'sin_verificador' } as const);
    switch (r.resultado) {
      case 'correcto':
        return alDesbloquear();
      case 'incorrecto':
        return setError(
          `PIN incorrecto. Le ${r.quedan === 1 ? 'queda 1 intento' : `quedan ${r.quedan} intentos`}.`,
        );
      case 'bloqueado':
        return setError(`${INTENTOS_PIN} intentos fallidos: busque señal para desbloquear`);
      case 'sin_verificador':
        return setError(
          'Sin conexión, y su PIN aún no se ha confirmado en este dispositivo: busque señal para desbloquear',
        );
    }
  };

  const enviar = async (valor: string) => {
    const nombre = otro ? usuario.trim() : yo.usuario;
    if (valor.length !== 6 || !nombre || enviando) return;
    setEnviando(true);
    setError(null);
    try {
      if (!enLinea()) return await desbloquearSinSenal(valor);
      const r = await api.post(
        '/auth/pin/desbloquear',
        { usuario: nombre, pin: valor },
        { esquema: DesbloquearPinRespuesta, limiteMs: 10_000 },
      );
      const quien = await adoptarToken(r.token_acceso, r.dispositivo_secreto);
      if (operaSinConexion(quien.rol))
        void pinSinConexion.recordar(quien.id, valor).catch(() => undefined);
      alDesbloquear();
    } catch (e) {
      if (esSinConexion(e)) return await desbloquearSinSenal(valor);
      setPin('');
      if (e instanceof ErrorApi && e.codigo === 'PIN_BLOQUEADO') setBloqueoPin(true);
      setError(e instanceof ErrorApi ? e.message : 'Sin conexión: intente de nuevo');
    } finally {
      setEnviando(false);
    }
  };

  const pulsar = (tecla: (typeof TECLAS)[number]) => {
    if (tecla === 'ok') return void enviar(pin);
    const nuevo = teclear(pin, tecla);
    setPin(nuevo);
    if (nuevo.length === 6) void enviar(nuevo);
  };

  const pulsarRef = useRef(pulsar);
  pulsarRef.current = pulsar;
  const bloqueoRef = useRef(bloqueoPin);
  bloqueoRef.current = bloqueoPin;

  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      if (bloqueoRef.current) return;
      if (/^\d$/.test(e.key) && !(e.target instanceof HTMLInputElement)) {
        pulsarRef.current(e.key as '0');
      } else if (e.key === 'Backspace' && !(e.target instanceof HTMLInputElement)) {
        pulsarRef.current('borrar');
      }
    };
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Dispositivo bloqueado"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-5 bg-slate-900 p-6 text-white"
    >
      <Icono nombre="lock" className="!text-4xl text-cielo" />
      {otro ? (
        <label className="w-full max-w-xs text-sm">
          <span className="text-slate-300">Usuario</span>
          <input
            autoFocus
            autoCapitalize="none"
            autoComplete="username"
            value={usuario}
            onChange={(e) => setUsuario(e.target.value)}
            className="mt-1 block w-full rounded-lg border-slate-600 bg-slate-800 text-lg text-white"
          />
        </label>
      ) : (
        <div className="text-center">
          <p className="text-lg font-semibold">{yo.nombre}</p>
          <p className="text-sm text-slate-400">{NOMBRE_ROL[yo.rol]}</p>
        </div>
      )}
      <div
        className={bloqueoPin ? 'hidden' : 'flex gap-3'}
        aria-label={`${pin.length} de 6 dígitos`}
      >
        {Array.from({ length: 6 }, (_, i) => (
          <span
            key={i}
            className={`h-4 w-4 rounded-full border-2 border-cielo ${i < pin.length ? 'bg-cielo' : ''}`}
          />
        ))}
      </div>
      <p role="alert" className="min-h-5 text-center text-sm text-rose-300">
        {error}
      </p>
      {bloqueoPin ? (
        <button
          type="button"
          onClick={() => void salir()}
          className="min-h-tactil rounded-xl bg-primario px-6 text-base font-semibold"
        >
          Ingresar con contraseña
        </button>
      ) : (
        <div className="grid w-full max-w-xs grid-cols-3 gap-3">
          {TECLAS.map((t) => (
            <button
              key={t}
              type="button"
              disabled={enviando}
              aria-label={t === 'borrar' ? 'Borrar' : t === 'ok' ? 'Desbloquear' : t}
              onClick={() => pulsar(t)}
              className="flex h-16 items-center justify-center rounded-2xl bg-slate-800 text-2xl font-semibold active:bg-slate-700 disabled:opacity-50"
            >
              {t === 'borrar' ? (
                <Icono nombre="backspace" />
              ) : t === 'ok' ? (
                <Icono nombre="check" />
              ) : (
                t
              )}
            </button>
          ))}
        </div>
      )}
      {tienePin ? (
        <div className="flex gap-4 text-sm">
          <button
            type="button"
            onClick={() => {
              setOtro(!otro);
              setPin('');
              setError(null);
              setBloqueoPin(false);
            }}
            className="min-h-tactil px-3 text-cielo underline"
          >
            {otro ? 'Volver a mi usuario' : 'Cambiar de usuario'}
          </button>
          {bloqueoPin ? null : (
            <button
              type="button"
              onClick={() => void salir()}
              className="min-h-tactil px-3 text-slate-400 underline"
            >
              Ingresar con contraseña
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Envuelve la experiencia de playa con el bloqueo por inactividad. En la oficina (`vigilar` en falso) no
 * cuenta la inactividad, pero un dispositivo que quedó bloqueado en la playa sigue pidiendo el PIN.
 */
export function BloqueoPin({
  children,
  vigilar = true,
}: {
  children: ReactNode;
  vigilar?: boolean;
}) {
  const { bloqueado, desbloquear } = useInactividad({ vigilar });
  // Si se abre ya bloqueado, la pantalla de abajo no se carga hasta que se desbloquee. Si se bloquea
  // durante el uso, se conserva (para no perder un formulario a medias), pero sin foco ni teclado.
  const mostrada = useRef(!bloqueado);
  if (!bloqueado) mostrada.current = true;
  return (
    <>
      {mostrada.current ? (
        <div className="contents" {...(bloqueado ? { inert: '' } : {})}>
          {children}
        </div>
      ) : null}
      {bloqueado ? <PantallaBloqueo alDesbloquear={desbloquear} /> : null}
    </>
  );
}
