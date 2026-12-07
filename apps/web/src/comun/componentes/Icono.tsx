// Icono de Material Symbols Outlined (autoalojado). Decorativo salvo que se dé `etiqueta`.
export function Icono({
  nombre,
  className = '',
  etiqueta,
}: {
  nombre: string;
  className?: string;
  etiqueta?: string;
}) {
  return (
    <span
      className={`icono ${className}`}
      aria-hidden={etiqueta ? undefined : true}
      aria-label={etiqueta}
      role={etiqueta ? 'img' : undefined}
    >
      {nombre}
    </span>
  );
}
