// T058 · Enrutamiento con división de código por experiencia: /playa/*, /admin/* y /dueno/*.
import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router';
import { TituloEmpresa } from './comun/empresa.js';
import { PantallaCambiarClave } from './comun/sesion/PantallaCambiarClave.js';
import { PantallaIngreso } from './comun/sesion/PantallaIngreso.js';
import { BloqueoPin } from './playa/sesion/BloqueoPin.js';
import { Cargando, RedireccionInicial, RutaProtegida } from './comun/sesion/RutaProtegida.js';

const RutasPlaya = lazy(() => import('./playa/RutasPlaya.js'));
const RutasOficina = lazy(() => import('./oficina/RutasOficina.js'));
const RutasDueno = lazy(() => import('./dueno/RutasDueno.js'));

export function Rutas() {
  return (
    <Suspense fallback={<Cargando />}>
      <TituloEmpresa />
      <Routes>
        <Route path="/ingresar" element={<PantallaIngreso />} />
        <Route path="/cambiar-clave" element={<PantallaCambiarClave />} />
        <Route
          path="/playa/*"
          element={
            <RutaProtegida experiencia="playa">
              <RutasPlaya />
            </RutaProtegida>
          }
        />
        <Route
          path="/admin/*"
          element={
            <RutaProtegida experiencia="admin">
              <BloqueoPin vigilar={false}>
                <RutasOficina />
              </BloqueoPin>
            </RutaProtegida>
          }
        />
        <Route
          path="/dueno/*"
          element={
            <RutaProtegida experiencia="dueno">
              <RutasDueno />
            </RutaProtegida>
          }
        />
        <Route path="*" element={<RedireccionInicial />} />
      </Routes>
    </Suspense>
  );
}
