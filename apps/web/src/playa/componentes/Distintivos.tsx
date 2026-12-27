// Distintivos de un alquiler en las tarjetas y listas de la playa y la oficina: con dron y con menor de edad.
import type { ServicioRespuesta } from '@malibu/contratos';
import { Icono } from '../../comun/componentes/Icono.js';

const CLASE =
  'inline-flex shrink-0 items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-semibold';

export function InsigniaDron({ servicio }: { servicio: Pick<ServicioRespuesta, 'dron'> }) {
  return servicio.dron ? (
    <span className={`${CLASE} bg-sky-50 text-sky-800`}>
      <Icono nombre="toys_fan" className="!text-sm" />
      Dron
    </span>
  ) : null;
}

export function InsigniaMenor({
  servicio: s,
}: {
  servicio: Pick<ServicioRespuesta, 'con_menor' | 'motorista_menor'>;
}) {
  return s.con_menor ? (
    <span className={`${CLASE} bg-amber-50 text-amber-800`}>
      <Icono nombre="child_care" className="!text-sm" />
      {s.motorista_menor ? `Menor con ${s.motorista_menor.nombre}` : 'Menor'}
    </span>
  ) : null;
}
