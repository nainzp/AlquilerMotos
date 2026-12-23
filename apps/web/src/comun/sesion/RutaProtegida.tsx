// T058 · Rutas por experiencia: sin sesión, al ingreso; con un rol que no entra a la experiencia, a la
// suya.
import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { Icono } from '../componentes/Icono.js';
import { useSesion } from './ContextoSesion.js';
import {
  type Experiencia,
  estadoDeIngreso,
  experienciaDeRol,
  puedeEntrar,
  RUTA_DE,
} from './experiencias.js';

export function Cargando() {
  return (
    <div role="status" className="flex min-h-dvh items-center justify-center text-primario">
      <Icono nombre="progress_activity" className="!text-4xl animate-spin" />
      <span className="sr-only">Cargando</span>
    </div>
  );
}

export function RutaProtegida({
  experiencia,
  children,
}: {
  experiencia: Experiencia;
  children: ReactNode;
}) {
  const { sesion } = useSesion();
  const ubicacion = useLocation();
  if (sesion.estado === 'cargando') return <Cargando />;
  if (sesion.estado === 'anonimo')
    return (
      <Navigate
        to="/ingresar"
        replace
        state={estadoDeIngreso(sesion, `${ubicacion.pathname}${ubicacion.search}`)}
      />
    );
  if (sesion.yo.debe_cambiar_clave) return <Navigate to="/cambiar-clave" replace />;
  if (!puedeEntrar(sesion.yo.rol, experiencia))
    return <Navigate to={RUTA_DE[experienciaDeRol(sesion.yo.rol)]} replace />;
  return <>{children}</>;
}

export function RedireccionInicial() {
  const { sesion } = useSesion();
  if (sesion.estado === 'cargando') return <Cargando />;
  if (sesion.estado === 'anonimo') return <Navigate to="/ingresar" replace />;
  if (sesion.yo.debe_cambiar_clave) return <Navigate to="/cambiar-clave" replace />;
  return <Navigate to={RUTA_DE[experienciaDeRol(sesion.yo.rol)]} replace />;
}
