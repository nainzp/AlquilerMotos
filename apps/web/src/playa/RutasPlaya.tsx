// Rutas de la playa, con el bloqueo por inactividad y PIN (RF-059). M-02 a M-11 llegan con sus
// historias de usuario.
import { Route, Routes, useLocation } from 'react-router-dom';
import { EstadoVacio } from '../comun/componentes/EstadoVacio.js';
import { LayoutPlaya, PESTANAS_PLAYA } from './LayoutPlaya.js';
import Mas from './Mas.js';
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
  return (
    <BloqueoPin>
      <LayoutPlaya>
        <Routes>
          <Route path="mas" element={<Mas />} />
          <Route path="*" element={<PantallaPendiente />} />
        </Routes>
      </LayoutPlaya>
    </BloqueoPin>
  );
}
