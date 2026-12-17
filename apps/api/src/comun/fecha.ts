// Fechas locales del negocio (America/Bogota, R-06): la jornada y las vigencias se cuentan en días
// locales «aaaa-mm-dd», nunca en la fecha UTC del servidor.

/** Fecha local de un instante en la zona dada, como «aaaa-mm-dd». */
export function fechaLocal(zona: string, instante: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: zona,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instante);
}

/** Suma días a una fecha «aaaa-mm-dd». */
export function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/**
 * Hora local del negocio escrita como si fuera UTC. Excel no guarda la zona: una celda de fecha muestra lo
 * que reciba, así que el instante se convierte antes.
 */
export function instanteLocal(zona: string, instante: Date): Date {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: zona,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(instante)
      .map((x) => [x.type, Number(x.value)]),
  );
  return new Date(Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!));
}
