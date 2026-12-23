// T058 · Sesión de la PWA: el token de acceso vive solo en memoria; al cargar se intenta renovar con la
// cookie HttpOnly (R-08). También conecta el tiempo real mientras haya sesión (T061).
import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { IngresoRespuesta, YoRespuesta } from '@malibu/contratos';
import { api, esSinConexion, guardarSecretoDispositivo } from '../api/cliente.js';
import { desuscribirPushLocal, reponerPush } from '../avisos.js';
import { cuandoVuelva } from '../conexion.js';
import { olvidarConsultasDeSesion } from '../empresa.js';
import { TiempoReal } from '../tiempo-real.js';
import { bloqueoPlaya } from './bloqueo.js';
import {
  olvidarSesion,
  recordarSesion,
  salidaPendiente,
  sesionRecordada,
} from './sesion-recordada.js';

type Modulo = keyof YoRespuesta['permisos'];
type Accion = 'C' | 'L' | 'A' | 'N' | 'P' | 'E';

export type EstadoSesion =
  | { estado: 'cargando' }
  /** `anterior`: de quién era la sesión que terminó; `salio`: la cerró a propósito (no venció). */
  | { estado: 'anonimo'; anterior?: string; salio?: boolean }
  | { estado: 'activo'; yo: YoRespuesta };

interface ValorSesion {
  sesion: EstadoSesion;
  ingresar: (usuario: string, contrasena: string) => Promise<YoRespuesta>;
  salir: () => Promise<void>;
  /** Adopta el token de otro operador (desbloqueo con PIN, RF-059) y recarga sus permisos. */
  adoptarToken: (token: string, dispositivoSecreto?: string) => Promise<YoRespuesta>;
  /** Recarga `/auth/yo` tras cambios de cuenta (p. ej. cambio de contraseña temporal). */
  recargarYo: () => Promise<YoRespuesta>;
  tienePermiso: (modulo: Modulo, accion: Accion) => boolean;
  tiempoReal: TiempoReal | null;
}

const Contexto = createContext<ValorSesion | null>(null);

/** ¿Tienen los permisos efectivos (GET /auth/yo) esta acción en el módulo, con cualquier alcance? */
export function permite(
  permisos: YoRespuesta['permisos'],
  modulo: string,
  accion: Accion,
): boolean {
  return Boolean(permisos[modulo]?.[accion]);
}

export function ProveedorSesion({ children }: { children: ReactNode }) {
  const consultas = useQueryClient();
  const [sesion, setSesion] = useState<EstadoSesion>({ estado: 'cargando' });
  const [tiempoReal, setTiempoReal] = useState<TiempoReal | null>(null);
  const tiempoRealRef = useRef<TiempoReal | null>(null);
  /** Con la sesión recordada sin señal no hay token: el tiempo real espera a la renovación. */
  const [conToken, setConToken] = useState(false);

  const cargarYo = useCallback(async () => {
    const yo = await api.get('/auth/yo', { esquema: YoRespuesta });
    await recordarSesion(yo);
    setSesion({ estado: 'activo', yo });
    setConToken(true);
    void reponerPush(yo.id, yo.rol).catch(() => undefined);
    return yo;
  }, []);

  const terminar = useCallback(
    (salio = false) => {
      api.fijarToken(null);
      api.sesionRecordada = false;
      bloqueoPlaya.quitar();
      olvidarConsultasDeSesion(consultas);
      setConToken(false);
      setSesion((previa) => ({
        estado: 'anonimo',
        salio,
        ...(previa.estado === 'activo'
          ? { anterior: previa.yo.id }
          : previa.estado === 'anonimo' && previa.anterior
            ? { anterior: previa.anterior }
            : {}),
      }));
      void olvidarSesion();
      void desuscribirPushLocal().catch(() => undefined);
    },
    [consultas],
  );

  useEffect(() => {
    api.alPerderSesion = () => terminar();
    /** Un cierre de sesión hecho sin señal se completa antes que cualquier otra cosa. */
    const completarSalida = async () => {
      if (await api.renovar()) await api.post('/auth/salir');
      salidaPendiente.fijar(false);
      terminar(true);
    };
    const recordar = async () => {
      const yo = salidaPendiente.hay() ? null : await sesionRecordada();
      if (!yo) return setSesion({ estado: 'anonimo' });
      api.sesionRecordada = true;
      setSesion({ estado: 'activo', yo });
    };
    void (async () => {
      try {
        const r = await api.intentarRenovar();
        if (r === 'sin_conexion') await recordar();
        else if (r === 'rechazada') terminar();
        else if (salidaPendiente.hay()) await completarSalida();
        else await cargarYo();
      } catch (error) {
        if (esSinConexion(error)) await recordar();
        else setSesion({ estado: 'anonimo' });
      }
    })();
    const alRecuperar = () => {
      void (async () => {
        try {
          if (salidaPendiente.hay()) return await completarSalida();
          if (api.sesionRecordada) {
            const r = await api.intentarRenovar();
            if (r === 'rechazada') return terminar();
            if (r === 'renovada') await cargarYo();
          }
          await consultas.invalidateQueries();
        } catch {
          // La señal volvió a caer: se repite en la siguiente recuperación.
        }
      })();
    };
    const alVolverRed = () => {
      if (salidaPendiente.hay() || api.sesionRecordada) alRecuperar();
    };
    cuandoVuelva(alRecuperar);
    window.addEventListener('online', alVolverRed);
    return () => {
      cuandoVuelva(null);
      window.removeEventListener('online', alVolverRed);
    };
  }, [cargarYo, consultas, terminar]);

  const activo = sesion.estado === 'activo' && conToken;
  useEffect(() => {
    if (!activo) return;
    const tr = new TiempoReal({
      obtenerToken: () => api.tokenAcceso,
      renovar: () => api.renovar(),
      consultas,
    });
    tr.conectar();
    tiempoRealRef.current = tr;
    setTiempoReal(tr);
    return () => {
      tr.desconectar();
      if (tiempoRealRef.current === tr) tiempoRealRef.current = null;
      setTiempoReal(null);
    };
  }, [activo, consultas]);

  const ingresar = useCallback(
    async (usuario: string, contrasena: string) => {
      const r = await api.post(
        '/auth/ingresar',
        { usuario, contrasena },
        { esquema: IngresoRespuesta, renovarSi401: false },
      );
      guardarSecretoDispositivo(r.dispositivo_secreto);
      api.fijarToken(r.token_acceso);
      api.sesionRecordada = false;
      bloqueoPlaya.quitar();
      salidaPendiente.fijar(false);
      return cargarYo();
    },
    [cargarYo],
  );

  const salir = useCallback(async () => {
    try {
      await api.post('/auth/salir', undefined, { limiteMs: 10_000 });
    } catch (error) {
      if (esSinConexion(error)) salidaPendiente.fijar(true);
    } finally {
      terminar(true);
    }
  }, [terminar]);

  const adoptarToken = useCallback(
    async (token: string, dispositivoSecreto?: string) => {
      const anterior = sesion.estado === 'activo' ? sesion.yo.id : null;
      guardarSecretoDispositivo(dispositivoSecreto);
      api.fijarToken(token);
      // El servidor ya validó el PIN: el bloqueo guardado termina aquí, aunque cambie la pantalla.
      bloqueoPlaya.quitar();
      // El socket seguía autenticado con la sesión anterior (ya revocada): se reconecta con el token nuevo.
      tiempoRealRef.current?.reconectar();
      const yo = await cargarYo();
      // Otro operador: nada de lo que se consultó con la sesión anterior queda en memoria.
      if (anterior !== yo.id) olvidarConsultasDeSesion(consultas);
      return yo;
    },
    [cargarYo, consultas, sesion],
  );

  const tienePermiso = useCallback(
    (modulo: Modulo, accion: Accion) =>
      sesion.estado === 'activo' && permite(sesion.yo.permisos, modulo, accion),
    [sesion],
  );

  const valor = useMemo(
    () => ({
      sesion,
      ingresar,
      salir,
      adoptarToken,
      recargarYo: cargarYo,
      tienePermiso,
      tiempoReal,
    }),
    [sesion, ingresar, salir, adoptarToken, cargarYo, tienePermiso, tiempoReal],
  );
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useSesion(): ValorSesion {
  const valor = useContext(Contexto);
  if (!valor) throw new Error('useSesion debe usarse dentro de <ProveedorSesion>');
  return valor;
}

/** Usuario de la sesión activa (solo dentro de rutas protegidas). */
export function useYo(): YoRespuesta {
  const { sesion } = useSesion();
  if (sesion.estado !== 'activo') throw new Error('No hay sesión activa');
  return sesion.yo;
}
