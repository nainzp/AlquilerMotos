// Tiempo total de uso de cada moto en el día (entre salidas y llegadas), en «Servicios» de la playa y la oficina.
import type { ServicioRespuesta } from '@malibu/contratos';
import { duracion, usoPorMoto } from '../fila.js';

export function UsoDeMotos({
  servicios,
  ahora,
}: {
  servicios: readonly ServicioRespuesta[];
  ahora: number;
}) {
  const usos = usoPorMoto(servicios, ahora);
  if (usos.length === 0) return null;
  return (
    <section className="superficie p-3" aria-label="Tiempo de uso de las motos">
      <h2 className="text-sm font-semibold">Tiempo de uso de las motos</h2>
      <dl className="mt-1 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        {usos.map((u) => (
          <div key={u.id} className="flex justify-between gap-2">
            <dt>
              {u.nombre}{' '}
              <span className="text-xs text-slate-500">
                {u.salidas} {u.salidas === 1 ? 'salida' : 'salidas'}
                {u.enAgua ? ' · en el agua' : ''}
              </span>
            </dt>
            <dd className="cifra font-semibold">{duracion(u.minutos)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
