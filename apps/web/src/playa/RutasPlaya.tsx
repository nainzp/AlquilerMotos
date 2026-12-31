// Rutas de la playa, con el bloqueo por inactividad y PIN (RF-059). M-02 a M-06 son de la historia 2 y M-07 a M-09, de la 3; M-11, de la 4;
// M-10, de la 6; las demás llegan con sus historias de usuario.
import { Route, Routes, useLocation } from 'react-router';
import { EstadoVacio } from '../comun/componentes/EstadoVacio.js';
import { LayoutPlaya, PESTANAS_PLAYA } from './LayoutPlaya.js';
import AbrirJornada from './AbrirJornada.js';
import Cobro from './Cobro.js';
import DetalleServicio from './DetalleServicio.js';
import Gasto from './Gasto.js';
import Mas from './Mas.js';
import MiDia from './MiDia.js';
import Novedad from './Novedad.js';
import NuevoAlquiler from './NuevoAlquiler.js';
import PlayaHoy from './PlayaHoy.js';
import PorAprobar from './PorAprobar.js';
import Registrar from './Registrar.js';
import ServiciosHoy from './ServiciosHoy.js';
import Sincronizacion from './Sincronizacion.js';
import Tanqueo from './Tanqueo.js';
import { BloqueoPin } from './sesion/BloqueoPin.js';

function PantallaPendiente() {
  const { pathname } = useLocation();
  const pestana = [...PESTANAS_PLAYA]
    .reverse()
    .find((p) => pathname === p.ruta || pathname.startsWith(`${p.ruta}/`));
  return (
    <EstadoVacio
      icono={pestana?.icono ?? 'construction'}
      titulo={pestana?.etiqueta ?? 'Página no encontrada'}
      mensaje="Esta pantalla se habilita con su historia de usuario."
    />
  );
}

export default function RutasPlaya() {
  const { key: llave } = useLocation();
  return (
    <BloqueoPin>
      <LayoutPlaya>
        <Routes>
          <Route index element={<PlayaHoy />} />
          <Route path="abrir" element={<AbrirJornada />} />
          <Route path="nuevo" element={<NuevoAlquiler />} />
          <Route path="servicios" element={<ServiciosHoy />} />
          <Route path="servicios/:id" element={<DetalleServicio />} />
          <Route path="servicios/:id/cobro" element={<Cobro />} />
          <Route path="registrar" element={<Registrar />} />
          <Route path="registrar/tanqueo" element={<Tanqueo />} />
          <Route path="registrar/gasto" element={<Gasto />} />
          <Route path="registrar/novedad" element={<Novedad />} />
          <Route path="por-aprobar" element={<PorAprobar key={llave} />} />
          <Route path="mi-dia" element={<MiDia />} />
          <Route path="sincronizacion" element={<Sincronizacion />} />
          <Route path="mas" element={<Mas />} />
          <Route path="*" element={<PantallaPendiente />} />
        </Routes>
      </LayoutPlaya>
    </BloqueoPin>
  );
}
