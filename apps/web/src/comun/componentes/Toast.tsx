// T055 · Toasts (SRS 7.1): arriba a la derecha en escritorio (debajo del encabezado,
// para no tapar el indicador de conexión) y abajo en móvil; 4 s; los de error
// persisten hasta cerrarlos.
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
import { Icono } from './Icono.js';

export type TipoToast = 'exito' | 'info' | 'alerta' | 'error';
interface Toast {
  id: number;
  tipo: TipoToast;
  mensaje: string;
}

const ESTILO: Record<TipoToast, { icono: string; clases: string }> = {
  exito: { icono: 'check_circle', clases: 'border-emerald-200 text-emerald-700' },
  info: { icono: 'info', clases: 'border-sky-200 text-sky-700' },
  alerta: { icono: 'warning', clases: 'border-amber-200 text-amber-700' },
  error: { icono: 'error', clases: 'border-rose-200 text-rose-700' },
};

export const DURACION_TOAST_MS = 4000;

const Contexto = createContext<(tipo: TipoToast, mensaje: string) => void>(() => undefined);

export function ProveedorToasts({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const relojes = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const cerrar = useCallback((id: number) => {
    const reloj = relojes.current.get(id);
    if (reloj) {
      clearTimeout(reloj);
      relojes.current.delete(id);
    }
    setToasts((t) => t.filter((x) => x.id !== id));
  }, []);
  const mostrar = useCallback(
    (tipo: TipoToast, mensaje: string) => {
      const id = Date.now() + Math.random();
      setToasts((t) => [...t, { id, tipo, mensaje }]);
      if (tipo !== 'error') {
        const reloj = setTimeout(() => cerrar(id), DURACION_TOAST_MS);
        relojes.current.set(id, reloj);
      }
    },
    [cerrar],
  );
  useEffect(() => {
    const activos = relojes.current;
    return () => {
      for (const reloj of activos.values()) clearTimeout(reloj);
      activos.clear();
    };
  }, []);
  const valor = useMemo(() => mostrar, [mostrar]);
  return (
    <Contexto.Provider value={valor}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 bottom-20 z-50 flex flex-col gap-2 sm:inset-x-auto sm:bottom-auto sm:right-4 sm:top-16 sm:w-96"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.tipo === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto flex items-start gap-2 rounded-xl border bg-white p-3 text-sm shadow-lg ${ESTILO[t.tipo].clases}`}
          >
            <Icono nombre={ESTILO[t.tipo].icono} />
            <p className="flex-1 text-slate-700">{t.mensaje}</p>
            <button
              type="button"
              onClick={() => cerrar(t.id)}
              className="text-slate-400 hover:text-slate-600"
              aria-label="Cerrar"
            >
              <Icono nombre="close" />
            </button>
          </div>
        ))}
      </div>
    </Contexto.Provider>
  );
}

export const useToast = () => useContext(Contexto);
