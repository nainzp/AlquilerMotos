// Rutas de la oficina. Cada pantalla exige leer su módulo (la API vuelve a validar cada llamada); las
// pantallas que aún no tienen su historia muestran un estado vacío.
import { lazy, type ReactNode, Suspense } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { EsqueletoTarjetas } from '../comun/componentes/Esqueleto.js';
import { EstadoVacio } from '../comun/componentes/EstadoVacio.js';
import { useSesion } from '../comun/sesion/ContextoSesion.js';
import Auditoria from './administracion/Auditoria.js';
import Usuarios from './administracion/Usuarios.js';
import Duenos from './catalogos/Duenos.js';
import Flota from './catalogos/Flota.js';
import Personal from './catalogos/Personal.js';
import Caja from './cierre/Caja.js';
import CierreDia from './cierre/CierreDia.js';
import Jornadas from './cierre/Jornadas.js';
import TarifasParametros from './configuracion/TarifasParametros.js';
import Dron from './dron/Dron.js';
import Gasolina from './gasolina/Gasolina.js';
import GastosNovedades from './gastos/GastosNovedades.js';
import Liquidaciones from './liquidaciones/Liquidaciones.js';
import OperacionVivo from './operacion/OperacionVivo.js';
import Reportes from './reportes/Reportes.js';
import Servicios from './servicios/Servicios.js';
import { LayoutOficina } from './LayoutOficina.js';
import { entradaActiva } from './menu.js';

/** Recharts viaja solo con el tablero (T164). */
const Tablero = lazy(() => import('./tablero/Tablero.js'));

function PantallaPendiente() {
  const { pathname } = useLocation();
  const entrada = entradaActiva(pathname)?.entrada;
  return (
    <EstadoVacio
      icono={entrada?.icono ?? 'construction'}
      titulo={entrada?.etiqueta ?? 'Página no encontrada'}
      mensaje="Revise la dirección o elija una opción del menú."
    />
  );
}

/** Muestra la pantalla solo si el rol lee el módulo (matriz 3.3). */
function ConPermiso({ modulo, children }: { modulo: string; children: ReactNode }) {
  const { tienePermiso } = useSesion();
  if (!tienePermiso(modulo as never, 'L')) {
    return (
      <EstadoVacio
        icono="lock"
        titulo="Sin acceso"
        mensaje="Su rol no tiene permiso para consultar esta sección."
      />
    );
  }
  return <>{children}</>;
}

export default function RutasOficina() {
  return (
    <LayoutOficina>
      <Routes>
        <Route
          index
          element={
            <ConPermiso modulo="M17">
              <Suspense fallback={<EsqueletoTarjetas />}>
                <Tablero />
              </Suspense>
            </ConPermiso>
          }
        />
        <Route
          path="operacion"
          element={
            <ConPermiso modulo="M07">
              <OperacionVivo />
            </ConPermiso>
          }
        />
        <Route
          path="reportes"
          element={
            <ConPermiso modulo="M17">
              <Reportes />
            </ConPermiso>
          }
        />
        <Route
          path="flota"
          element={
            <ConPermiso modulo="M03">
              <Flota />
            </ConPermiso>
          }
        />
        <Route
          path="duenos"
          element={
            <ConPermiso modulo="M04">
              <Duenos />
            </ConPermiso>
          }
        />
        <Route
          path="personal"
          element={
            <ConPermiso modulo="M05">
              <Personal />
            </ConPermiso>
          }
        />
        <Route
          path="configuracion"
          element={
            <ConPermiso modulo="M01">
              <TarifasParametros />
            </ConPermiso>
          }
        />
        <Route
          path="servicios"
          element={
            <ConPermiso modulo="M07">
              <Servicios />
            </ConPermiso>
          }
        />
        <Route
          path="gasolina"
          element={
            <ConPermiso modulo="M10">
              <Gasolina />
            </ConPermiso>
          }
        />
        <Route
          path="gastos-novedades"
          element={
            <ConPermiso modulo="M12">
              <GastosNovedades />
            </ConPermiso>
          }
        />
        <Route
          path="dron"
          element={
            <ConPermiso modulo="M13">
              <Dron />
            </ConPermiso>
          }
        />
        <Route
          path="caja"
          element={
            <ConPermiso modulo="M14">
              <Caja />
            </ConPermiso>
          }
        />
        <Route
          path="cierre"
          element={
            <ConPermiso modulo="M15">
              <CierreDia />
            </ConPermiso>
          }
        />
        <Route
          path="jornadas"
          element={
            <ConPermiso modulo="M06">
              <Jornadas />
            </ConPermiso>
          }
        />
        <Route
          path="liquidaciones"
          element={
            <ConPermiso modulo="M16">
              <Liquidaciones />
            </ConPermiso>
          }
        />
        <Route
          path="usuarios"
          element={
            <ConPermiso modulo="M02">
              <Usuarios />
            </ConPermiso>
          }
        />
        <Route
          path="auditoria"
          element={
            <ConPermiso modulo="M18">
              <Auditoria />
            </ConPermiso>
          }
        />
        <Route path="*" element={<PantallaPendiente />} />
      </Routes>
    </LayoutOficina>
  );
}
