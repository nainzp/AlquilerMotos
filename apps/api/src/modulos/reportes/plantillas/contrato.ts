// PDF del contrato de alquiler: el talón de datos, el texto que se aceptó y las firmas dibujadas. Con la llegada
// registrada es el contrato cerrado (tiempo total y hora de llegada); antes sale marcado como en curso.
import {
  type ContratoRespuesta,
  LIENZO_FIRMA,
  type PersonaContrato,
  trazosASvg,
} from '@malibu/contratos';
import { Decimal } from '@malibu/dominio';
import { bloqueMarca, cop, documento, esc, fechaHora, hora, type MarcaDocumento } from './comun.js';

export interface DatosContratoPdf {
  contrato: ContratoRespuesta;
  empresa: { razon_social: string; nit: string; direccion: string; telefono: string };
  marca?: MarcaDocumento;
  zona: string;
  generado_en: string;
}

const ESTILOS_CONTRATO = `<style>
  .contrato p { font-size: 9.5px; line-height: 1.45; text-align: justify; margin: 0 0 6px; }
  .numero { font-size: 13px; font-weight: 700; color: #BE123C; }
  .sello { display: inline-block; border: 1.5px solid; border-radius: 4px; padding: 2px 6px; font-weight: 700;
           font-size: 9px; text-transform: uppercase; }
  .persona { border: 1px solid #CBD5E1; border-radius: 4px; padding: 6px; break-inside: avoid; }
  .persona svg { display: block; width: 100%; height: 62px; border-bottom: 1px solid #0f172a; }
  .persona .sin { height: 62px; border-bottom: 1px solid #0f172a; }
</style>`;

const parrafos = (texto: string) =>
  texto
    .split(/\n+/)
    .filter((p) => p.trim())
    .map((p) => `<p>${esc(p)}</p>`)
    .join('');

function firma(p: PersonaContrato): string {
  const rotulo = p.orden === 0 ? 'Usuario' : `Acompañante ${p.orden}`;
  const trazo = p.firma
    ? `<svg viewBox="0 0 ${LIENZO_FIRMA.ancho} ${LIENZO_FIRMA.alto}"><path d="${trazosASvg(
        p.firma,
      )}" fill="none" stroke="#0f172a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`
    : `<div class="sin vacio">${p.nombre ? 'Menor de edad, sin firma' : 'Datos eliminados'}</div>`;
  const doc = p.numero_documento
    ? `${esc(p.tipo_documento)} ${esc(p.numero_documento)}${p.expedido_en ? ` de ${esc(p.expedido_en)}` : ''}`
    : '—';
  return `<div class="persona">${trazo}<div class="nombre"><strong>${esc(p.nombre ?? '—')}</strong></div>
<div>${doc}</div><div class="sub">${rotulo}</div></div>`;
}

export function plantillaContrato(d: DatosContratoPdf): string {
  const c = d.contrato;
  const titular = c.personas.find((p) => p.orden === 0);
  const acompanantes = c.personas.filter((p) => p.orden > 0);
  const sello = {
    en_curso: '<span class="sello alerta">En curso</span>',
    cerrado: '<span class="sello ok">Cerrado</span>',
    anulado: '<span class="sello peligro">Anulado</span>',
  }[c.estado];
  const ampliacion = c.minutos_contratados - c.minutos_iniciales;
  const recargos = c.medios_pago.reduce((t, m) => t.plus(m.recargo), new Decimal(0));
  const medios = [...new Set(c.medios_pago.map((m) => m.nombre))].join(', ');
  const filas: [string, string][] = [
    ['Fecha', esc(fechaHora(c.firmado_en, d.zona))],
    ['Usuario', esc(titular?.nombre ?? '—')],
    [
      'Documento',
      titular?.numero_documento
        ? `${esc(titular.tipo_documento)} ${esc(titular.numero_documento)}${titular.expedido_en ? ` de ${esc(titular.expedido_en)}` : ''}`
        : '—',
    ],
    ['Celular', esc(titular?.celular ?? '—')],
    ['Dirección', esc([titular?.direccion, titular?.ciudad].filter(Boolean).join(', ') || '—')],
    ['Hospedaje', esc(titular?.hospedaje ?? '—')],
  ];
  const servicio: [string, string][] = [
    [
      'Moto',
      `${esc(c.moto ?? 'Se asigna al salir')}${c.moto_al_firmar ? ` (firmado con ${esc(c.moto_al_firmar)})` : ''}`,
    ],
    ...(c.cambios_moto.length > 0
      ? ([['Cambio de moto', c.cambios_moto.map(esc).join('<br>')]] as [string, string][])
      : []),
    ...(c.motorista ? ([['Motorista', esc(c.motorista)]] as [string, string][]) : []),
    ...(c.con_menor
      ? ([['Menor acompañado por', esc(c.motorista_menor ?? 'Por definir')]] as [string, string][])
      : []),
    ['Planillera', esc(c.planillera ?? '—')],
    ['Tiempo inicial', `${c.minutos_iniciales} min · ${cop(c.valor_inicial)}`],
    ...(ampliacion !== 0
      ? ([['Tiempo ampliado', `${ampliacion > 0 ? '+' : ''}${ampliacion} min`]] as [
          string,
          string,
        ][])
      : []),
    ...(c.minutos_exceso > 0
      ? ([['Exceso al regresar', `+${c.minutos_exceso} min`]] as [string, string][])
      : []),
    ...(c.minutos_exonerados > 0
      ? ([['Exceso sin cobro', `${c.minutos_exonerados} min`]] as [string, string][])
      : []),
    [
      'Tiempo total',
      c.minutos_totales === null
        ? '<span class="alerta">Se completa al devolver la moto</span>'
        : `<strong>${c.minutos_totales} min</strong>`,
    ],
    ['Hora de salida', esc(hora(c.salida_en, d.zona))],
    ['Hora de llegada', esc(hora(c.llegada_en, d.zona))],
    [
      c.minutos_totales === null ? 'Valor hasta ahora' : 'Valor',
      `<strong>${cop(c.valor_total)}</strong>`,
    ],
    ['Medio de pago', esc(medios || '—')],
    ...(recargos.greaterThan(0)
      ? ([['Recargo del medio de pago', cop(recargos.toFixed(2))]] as [string, string][])
      : []),
    ['Dron', c.usa_dron ? `Sí · ${cop(c.valor_dron)}` : 'No'],
    ...(c.usa_dron
      ? ([
          [
            'Total con dron',
            `<strong>${cop(new Decimal(c.valor_total).plus(c.valor_dron).toFixed(2))}</strong>`,
          ],
        ] as [string, string][])
      : []),
  ];
  const tabla = (f: [string, string][]) =>
    `<table class="kv"><tbody>${f.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</tbody></table>`;
  const datosEmpresa = [
    d.empresa.razon_social,
    d.empresa.nit ? `NIT ${d.empresa.nit}` : '',
    d.empresa.direccion,
    d.empresa.telefono,
  ].filter(Boolean);

  const cuerpo = `${ESTILOS_CONTRATO}<div class="cabecera"><div><h1>${esc(c.plantilla.titulo)}</h1>
<div class="sub">${esc(datosEmpresa.join(' · '))}</div>
<div style="margin-top:4px"><span class="numero">N.º ${c.numero}</span> ${sello}</div></div>${bloqueMarca(d.marca)}</div>
<section class="rejilla"><div><h2>Usuario</h2>${tabla(filas)}</div><div><h2>Servicio</h2>${tabla(servicio)}</div></section>
<section><h2>Acompañantes</h2>${
    acompanantes.length === 0
      ? '<p class="vacio">Sin acompañantes</p>'
      : `<table><thead><tr><th></th><th>Nombre</th><th class="n">Edad</th><th>Documento</th><th>Celular</th></tr></thead><tbody>${acompanantes
          .map(
            (p) =>
              `<tr><td>${p.orden}</td><td>${esc(p.nombre ?? '—')}</td><td class="n">${p.edad ?? '—'}</td><td>${esc(
                [p.tipo_documento, p.numero_documento].filter(Boolean).join(' ') || '—',
              )}</td><td>${esc(p.celular ?? '—')}</td></tr>`,
          )
          .join('')}</tbody></table>`
  }</section>
<section class="larga contrato"><h2>Condiciones</h2>${parrafos(c.plantilla.clausulas)}${parrafos(c.plantilla.declaracion)}
<p>${esc(c.plantilla.instrucciones)} <strong>${c.instrucciones_recibidas ? 'SÍ' : 'NO'}</strong></p></section>
<section><h2>Firmas</h2><div class="firmas">${c.personas.map(firma).join('')}</div></section>
<p class="huella">Huella SHA-256 de lo firmado: ${esc(c.hash_contenido)}</p>
${
  c.acompanantes_cambiados
    ? `<p class="huella">Acompañantes corregidos el ${esc(fechaHora(c.acompanantes_cambiados.en, d.zona))} por ${esc(
        c.acompanantes_cambiados.por,
      )}. Huella: ${esc(c.acompanantes_cambiados.hash_contenido)}</p>`
    : ''
}
<p class="sub">Generado el ${esc(fechaHora(d.generado_en, d.zona))}.</p>`;
  return documento(`Contrato ${c.numero}`, cuerpo);
}
