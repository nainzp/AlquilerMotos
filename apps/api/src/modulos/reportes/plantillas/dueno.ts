// T140 · Plantilla del reporte diario del dueño (RF-045, propuesta comercial): sus motos con la
// liquidación del día, lo que se le transfiere y las firmas del cierre con la huella.
import type { FirmaCierre, LineaBeneficiario, LiquidacionMoto } from '@malibu/contratos';
import { Decimal, aTexto } from '@malibu/dominio';
import { bloqueFirmas, cabecera } from './cierre.js';
import { cop, documento, esc, fechaHora, hora, type MarcaDocumento } from './comun.js';

export interface DatosDuenoPdf {
  fecha: string;
  version: number;
  zona: string;
  dueno: { id: string; nombre: string };
  motos: LiquidacionMoto[];
  /** Servicios no anulados de la jornada; se muestran los de sus motos (RF-048). */
  servicios: {
    moto_id: string;
    plan: string;
    salida_en: string | Date | null;
    llegada_en: string | Date | null;
    minutos: number;
    valor: string;
  }[];
  lineas: LineaBeneficiario[];
  /** Fondo de mantenimiento, bolsa común (P-K): aporte del día de sus motos y saldo de la bolsa. */
  fondo: { por_moto: { moto: string; aporte_dia: string }[]; saldo: string } | null;
  firmas: FirmaCierre[];
  hash: string;
  generado_en: Date;
  pct_motorista?: string;
  /** Empresa (O-20); sin ella, la marca predeterminada. */
  marca?: MarcaDocumento;
}

const filasDe = (pctMotorista: string): [keyof LiquidacionMoto, string, boolean][] => [
  ['valor_venta', 'Valor de venta', false],
  ['ingreso_empresa', 'Empresa', true],
  ['neto', 'Neto valor de venta', false],
  ['gasolina', 'Gasolina', true],
  ['otros_playa', 'Otros gastos de playa', true],
  ['planillera', 'Planillera', true],
  ['almuerzo', 'Almuerzo', true],
  ['base_calculo', 'Base de cálculo', false],
  ['motorista', `Motorista (${pctMotorista} % de la base)`, true],
  ['ingreso_dueno', 'Ingreso del dueño', false],
];

export function plantillaDueno(d: DatosDuenoPdf): string {
  const pctMotorista = String(d.pct_motorista ?? '20').replace(/\.00$/, '');
  const FILAS = filasDe(pctMotorista);
  const total = aTexto(d.motos.reduce((t, m) => t.plus(m.ingreso_dueno), new Decimal(0)));
  const tablas = d.motos.length
    ? d.motos
        .map(
          (m) => `<section><h2>${esc(m.moto.nombre)} · ${m.servicios} servicio${
            m.servicios === 1 ? '' : 's'
          }, ${m.minutos_facturados} min, ${esc(m.galones)} gal</h2>
${servicios(
  d.servicios.filter((s) => s.moto_id === m.moto.id),
  d.zona,
)}<table class="kv"><tbody>${FILAS.map(
            ([c, n, resta]) =>
              `<tr><td>${resta ? '− ' : ''}${esc(n)}</td><td class="n">${cop(m[c] as string)}</td></tr>`,
          ).join('')}</tbody></table>${
            m.dueno_retenido
              ? '<p class="alerta">El pago de esta moto está retenido por la oficina.</p>'
              : ''
          }</section>`,
        )
        .join('')
    : '<p class="vacio">Sus motos no operaron en la jornada.</p>';
  const lineas = d.lineas.filter((l) => l.tipo === 'dueno');
  const transferencias = lineas.length
    ? `<table><thead><tr><th>Concepto</th><th class="n">Valor</th><th>Estado</th></tr></thead><tbody>${lineas
        .map(
          (l) =>
            `<tr><td>${esc(l.moto?.nombre ?? 'Ingreso del dueño')}</td><td class="n">${cop(
              l.valor,
            )}</td><td>${esc(l.estado_transferencia)}</td></tr>`,
        )
        .join('')}</tbody></table>`
    : '<p class="vacio">Sin transferencias.</p>';
  const cuerpo = `${cabecera(`Liquidación diaria · ${d.dueno.nombre}`, d.fecha, d.version, '', d.marca)}
${tablas}
<section><h2>Total del día</h2><table class="kv"><tbody><tr><td>Ingreso del dueño</td>
<td class="n">${cop(total)}</td></tr></tbody></table>${transferencias}</section>
${fondo(d.fondo)}
${bloqueFirmas(d.firmas, d.hash, d.zona)}
<p class="sub">Generado el ${esc(fechaHora(d.generado_en, d.zona))}.</p>`;
  return documento(`Liquidación ${d.dueno.nombre} ${d.fecha}`, cuerpo);
}

/** Salidas de la moto con su subtotal. */
function servicios(lista: DatosDuenoPdf['servicios'], zona: string): string {
  if (lista.length === 0) return '';
  const minutos = lista.reduce((t, s) => t + s.minutos, 0);
  const valor = aTexto(lista.reduce((t, s) => t.plus(s.valor), new Decimal(0)));
  return `<table><thead><tr><th>Salida</th><th>Llegada</th><th>Plan</th><th class="n">Minutos</th><th class="n">Valor</th></tr></thead><tbody>${lista
    .map(
      (s) =>
        `<tr><td>${hora(s.salida_en, zona)}</td><td>${hora(s.llegada_en, zona)}</td><td>${esc(
          s.plan,
        )}</td><td class="n">${s.minutos}</td><td class="n">${cop(s.valor)}</td></tr>`,
    )
    .join(
      '',
    )}</tbody><tfoot><tr><td colspan="3">Subtotal</td><td class="n">${minutos}</td><td class="n">${cop(
    valor,
  )}</td></tr></tfoot></table>`;
}

/** Aporte del día de cada moto del dueño al fondo común y saldo de la bolsa de toda la flota (P-K). */
function fondo(f: DatosDuenoPdf['fondo']): string {
  if (!f) return '';
  const filas = f.por_moto
    .map(
      (m) =>
        `<tr><td>Aporte del día · ${esc(m.moto)}</td><td class="n">${cop(m.aporte_dia)}</td></tr>`,
    )
    .join('');
  return `<section><h2>Fondo de mantenimiento</h2><table class="kv"><tbody>${filas}
<tr><td>Saldo de la bolsa común de la flota</td><td class="n">${cop(f.saldo)}</td></tr></tbody></table>
<p class="sub">El fondo es común a todas las motos; si no alcanza para reparar una moto, la diferencia la asume el ingreso de su dueño.</p></section>`;
}
