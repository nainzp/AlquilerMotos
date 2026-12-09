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
