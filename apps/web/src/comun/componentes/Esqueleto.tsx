// T055 · Esqueletos de carga con la forma de tarjetas y filas (SRS 7.1).
export function Esqueleto({ className = '' }: { className?: string }) {
  return <div aria-hidden className={`animate-pulse rounded-md bg-slate-200/70 ${className}`} />;
}

export function EsqueletoTarjetas({ cantidad = 4 }: { cantidad?: number }) {
  return (
    <div role="status" aria-label="Cargando" className="grid grid-cols-2 gap-4 sm:grid-cols-4">
      {Array.from({ length: cantidad }, (_, i) => (
        <div key={i} className="superficie space-y-3 p-4">
          <Esqueleto className="h-3 w-1/2" />
          <Esqueleto className="h-7 w-3/4" />
        </div>
      ))}
    </div>
  );
}

export function EsqueletoFilas({ filas = 5 }: { filas?: number }) {
  return (
    <div role="status" aria-label="Cargando" className="superficie divide-y divide-slate-100">
      {Array.from({ length: filas }, (_, i) => (
        <div key={i} className="flex gap-4 px-4 py-3">
          <Esqueleto className="h-4 w-1/4" />
          <Esqueleto className="h-4 flex-1" />
          <Esqueleto className="h-4 w-20" />
        </div>
      ))}
    </div>
  );
}
