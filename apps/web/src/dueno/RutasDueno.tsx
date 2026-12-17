// Rutas del dueño: D-01 Mis motos y D-02 Liquidación del día.
import { Navigate, Route, Routes } from 'react-router-dom';
import { LayoutDueno } from './LayoutDueno.js';
import LiquidacionDia from './LiquidacionDia.js';
import MisMotos from './MisMotos.js';

export default function RutasDueno() {
  return (
    <LayoutDueno>
      <Routes>
        <Route index element={<MisMotos />} />
        <Route path="liquidaciones/:jornada_id" element={<LiquidacionDia />} />
        <Route path="*" element={<Navigate to="/dueno" replace />} />
      </Routes>
    </LayoutDueno>
  );
}
