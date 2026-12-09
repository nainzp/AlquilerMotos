// Montos en pesos colombianos para los mensajes: «$80.000» (sin decimales si son cero).
export function pesos(monto: string | number): string {
  const [entero = '0', decimales = ''] = String(monto).replace('-', '').split('.');
  const miles = entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const signo = String(monto).startsWith('-') ? '-' : '';
  const centavos = /^0*$/.test(decimales) ? '' : `,${decimales.padEnd(2, '0')}`;
  return `${signo}$${miles}${centavos}`;
}
