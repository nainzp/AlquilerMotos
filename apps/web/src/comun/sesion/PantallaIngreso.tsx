// T058 · O-01 / M-01: ingreso con usuario y contraseña, «Mostrar contraseña» y los mensajes genéricos
// de la API («Usuario o contraseña incorrectos», «Cuenta bloqueada temporalmente»).
import { type FormEvent, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ErrorApi } from '../api/cliente.js';
import { Boton } from '../componentes/Boton.js';
import { Icono } from '../componentes/Icono.js';
import { experienciaDeRol, RUTA_DE } from './experiencias.js';
import { useSesion } from './ContextoSesion.js';

export function PantallaIngreso() {
  const { sesion, ingresar } = useSesion();
  const navegar = useNavigate();
  const ubicacion = useLocation();
  const [usuario, setUsuario] = useState('');
  const [contrasena, setContrasena] = useState('');
  const [mostrar, setMostrar] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  if (sesion.estado === 'activo')
    return <Navigate to={RUTA_DE[experienciaDeRol(sesion.yo.rol)]} replace />;

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setEnviando(true);
    try {
      const yo = await ingresar(usuario.trim(), contrasena);
      const desde = (ubicacion.state as { desde?: string } | null)?.desde;
      navegar(desde ?? RUTA_DE[experienciaDeRol(yo.rol)], { replace: true });
    } catch (err) {
      // Los mensajes de la API y del cliente ya dicen qué pasó (credenciales, bloqueo, sin conexión,
      // servidor caído); un error que no es de la API es un fallo de la propia aplicación.
      setError(
        err instanceof ErrorApi
          ? err.message
          : 'No se pudo completar el ingreso por un error de la aplicación. Recargue la página e intente de nuevo.',
      );
      setContrasena('');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <main className="flex min-h-dvh items-center justify-center bg-gradient-to-br from-cielo/30 via-fondo to-cian/10 p-4">
      <form onSubmit={enviar} className="superficie w-full max-w-sm p-6 sm:p-8" noValidate>
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-primario to-cian text-white">
            <Icono nombre="sailing" />
          </div>
          <div>
            <h1 className="text-lg font-semibold">Malibú Sky</h1>
            <p className="text-sm text-slate-500">Gestión de alquileres</p>
          </div>
        </div>
        <label className="block text-sm font-medium text-slate-700">
          Usuario
          <input
            className="mt-1 w-full rounded-lg border-slate-300 text-base"
            autoComplete="username"
            autoCapitalize="none"
            required
            value={usuario}
            onChange={(e) => setUsuario(e.target.value)}
          />
        </label>
        <label className="mt-4 block text-sm font-medium text-slate-700">
          Contraseña
          <input
            className="mt-1 w-full rounded-lg border-slate-300 text-base"
            type={mostrar ? 'text' : 'password'}
            autoComplete="current-password"
            required
            value={contrasena}
            onChange={(e) => setContrasena(e.target.value)}
          />
        </label>
        <label className="mt-2 inline-flex items-center gap-2 text-sm text-slate-600">
          <input
            type="checkbox"
            className="rounded border-slate-300 text-primario"
            checked={mostrar}
            onChange={(e) => setMostrar(e.target.checked)}
          />
          Mostrar contraseña
        </label>
        {error ? (
          <p
            role="alert"
            className="mt-4 flex items-center gap-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700"
          >
            <Icono nombre="error" />
            {error}
          </p>
        ) : null}
        <Boton
          type="submit"
          tactil
          cargando={enviando}
          disabled={!usuario.trim() || !contrasena}
          className="mt-6 w-full"
        >
          Ingresar
        </Boton>
      </form>
    </main>
  );
}
