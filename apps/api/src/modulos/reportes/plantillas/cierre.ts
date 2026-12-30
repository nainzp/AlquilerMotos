// T139 · Plantilla del PDF del cierre diario (RF-045): la planilla digital con las tres secciones de
// F-1 (liquidación por moto; control de tiempo con la tabla de motoristas —funcionario, comisión,
// ahorro y firma—; resumen y caja), novedades, dron, firmas con nombre, fecha y hora, y la huella.
import type {
  CajaJornada,
  FirmaCierre,
  LiquidacionJornada,
  LiquidacionMoto,
  UsoMoto,
} from '@malibu/contratos';
import { Decimal, aTexto } from '@malibu/dominio';
import {
  bloqueMarca,
  cop,
  documento,
  esc,
  fechaHora,
  fechaLarga,
  hora,
  type MarcaDocumento,
} from './comun.js';

export interface ServicioPdf {
  moto: string;
  motorista: string | null;
  salida_en: Date | null;
  llegada_en: Date | null;
  minutos: number;
  /** Entre la salida y la llegada. */
  minutos_reales: number | null;
  /** Cambios de moto y minutos de más que no se cobraron: van en una línea debajo. */
  notas?: string[];
  /** Dron contratado con el alquiler. */
  dron: string | null;
  valor: string;
  estado: string;
}

export interface NovedadPdf {
  tipo: string;
  moto: string | null;
  descripcion: string;
  estado: string;
  valor_ajuste: string;
}

export interface DronPdf {
  operador: string;
  valor: string;
  empresa: string;
  en_caja: boolean;
}

export interface DatosCierrePdf {
  fecha: string;
  version: number;
  zona: string;
  liquidacion: LiquidacionJornada;
  caja: CajaJornada;
  servicios: ServicioPdf[];
  novedades: NovedadPdf[];
  dron: DronPdf[];
  uso: UsoMoto[];
  firmas: FirmaCierre[];
  hash: string;
  generado_en: Date;
  pct_mantenimiento?: string;
  /** Empresa (O-20); sin ella, la marca predeterminada. */
  marca?: MarcaDocumento;
}

const ETAPAS: { etapa: FirmaCierre['etapa']; titulo: string }[] = [
  { etapa: 'revision_jefe', titulo: 'Jefe de playa · revisión' },
  { etapa: 'conciliacion', titulo: 'Secretaria · conciliación' },
  { etapa: 'aprobacion', titulo: 'Administrador · aprobación' },
];

const columnasDe = (pctMant: string): [keyof LiquidacionMoto, string][] => [
  ['valor_venta', 'Venta'],
  ['ingreso_empresa', 'Empresa'],
  ['neto', 'Neto'],
  ['gasolina', 'Gasolina'],
  ['otros_playa', 'Playa'],
  ['planillera', 'Planillera'],
  ['almuerzo', 'Almuerzo'],
  ['base_calculo', 'Base'],
  ['motorista', 'Motorista'],
  ['mantenimiento', `Mant. ${pctMant} %`],
  ['ingreso_dueno', 'Dueño'],
];

const suma = (xs: string[]) => aTexto(xs.reduce((t, x) => t.plus(x), new Decimal(0)));

export function cabecera(
  titulo: string,
  fecha: string,
  version: number,
  extra = '',
  marca?: MarcaDocumento,
): string {
  return `<div class="cabecera"><div><h1>${esc(titulo)}</h1>
<div class="sub">${esc(fechaLarga(fecha))} · liquidación definitiva v${version}${extra}</div></div>
${bloqueMarca(marca)}</div>`;
}

export function bloqueFirmas(firmas: FirmaCierre[], hash: string, zona: string): string {
  const celdas = ETAPAS.map(({ etapa, titulo }) => {
    const f = firmas.find((x) => x.etapa === etapa);
    return `<div class="firma"><div class="etapa">${esc(titulo)}</div>${
      f
        ? `<div class="nombre">${esc(f.firmante.nombre)}</div><div>${esc(fechaHora(f.firmado_en, zona))}</div>${
            f.comentario ? `<div class="sub">${esc(f.comentario)}</div>` : ''
          }${f.excepcion ? '<div class="alerta">Firma por excepción (RF-043)</div>' : ''}`
        : '<div class="vacio">Pendiente</div>'
    }</div>`;
  }).join('');
  return `<section><h2>Firmas</h2><div class="firmas">${celdas}</div>
<p class="huella">Huella SHA-256 del resumen aprobado: ${esc(hash)}</p></section>`;
}

export function plantillaCierre(d: DatosCierrePdf): string {
  const l = d.liquidacion;
  const motos = l.por_moto;
  const r = l.resumen_final;
  const pctMant = String(d.pct_mantenimiento ?? '10').replace(/\.00$/, '');
  const COLUMNAS = columnasDe(pctMant);

  const filasMoto = motos
    .map(
      (m) => `<tr><td>${esc(m.moto.nombre)}</td><td>${esc(m.dueno.nombre)}</td>
<td class="n">${m.minutos_facturados}</td>${COLUMNAS.slice(0, 3)
        .map(([c]) => `<td class="n">${cop(m[c] as string)}</td>`)
        .join('')}<td class="n">${esc(m.galones)}</td>${COLUMNAS.slice(3)
        .map(([c]) => `<td class="n">${cop(m[c] as string)}</td>`)
        .join('')}</tr>`,
    )
    .join('');
  const totalMoto = `<tr><td colspan="2">Total</td><td class="n">${motos.reduce(
    (t, m) => t + m.minutos_facturados,
    0,
  )}</td>${COLUMNAS.slice(0, 3)
    .map(([c]) => `<td class="n">${cop(suma(motos.map((m) => m[c] as string)))}</td>`)
    .join(
      '',
    )}<td class="n">${esc(suma(motos.map((m) => m.galones)).replace(/\.00$/, ''))}</td>${COLUMNAS.slice(
    3,
  )
    .map(([c]) => `<td class="n">${cop(suma(motos.map((m) => m[c] as string)))}</td>`)
    .join('')}</tr>`;

  const filasServicio = d.servicios.length
    ? d.servicios
        .map(
          (s) => `<tr><td>${esc(s.moto)}</td><td>${esc(s.motorista ?? '—')}</td>
<td class="n">${esc(hora(s.salida_en, d.zona))}</td><td class="n">${esc(hora(s.llegada_en, d.zona))}</td>
<td class="n">${s.minutos_reales ?? '—'}</td><td class="n">${s.minutos}</td><td class="n">${cop(s.valor)}</td>
<td class="n">${s.dron ? cop(s.dron) : '—'}</td><td>${esc(s.estado)}</td></tr>${(s.notas ?? [])
            .map((n) => `<tr><td></td><td colspan="8">${esc(n)}</td></tr>`)
            .join('')}`,
        )
        .join('')
    : '<tr><td colspan="9" class="vacio">Sin servicios</td></tr>';

  const filasUso = d.uso
    .map(
      (m) => `<tr><td>${esc(m.moto.nombre)}</td><td class="n">${m.servicios}</td>
<td class="n">${esc(m.horometro_inicial ?? '—')}</td><td class="n">${esc(m.horometro_final ?? '—')}</td>
<td class="n">${m.minutos_horometro ?? '—'}</td><td class="n">${m.minutos_uso}</td><td class="n">${m.minutos_cobrados}</td>
<td class="n">${m.minutos_horometro === null ? '—' : m.minutos_horometro - m.minutos_cobrados}</td></tr>`,
    )
    .join('');

  const filasMotorista = l.motoristas.length
    ? l.motoristas
        .map(
          (m) => `<tr><td>${esc(m.motorista.nombre)}</td><td class="n">${cop(m.comision)}</td>
<td class="n">${cop(m.mantenimiento)}</td><td class="n">${cop(m.neto)}</td><td class="n">${cop(m.ahorro)}</td>
<td class="n">${cop(m.transferencia)}</td><td>${
            m.firma.estado === 'firmada'
              ? `<span class="ok">Firmada</span> ${esc(fechaHora(m.firma.firmado_en, d.zona))}`
              : '<span class="alerta">Pendiente</span>'
          }</td></tr>`,
        )
        .join('')
    : '<tr><td colspan="7" class="vacio">Sin motoristas</td></tr>';

  const filasCaja = d.caja.medios
    .map(
      (m) => `<tr><td>${esc(m.medio_pago.nombre)}</td><td class="n">${cop(m.ingresos)}</td>
<td class="n">${cop(m.egresos)}</td><td class="n">${cop(m.esperado)}</td><td class="n">${cop(m.contado)}</td>
<td class="n ${m.descuadre ? 'peligro' : ''}">${cop(m.diferencia)}</td><td>${
        m.novedad ? `Novedad ${esc(m.novedad.estado)}` : ''
      }</td></tr>`,
    )
    .join('');
  const t = d.caja.totales;
  const totalCaja = `<tr><td>Total</td><td class="n">${cop(t.ingresos)}</td><td class="n">${cop(
    t.egresos,
  )}</td><td class="n">${cop(t.esperado)}</td><td class="n">${cop(t.contado)}</td><td class="n">${cop(
    t.diferencia,
  )}</td><td></td></tr>`;

  const resumen: [string, string | null][] = r
    ? [
        ['Total vendido (motos)', r.total_vendido],
        ['Producido del dron', r.producido_dron],
        ['Ingreso dueños', r.ingreso_duenos],
        ['Ingreso empresa (motos)', r.ingreso_empresa_motos],
        ['Ingreso empresa (dron)', r.ingreso_empresa_dron],
        ['Diferencia gasolina', r.diferencia_gasolina],
        ['Comisión motoristas', r.comision_motoristas],
        [`Fondo de mantenimiento ${pctMant} %`, r.fondo_mantenimiento],
        ['Pago neto motoristas', r.pago_neto_motoristas],
        ['Ahorro empleados', r.ahorro_empleados],
        ['Transferencia a motoristas', r.transferencia_motoristas],
        ['Pago planillera', r.pago_planillera],
        ['Costos de operación', r.costos_operacion],
        ['Novedades con ajuste', r.novedades_con_ajuste],
        ['Recargo por medio de pago (datáfono)', r.recargo_medios ?? '0.00'],
        ['Descuadre de caja', r.descuadre_caja],
        ['Total recaudado', r.total_recaudado],
      ]
    : [];
  const control = d.caja.control;

  const filasNovedad = d.novedades.length
    ? d.novedades
        .map(
          (n) =>
            `<tr><td>${esc(n.tipo)}</td><td>${esc(n.moto ?? '—')}</td><td>${esc(
              n.descripcion,
            )}</td><td>${esc(n.estado)}</td><td class="n">${
              new Decimal(n.valor_ajuste).isZero() ? '' : cop(n.valor_ajuste)
            }</td></tr>`,
        )
        .join('')
    : '<tr><td colspan="5" class="vacio">Sin novedades</td></tr>';
  const filasDron = d.dron.length
    ? d.dron
        .map(
          (x) => `<tr><td>${esc(x.operador)}</td><td class="n">${cop(x.valor)}</td>
<td class="n">${cop(x.empresa)}</td><td>${x.en_caja ? 'En caja' : 'Lo cobró el operador'}</td></tr>`,
        )
        .join('')
    : '<tr><td colspan="4" class="vacio">Sin registros del dron</td></tr>';

  const cuerpo = `${cabecera('Cierre diario', d.fecha, d.version, '', d.marca)}
<section><h2>1 · Liquidación por moto</h2>
<table><thead><tr><th>Moto</th><th>Dueño</th><th class="n">Min</th>${COLUMNAS.slice(0, 3)
    .map(([, n]) => `<th class="n">${n}</th>`)
    .join('')}<th class="n">Gal</th>${COLUMNAS.slice(3)
    .map(([, n]) => `<th class="n">${n}</th>`)
    .join('')}</tr></thead><tbody>${filasMoto}</tbody><tfoot>${totalMoto}</tfoot></table></section>
<section><h2>2 · Control de tiempo</h2>
<table><thead><tr><th>Moto</th><th>Motorista</th><th class="n">Salida</th><th class="n">Llegada</th>
<th class="n">En el agua</th><th class="n">Cobrados</th><th class="n">Valor</th><th class="n">Dron</th><th>Estado</th></tr></thead><tbody>${filasServicio}</tbody></table>
<table><thead><tr><th>Uso por moto</th><th class="n">Servicios</th><th class="n">Horómetro inicial</th>
<th class="n">Horómetro final</th><th class="n">Min. horómetro</th><th class="n">Min. en el agua</th>
<th class="n">Min. cobrados</th><th class="n">Horómetro − cobrados</th></tr></thead><tbody>${filasUso}</tbody></table>
<table><thead><tr><th>Funcionario</th><th class="n">Comisión</th><th class="n">Mant. ${esc(pctMant)} %</th>
<th class="n">Pago neto</th><th class="n">Ahorro</th><th class="n">Transferencia</th><th>Firma</th></tr></thead>
<tbody>${filasMotorista}</tbody></table>${
    l.bolsa
      ? `<p class="sub">Bolsa de comisiones del día: ${cop(l.bolsa.total)}, en partes iguales entre ${l.bolsa.motoristas} motorista(s).</p>`
      : ''
  }${
    l.almuerzos
      ? `<p class="sub">Almuerzos: ${l.almuerzos.motoristas} motorista(s) × ${cop(l.almuerzos.valor_motorista)}, repartidos entre las motos que trabajaron.</p>`
      : ''
  }</section>
<section><h2>3 · Resumen y caja</h2><div class="rejilla"><div>
<table><thead><tr><th>Medio</th><th class="n">Ingresos</th><th class="n">Egresos</th><th class="n">Esperado</th>
<th class="n">Contado</th><th class="n">Diferencia</th><th></th></tr></thead><tbody>${filasCaja}</tbody>
<tfoot>${totalCaja}</tfoot></table>
${
  control
    ? `<p class="${control.cuadra ? 'ok' : 'peligro'}">Control: vendido ${cop(control.total_vendido)} + dron en caja ${cop(
        control.dron_en_caja,
      )}${new Decimal(control.recargos).isZero() ? '' : ` + recargos ${cop(control.recargos)}`} − egresos ${cop(control.egresos)} + descuadre ${cop(control.descuadre)} = ${cop(
        control.total_recaudado,
      )} ${control.cuadra ? '✓' : '(no cuadra)'}</p>`
    : ''
}</div><div><table class="kv"><tbody>${resumen
    .map(([k, v]) => `<tr><td>${esc(k)}</td><td class="n">${cop(v)}</td></tr>`)
    .join('')}</tbody></table></div></div></section>
<section><h2>Novedades</h2><table><thead><tr><th>Tipo</th><th>Moto</th><th>Descripción</th><th>Estado</th>
<th class="n">Ajuste</th></tr></thead><tbody>${filasNovedad}</tbody></table></section>
<section><h2>Dron</h2><table><thead><tr><th>Operador</th><th class="n">Producido</th><th class="n">Empresa</th>
<th></th></tr></thead><tbody>${filasDron}</tbody></table></section>
${bloqueFirmas(d.firmas, d.hash, d.zona)}
<p class="sub">Generado el ${esc(fechaHora(d.generado_en, d.zona))}.</p>`;
  return documento(`Cierre ${d.fecha} v${d.version}`, cuerpo);
}
