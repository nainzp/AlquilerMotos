// Rutas del dueño. D-01 y D-02 llegan con su historia de usuario.
import { Route, Routes } from 'react-router-dom';
import { EstadoVacio } from '../comun/componentes/EstadoVacio.js';
import { LayoutDueno } from './LayoutDueno.js';

export default function RutasDueno() {
  return (
    <LayoutDueno>
      <Routes>
        <Route
          path="*"
          element={
            <EstadoVacio
              icono="directions_boat"
              titulo="Mis motos"
              mensaje="Esta pantalla se habilita con su historia de usuario."
            />
          }
        />
      </Routes>
    </LayoutDueno>
  );
}
