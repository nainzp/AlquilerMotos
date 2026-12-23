// Botón «Abrir jornada» de los estados vacíos de M-02, O-02 y O-03. Solo lo ve quien puede abrirla
// (C en M06: jefe de playa y administrador), también desde la oficina.
import { useNavigate } from 'react-router';
import { Boton } from '../../comun/componentes/Boton.js';
import { useEnLinea } from '../../comun/conexion.js';
import { useSesion } from '../../comun/sesion/ContextoSesion.js';
import { SoloConSenal } from './SinConexion.js';

export function BotonAbrirJornada() {
  const { tienePermiso } = useSesion();
  const navegar = useNavigate();
  const enLinea = useEnLinea();
  if (!tienePermiso('M06', 'C')) return null;
  return (
    <>
      <Boton tactil icono="play_arrow" disabled={!enLinea} onClick={() => navegar('/playa/abrir')}>
        Abrir jornada
      </Boton>
      <SoloConSenal accion="Abrir la jornada" />
    </>
  );
}
