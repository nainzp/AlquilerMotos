// Formas de pago de un cobro (RF-012), en la playa y en la oficina. Con una sola, cubre todo el saldo. Con
// «Combinar formas de pago» se eligen varias y se escribe el valor de cada una; deben sumar el saldo.
import { useEffect, useState } from 'react';
import type { MedioPagoBreve } from '@malibu/contratos';
import { Icono } from '../../comun/componentes/Icono.js';
import { formatearMonto } from '../../comun/formato.js';
import {
  alternarMedio,
  cambioDe,
  conValor,
  cuadrar,
  type LineaCobro,
  lineaCobro,
  recargoDePago,
  saldoRestante,
} from '../logica.js';
import { AvisoRecargo } from './AvisoRecargo.js';

const soloDigitos = (texto: string) => texto.replace(/[^\d]/g, '');

export function CamposCobro({
  saldo,
  lineas,
  medios,
  ocupado,
  alCambiar,
  adjuntar,
}: {
  saldo: string;
  lineas: readonly LineaCobro[];
  medios: readonly MedioPagoBreve[];
  /** Mientras se envía, el saldo ya baja: no se recalculan los valores. */
  ocupado: boolean;
  alCambiar: (lineas: LineaCobro[]) => void;
  /** Foto del comprobante; la oficina no la pide. */
  adjuntar?: { subiendo: string | null; subir: (clave: string, archivo: File | undefined) => void };
}) {
  const [combinado, setCombinado] = useState(false);
  const combina = combinado || lineas.length > 1;
  const restante = saldoRestante(saldo, lineas);

  // Si el saldo cambia (otro cobro, o una parte que sí quedó registrada), los valores se vuelven a cuadrar.
  useEffect(() => {
    if (!ocupado && lineas.length > 0) alCambiar(cuadrar(saldo, lineas));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saldo, ocupado]);

  const cambiar = (clave: string, cambio: Partial<LineaCobro>) =>
    alCambiar(lineas.map((l) => (l.clave === clave ? { ...l, ...cambio } : l)));
  const elegir = (medioId: number) => {
    if (combina) alCambiar(alternarMedio(saldo, lineas, medioId));
    else if (lineas[0]) cambiar(lineas[0].clave, { medioId });
  };

  return (
    <div className="space-y-3">
      <section className="superficie space-y-3 p-4" aria-label="Forma de pago">
        <div
          className="grid grid-cols-2 gap-2 sm:grid-cols-3"
          role="group"
          aria-label="Medio de pago"
        >
          {medios.map((m) => {
            const elegido = lineas.some((l) => l.medioId === m.id);
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={elegido}
                onClick={() => elegir(m.id)}
                className={`flex min-h-tactil items-center justify-center gap-1 rounded-lg border px-2 text-sm ${elegido ? 'border-primario bg-sky-50 font-semibold text-primario' : 'border-slate-200 bg-white'}`}
              >
                {combina ? (
                  <Icono
                    nombre={elegido ? 'check_box' : 'check_box_outline_blank'}
                    className="!text-lg"
                  />
                ) : null}
                {m.nombre}
              </button>
            );
          })}
        </div>
        <label className="flex min-h-tactil cursor-pointer items-center gap-3 text-sm">
          <input
            type="checkbox"
            className="size-5 rounded border-campo"
            checked={combina}
            onChange={(e) => {
              setCombinado(e.target.checked);
              // Al dejar de combinar queda la primera forma de pago, por todo el saldo.
              if (!e.target.checked) alCambiar(cuadrar(saldo, lineas.slice(0, 1)));
            }}
          />
          <span>
            Combinar formas de pago
            <span className="block text-xs text-slate-500">
              Por ejemplo, una parte en efectivo y otra por Nequi.
            </span>
          </span>
        </label>
      </section>

      {lineas.map((l) => {
        const medio = medios.find((m) => m.id === l.medioId);
        if (!medio) return null;
        const conRecargo = recargoDePago(l.valor, medio);
        const cambio = medio.es_efectivo
          ? cambioDe(conRecargo?.total ?? l.valor, l.recibido)
          : null;
        const iguales = lineas.filter((x) => x.medioId === l.medioId);
        const nombre =
          iguales.length > 1 ? `${medio.nombre} ${iguales.indexOf(l) + 1}` : medio.nombre;
        return (
          <section
            key={l.clave}
            className="superficie space-y-3 p-4"
            aria-label={`Pago en ${nombre}`}
          >
            {combina ? (
              <div className="flex items-end gap-2">
                <label className="block flex-1 text-sm">
                  Valor en {nombre}
                  <input
                    inputMode="numeric"
                    autoComplete="off"
                    className="cifra mt-1 block min-h-tactil w-full rounded-lg border-campo text-lg"
                    value={l.valor}
                    onChange={(e) =>
                      alCambiar(conValor(saldo, lineas, l.clave, soloDigitos(e.target.value)))
                    }
                  />
                </label>
                {lineas.length > 1 ? (
                  <button
                    type="button"
                    aria-label={`Quitar ${nombre}`}
                    className="flex min-h-tactil min-w-12 items-center justify-center rounded-lg text-slate-500"
                    onClick={() =>
                      alCambiar(
                        cuadrar(
                          saldo,
                          lineas.filter((x) => x.clave !== l.clave),
                        ),
                      )
                    }
                  >
                    <Icono nombre="close" />
                  </button>
                ) : null}
              </div>
            ) : null}
            {conRecargo ? <AvisoRecargo medio={medio} {...conRecargo} /> : null}
            {medio.es_efectivo ? (
              <div className="grid grid-cols-2 gap-2">
                <label className="block text-sm">
                  Recibido (opcional)
                  <input
                    inputMode="numeric"
                    autoComplete="off"
                    className="cifra mt-1 block min-h-tactil w-full rounded-lg border-campo"
                    value={l.recibido}
                    onChange={(e) => cambiar(l.clave, { recibido: soloDigitos(e.target.value) })}
                  />
                </label>
                <div className="text-sm">
                  Cambio
                  <p className="cifra mt-1 flex min-h-tactil items-center text-lg font-semibold text-emerald-700">
                    {cambio ? formatearMonto(cambio) : '—'}
                  </p>
                </div>
              </div>
            ) : (
              <>
                {medio.requiere_referencia ? (
                  <label className="block text-sm">
                    Referencia
                    <input
                      autoComplete="off"
                      className="mt-1 block min-h-tactil w-full rounded-lg border-campo"
                      maxLength={60}
                      value={l.referencia}
                      onChange={(e) => cambiar(l.clave, { referencia: e.target.value })}
                    />
                  </label>
                ) : null}
                {adjuntar ? (
                  <label className="flex min-h-tactil cursor-pointer items-center gap-2 rounded-lg border border-dashed border-campo px-3 text-sm text-slate-600">
                    <Icono nombre={l.comprobanteId ? 'check_circle' : 'photo_camera'} />
                    {adjuntar.subiendo === l.clave
                      ? 'Subiendo…'
                      : l.comprobanteId
                        ? 'Comprobante adjunto'
                        : 'Foto del comprobante (opcional)'}
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      capture="environment"
                      className="sr-only"
                      onChange={(e) => adjuntar.subir(l.clave, e.target.files?.[0])}
                    />
                  </label>
                ) : null}
                {combina ? (
                  <button
                    type="button"
                    className="min-h-tactil text-sm font-semibold text-primario"
                    onClick={() => alCambiar(cuadrar(saldo, [...lineas, lineaCobro(medio.id)]))}
                  >
                    Otro pago por {medio.nombre}
                  </button>
                ) : null}
              </>
            )}
          </section>
        );
      })}

      {combina ? (
        <dl
          className="superficie grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 p-4 text-sm"
          aria-label="Suma de las formas de pago"
        >
          <dt className="text-slate-600">Por cobrar</dt>
          <dd className="cifra text-right">{formatearMonto(saldo)}</dd>
          <dt className="text-slate-600">Suma de los pagos</dt>
          <dd className="cifra text-right">
            {formatearMonto(saldoRestante(saldo, []).minus(restante))}
          </dd>
          <dt className="font-semibold">
            {restante.isZero() ? 'Completo' : restante.isNegative() ? 'Sobran' : 'Faltan'}
          </dt>
          <dd
            className={`cifra text-right font-semibold ${restante.isZero() ? 'text-emerald-700' : 'text-amber-700'}`}
          >
            {restante.isZero() ? '✓' : formatearMonto(restante.abs())}
          </dd>
        </dl>
      ) : null}
    </div>
  );
}
