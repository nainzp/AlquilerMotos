// Recargo del medio de pago (8 % en el datáfono): lo que se marca en el datáfono es más que lo que abona al saldo.
import type { MedioPagoBreve } from '@malibu/contratos';
import { formatearMonto } from '../../comun/formato.js';

export function AvisoRecargo({
  medio,
  recargo,
  total,
}: {
  medio: Pick<MedioPagoBreve, 'nombre' | 'recargo_pct'>;
  recargo: string;
  total: string;
}) {
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 rounded-lg bg-amber-50 p-3 text-sm text-slate-700">
      <dt>Recargo {Number(medio.recargo_pct)} %</dt>
      <dd className="cifra text-right">{formatearMonto(recargo)}</dd>
      <dt className="font-semibold">Total a cobrar por {medio.nombre}</dt>
      <dd className="cifra text-right text-lg font-semibold text-slate-900">
        {formatearMonto(total)}
      </dd>
    </dl>
  );
}
