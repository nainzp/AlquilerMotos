// SEG-03 · Cambio de contraseña obligatorio (`debe_cambiar_clave = true`) o voluntario (RF-057, RF-061).
import { type FormEvent, useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { api, ErrorApi } from '../api/cliente.js';
import { Boton } from '../componentes/Boton.js';
import { Icono } from '../componentes/Icono.js';
import { useToast } from '../componentes/Toast.js';
import { Cargando } from './RutaProtegida.js';
import { useSesion } from './ContextoSesion.js';
import { experienciaDeRol, RUTA_DE } from './experiencias.js';

export function PantallaCambiarClave() {
  const { sesion, recargarYo, salir } = useSesion();
  const navegar = useNavigate();
  const toast = useToast();
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [confirmar, setConfirmar] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  if (sesion.estado === 'cargando') return <Cargando />;
  if (sesion.estado === 'anonimo') return <Navigate to="/ingresar" replace />;

  const obligatorio = sesion.yo.debe_cambiar_clave;
  const destino = RUTA_DE[experienciaDeRol(sesion.yo.rol)];

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (nueva.length < 10) {
      setError('La contraseña nueva debe tener al menos 10 caracteres');
      return;
    }
    if (nueva !== confirmar) {
      setError('La confirmación no coincide con la contraseña nueva');
      return;
    }
    setEnviando(true);
    try {
      await api.post('/auth/cambiar-clave', { actual, nueva });
      await recargarYo();
      toast('exito', 'Contraseña actualizada');
      navegar(destino, { replace: true });
    } catch (err) {
      setError(err instanceof ErrorApi ? err.message : 'No se pudo cambiar la contraseña');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <main className="flex min-h-dvh items-center justify-center bg-fondo p-4">
      <div className="superficie w-full max-w-md space-y-5 p-6">
        <header className="space-y-1">
          <div className="flex items-center gap-2 text-primario">
            <Icono nombre="lock" className="!text-2xl" />
            <h1 className="text-xl font-bold text-slate-900">Cambiar contraseña</h1>
          </div>
          <p className="text-sm text-slate-600">
            {obligatorio
              ? 'Su cuenta tiene una contraseña temporal. Cámbiela para continuar.'
              : 'Elija una contraseña de al menos 10 caracteres. Se cerrarán sus demás sesiones.'}
          </p>
        </header>

        <form onSubmit={(e) => void enviar(e)} className="space-y-4">
          <label className="block text-sm font-medium text-slate-700">
            Contraseña actual
            <input
              type="password"
              required
              autoComplete="current-password"
              value={actual}
              onChange={(e) => setActual(e.target.value)}
              className="mt-1 block min-h-tactil w-full rounded-lg border-campo"
            />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Contraseña nueva
            <input
              type="password"
              required
              minLength={10}
              autoComplete="new-password"
              value={nueva}
              onChange={(e) => setNueva(e.target.value)}
              className="mt-1 block min-h-tactil w-full rounded-lg border-campo"
            />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Confirmar contraseña nueva
            <input
              type="password"
              required
              minLength={10}
              autoComplete="new-password"
              value={confirmar}
              onChange={(e) => setConfirmar(e.target.value)}
              className="mt-1 block min-h-tactil w-full rounded-lg border-campo"
            />
          </label>

          {error ? (
            <p role="alert" className="text-sm text-rose-700">
              {error}
            </p>
          ) : null}

          <div className="flex flex-col gap-2 pt-1">
            <Boton type="submit" tactil cargando={enviando} className="w-full">
              Guardar contraseña nueva
            </Boton>
            {obligatorio ? (
              <Boton
                type="button"
                variante="secundario"
                tactil
                className="w-full"
                onClick={() => void salir()}
              >
                Cerrar sesión
              </Boton>
            ) : (
              <Boton
                type="button"
                variante="secundario"
                tactil
                className="w-full"
                onClick={() => navegar(-1)}
              >
                Cancelar
              </Boton>
            )}
          </div>
        </form>
      </div>
    </main>
  );
}
