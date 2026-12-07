// Rutas de la oficina. Las pantallas O-02 a O-19 llegan con sus historias de usuario.
import { Route, Routes, useLocation } from 'react-router-dom';
import { EstadoVacio } from '../comun/componentes/EstadoVacio.js';
import { LayoutOficina } from './LayoutOficina.js';
import { entradaActiva } from './menu.js';

function PantallaPendiente() {
  const { pathname } = useLocation();
  const entrada = entradaActiva(pathname)?.entrada;
  return (
    <EstadoVacio
      icono={entrada?.icono ?? 'construction'}
      titulo={entrada?.etiqueta ?? 'Página no encontrada'}
      mensaje="Esta pantalla se habilita con su historia de usuario."
    />
  );
}

export default function RutasOficina() {
  return (
    <LayoutOficina>
      <Routes>
        <Route path="*" element={<PantallaPendiente />} />
      </Routes>
    </LayoutOficina>
  );
}
