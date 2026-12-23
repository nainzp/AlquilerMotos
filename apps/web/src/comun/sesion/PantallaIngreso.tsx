// T058 · O-01 / M-01: ingreso con usuario y contraseña, «Mostrar contraseña» y los mensajes genéricos
// de la API («Usuario o contraseña incorrectos», «Cuenta bloqueada temporalmente»).
import { type FormEvent, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { ErrorApi } from '../api/cliente.js';
import { Boton } from '../componentes/Boton.js';
import { LogoEmpresa, nombreEmpresa, useEmpresa } from '../empresa.js';
import { Icono } from '../componentes/Icono.js';
import { destinoTrasIngreso, type EstadoIngreso } from './experiencias.js';
import { useSesion } from './ContextoSesion.js';

export function PantallaIngreso() {
  const { sesion, ingresar } = useSesion();
  const empresa = useEmpresa();
  const navegar = useNavigate();
  const ubicacion = useLocation();
  const [usuario, setUsuario] = useState('');
  const [contrasena, setContrasena] = useState('');
  const [mostrar, setMostrar] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const pedido = ubicacion.state as EstadoIngreso | null;

  // Con React Router 7 la navegación va en una transición: al ingresar, este render con la sesión ya
  // activa llega antes que `navegar` en `enviar`, así que aquí también se respeta la ruta pedida.
  if (sesion.estado === 'activo')
    return <Navigate to={destinoTrasIngreso(sesion.yo, pedido)} replace />;

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setEnviando(true);
    try {
      const yo = await ingresar(usuario.trim(), contrasena);
      navegar(destinoTrasIngreso(yo, pedido), { replace: true });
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
          <LogoEmpresa empresa={empresa} tamano="lg" />
          <div>
            <h1 className="text-lg font-semibold">{nombreEmpresa(empresa)}</h1>
            <p className="text-sm text-slate-500">Gestión de alquileres</p>
          </div>
        </div>
        <label className="block text-sm font-medium text-slate-700">
          Usuario
          <input
            className="mt-1 w-full rounded-lg border-campo text-base"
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
            className="mt-1 w-full rounded-lg border-campo text-base"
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
            className="rounded border-campo text-primario"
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
