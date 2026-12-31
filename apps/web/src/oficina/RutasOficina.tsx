// Rutas de la oficina. Cada pantalla exige leer su módulo (la API vuelve a validar cada llamada) y se
// carga bajo demanda con React.lazy para mantener liviano el paquete inicial (PERF-10).
import { lazy, type ReactNode, Suspense } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { EsqueletoTarjetas } from '../comun/componentes/Esqueleto.js';
import { EstadoVacio } from '../comun/componentes/EstadoVacio.js';
import { useSesion } from '../comun/sesion/ContextoSesion.js';
import { LayoutOficina } from './LayoutOficina.js';
import { entradaActiva } from './menu.js';

const Tablero = lazy(() => import('./tablero/Tablero.js'));
const OperacionVivo = lazy(() => import('./operacion/OperacionVivo.js'));
const Reportes = lazy(() => import('./reportes/Reportes.js'));
const Flota = lazy(() => import('./catalogos/Flota.js'));
const Duenos = lazy(() => import('./catalogos/Duenos.js'));
const Personal = lazy(() => import('./catalogos/Personal.js'));
const TarifasParametros = lazy(() => import('./configuracion/TarifasParametros.js'));
const TextoContrato = lazy(() => import('./configuracion/TextoContrato.js'));
const Empresa = lazy(() => import('./configuracion/Empresa.js'));
const Servicios = lazy(() => import('./servicios/Servicios.js'));
const Gasolina = lazy(() => import('./gasolina/Gasolina.js'));
const GastosNovedades = lazy(() => import('./gastos/GastosNovedades.js'));
const Dron = lazy(() => import('./dron/Dron.js'));
const Caja = lazy(() => import('./cierre/Caja.js'));
const CierreDia = lazy(() => import('./cierre/CierreDia.js'));
const Jornadas = lazy(() => import('./cierre/Jornadas.js'));
const Liquidaciones = lazy(() => import('./liquidaciones/Liquidaciones.js'));
const Usuarios = lazy(() => import('./administracion/Usuarios.js'));
const Auditoria = lazy(() => import('./administracion/Auditoria.js'));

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
  return <Suspense fallback={<EsqueletoTarjetas />}>{children}</Suspense>;
}

export default function RutasOficina() {
  // Un aviso o un pendiente del cierre puede llevar a la misma pantalla con otro caso: se abre de nuevo.
  const { key: llave } = useLocation();
  return (
    <LayoutOficina>
      <Routes>
        <Route
          index
          element={
            <ConPermiso modulo="M17">
              <Tablero />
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
          path="empresa"
          element={
            <ConPermiso modulo="M01">
              <Empresa />
            </ConPermiso>
          }
        />
        <Route
          path="contrato"
          element={
            <ConPermiso modulo="M01">
              <TextoContrato />
            </ConPermiso>
          }
        />
        <Route
          path="servicios"
          element={
            <ConPermiso modulo="M07">
              <Servicios key={llave} />
            </ConPermiso>
          }
        />
        <Route
          path="gasolina"
          element={
            <ConPermiso modulo="M10">
              <Gasolina key={llave} />
            </ConPermiso>
          }
        />
        <Route
          path="gastos-novedades"
          element={
            <ConPermiso modulo="M12">
              <GastosNovedades key={llave} />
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
