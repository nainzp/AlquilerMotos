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
  useState,
} from 'react';
import { IngresoRespuesta, YoRespuesta } from '@malibu/contratos';
import { api } from '../api/cliente.js';
import { TiempoReal } from '../tiempo-real.js';

type Modulo = keyof YoRespuesta['permisos'];
type Accion = 'C' | 'L' | 'A' | 'N' | 'P' | 'E';

export type EstadoSesion =
  { estado: 'cargando' } | { estado: 'anonimo' } | { estado: 'activo'; yo: YoRespuesta };

interface ValorSesion {
  sesion: EstadoSesion;
  ingresar: (usuario: string, contrasena: string) => Promise<YoRespuesta>;
  salir: () => Promise<void>;
  /** Adopta el token de otro operador (desbloqueo con PIN, RF-059) y recarga sus permisos. */
  adoptarToken: (token: string) => Promise<YoRespuesta>;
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

  const cargarYo = useCallback(async () => {
    const yo = await api.get('/auth/yo', { esquema: YoRespuesta });
    setSesion({ estado: 'activo', yo });
    return yo;
  }, []);

  useEffect(() => {
    api.alPerderSesion = () => {
      api.fijarToken(null);
      consultas.clear();
      setSesion({ estado: 'anonimo' });
    };
    void (async () => {
      try {
        if (await api.renovar()) await cargarYo();
        else setSesion({ estado: 'anonimo' });
      } catch {
        setSesion({ estado: 'anonimo' });
      }
    })();
  }, [cargarYo, consultas]);

  const activo = sesion.estado === 'activo';
  useEffect(() => {
    if (!activo) return;
    const tr = new TiempoReal({
      obtenerToken: () => api.tokenAcceso,
      renovar: () => api.renovar(),
      consultas,
    });
    tr.conectar();
    setTiempoReal(tr);
    return () => {
      tr.desconectar();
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
      api.fijarToken(r.token_acceso);
      return cargarYo();
    },
    [cargarYo],
  );

  const salir = useCallback(async () => {
    try {
      await api.post('/auth/salir');
    } finally {
      api.fijarToken(null);
      consultas.clear();
      setSesion({ estado: 'anonimo' });
    }
  }, [consultas]);

  const adoptarToken = useCallback(
    async (token: string) => {
      const anterior = sesion.estado === 'activo' ? sesion.yo.id : null;
      api.fijarToken(token);
      const yo = await cargarYo();
      // Otro operador: nada de lo que se consultó con la sesión anterior queda en memoria.
      if (anterior !== yo.id) consultas.clear();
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
    () => ({ sesion, ingresar, salir, adoptarToken, tienePermiso, tiempoReal }),
    [sesion, ingresar, salir, adoptarToken, tienePermiso, tiempoReal],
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
