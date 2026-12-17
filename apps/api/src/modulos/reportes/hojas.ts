// T159, T160 · Un reporte es un documento con hojas de columnas tipadas. El Excel y el PDF se arman de las
// mismas filas, así que sus cifras no pueden diferir (CP-14, R-17). Excel: celdas numéricas con formato de
// pesos, cabecera congelada, totales con fórmula y fila de control contra el resumen de la liquidación.
import ExcelJS from 'exceljs';
import { Decimal, aTexto } from '@malibu/dominio';
import { instanteLocal } from '../../comun/fecha.js';
import { cop, documento, esc, fechaHora } from './plantillas/comun.js';

export type TipoCelda = 'texto' | 'monto' | 'numero' | 'decimal' | 'fecha' | 'instante';
/** Montos y galones como texto decimal; fechas `aaaa-mm-dd`; instantes ISO o `Date`. */
export type Celda = string | number | Date | null;

export interface ColumnaHoja {
  titulo: string;
  tipo?: TipoCelda;
  ancho?: number;
  /** Lleva total al pie. */
  sumar?: boolean;
}

export interface Hoja {
  nombre: string;
  columnas: ColumnaHoja[];
  filas: Celda[][];
  /** Total esperado por índice de columna (de la liquidación): se compara con la suma de las filas. */
  control?: Record<number, string>;
  nota?: string;
}

export interface DocumentoReporte {
  titulo: string;
  subtitulo: string;
  preliminar: boolean;
  hojas: Hoja[];
}

export const MARCA_PRELIMINAR = 'PRELIMINAR';

const FORMATOS: Partial<Record<TipoCelda, string>> = {
  monto: '"$"#,##0',
  decimal: '#,##0.0#',
  numero: '0',
  fecha: 'dd/mm/yyyy',
  instante: 'dd/mm/yyyy hh:mm',
};
const NUMERICAS: ReadonlySet<TipoCelda> = new Set(['monto', 'numero', 'decimal']);
/** Filas antes de la cabecera de la tabla: título, subtítulo y una en blanco. */
export const FILA_CABECERA = 4;

function valorExcel(v: Celda, tipo: TipoCelda, zona: string): ExcelJS.CellValue {
  if (v === null || v === '') return null;
  if (NUMERICAS.has(tipo)) return Number(v);
  if (tipo === 'fecha') return new Date(`${String(v)}T00:00:00Z`);
  if (tipo === 'instante') return instanteLocal(zona, new Date(v));
  return String(v);
}

/** Suma exacta de una columna, como texto decimal. */
export function sumarColumna(h: Hoja, i: number): string {
  return aTexto(h.filas.reduce((t, f) => t.plus((f[i] as string | number) ?? 0), new Decimal(0)));
}

export async function libroXlsx(d: DocumentoReporte, zona: string): Promise<Buffer> {
  const libro = new ExcelJS.Workbook();
  libro.creator = 'Malibú Sky';
  libro.calcProperties.fullCalcOnLoad = true;
  libro.title = d.preliminar ? `${d.titulo} · ${MARCA_PRELIMINAR}` : d.titulo;
  for (const h of d.hojas) {
    const hoja = libro.addWorksheet(h.nombre.slice(0, 31), {
      views: [{ state: 'frozen', ySplit: FILA_CABECERA }],
      pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    });
    hoja.columns = h.columnas.map((c) => ({
      width: c.ancho ?? Math.max(c.tipo === 'texto' || !c.tipo ? 18 : 13, c.titulo.length + 2),
    }));
    const titulo = hoja.getCell(1, 1);
    titulo.value = d.preliminar ? `${MARCA_PRELIMINAR} · ${d.titulo}` : d.titulo;
    titulo.font = {
      bold: true,
      size: 14,
      color: { argb: d.preliminar ? 'FFB45309' : 'FF0071BB' },
    };
    hoja.getCell(2, 1).value = `${h.nombre} · ${d.subtitulo}`;
    h.columnas.forEach((c, i) => {
      const celda = hoja.getCell(FILA_CABECERA, i + 1);
      celda.value = c.titulo;
      celda.font = { bold: true };
      celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
      celda.alignment = {
        horizontal: NUMERICAS.has(c.tipo ?? 'texto') ? 'right' : 'left',
        wrapText: true,
      };
    });
    const poner = (fila: number, i: number, valor: ExcelJS.CellValue, negrita = false) => {
      const celda = hoja.getCell(fila, i + 1);
      celda.value = valor;
      const formato = FORMATOS[h.columnas[i]!.tipo ?? 'texto'];
      if (formato) celda.numFmt = formato;
      if (negrita) celda.font = { bold: true };
    };
    const rotulo = (fila: number, texto: string, negrita = false) => {
      hoja.getCell(fila, 1).value = texto;
      if (negrita) hoja.getCell(fila, 1).font = { bold: true };
    };
    const primera = FILA_CABECERA + 1;
    const ultima = FILA_CABECERA + h.filas.length;
    h.filas.forEach((f, n) =>
      h.columnas.forEach((c, i) =>
        poner(primera + n, i, valorExcel(f[i] ?? null, c.tipo ?? 'texto', zona)),
      ),
    );
    let fila = ultima + 1;
    if (h.filas.length === 0) {
      rotulo(fila, 'Sin registros');
      fila += 1;
    } else if (h.columnas.some((c) => c.sumar)) {
      const total = fila;
      rotulo(total, 'Total', true);
      h.columnas.forEach((c, i) => {
        if (!c.sumar) return;
        const letra = hoja.getColumn(i + 1).letter;
        const formula = `SUM(${letra}${primera}:${letra}${ultima})`;
        poner(total, i, { formula, result: Number(sumarColumna(h, i)) }, true);
      });
      fila += 1;
      if (h.control) {
        rotulo(fila, 'Control (liquidación)');
        rotulo(fila + 1, 'Diferencia');
        for (const [clave, esperado] of Object.entries(h.control)) {
          const i = Number(clave);
          const letra = hoja.getColumn(i + 1).letter;
          poner(fila, i, Number(esperado));
          poner(fila + 1, i, {
            formula: `${letra}${total}-${letra}${fila}`,
            result: new Decimal(sumarColumna(h, i)).minus(esperado).toNumber(),
          });
        }
        fila += 2;
      }
    }
    if (h.nota) rotulo(fila + 1, h.nota);
  }
  return Buffer.from(await libro.xlsx.writeBuffer());
}

function textoPdf(v: Celda, tipo: TipoCelda, zona: string): string {
  if (v === null || v === '') return '';
  if (tipo === 'monto') return cop(String(v));
  if (tipo === 'fecha') return esc(fechaCorta(String(v)));
  if (tipo === 'instante') return esc(fechaHora(v as string | Date, zona));
  return esc(String(v));
}

/** El mismo documento como HTML para el PDF: una sección por hoja. */
export function htmlReporte(d: DocumentoReporte, zona: string, generadoEn = new Date()): string {
  const secciones = d.hojas.map((h) => {
    const clase = (c: ColumnaHoja) => (NUMERICAS.has(c.tipo ?? 'texto') ? ' class="n"' : '');
    const filas = h.filas.length
      ? h.filas
          .map(
            (f) =>
              `<tr>${h.columnas
                .map(
                  (c, i) =>
                    `<td${clase(c)}>${textoPdf(f[i] ?? null, c.tipo ?? 'texto', zona)}</td>`,
                )
                .join('')}</tr>`,
          )
          .join('')
      : `<tr><td colspan="${h.columnas.length}" class="vacio">Sin registros</td></tr>`;
    const total =
      h.filas.length > 0 && h.columnas.some((c) => c.sumar)
        ? `<tfoot><tr>${h.columnas
            .map((c, i) => {
              if (i === 0) return '<td>Total</td>';
              if (!c.sumar) return '<td></td>';
              const suma = sumarColumna(h, i);
              return `<td class="n">${
                c.tipo === 'monto' ? cop(suma) : esc(suma.replace(/\.00$/, ''))
              }</td>`;
            })
            .join('')}</tr></tfoot>`
        : '';
    return `<section class="larga"><h2>${esc(h.nombre)}</h2><table><thead><tr>${h.columnas
      .map((c) => `<th${clase(c)}>${esc(c.titulo)}</th>`)
      .join('')}</tr></thead><tbody>${filas}</tbody>${total}</table>${
      h.nota ? `<p class="sub">${esc(h.nota)}</p>` : ''
    }</section>`;
  });
  const aviso = d.preliminar
    ? `<p class="aviso"><b>${MARCA_PRELIMINAR}</b> · Incluye cifras de jornadas sin cerrar: pueden cambiar hasta la aprobación del cierre.</p>`
    : '';
  return documento(
    d.titulo,
    `<div class="cabecera"><div><h1>${esc(d.titulo)}</h1><div class="sub">${esc(d.subtitulo)}</div></div>
<div class="marca">Malibú Sky<br><span class="sub">Alquiler de motos acuáticas</span></div></div>
${aviso}${secciones.join('')}
<p class="sub">Generado el ${esc(fechaHora(generadoEn, zona))}.</p>`,
  );
}

/** `malibu-sky_{reporte}_{periodo}[_v{n}][_PRELIMINAR].{ext}` (RF-049). */
export function nombreArchivo(
  reporte: string,
  periodo: string,
  extension: 'xlsx' | 'pdf',
  marca: { version?: number; preliminar?: boolean } = {},
): string {
  const version = marca.version ? `_v${marca.version}` : '';
  return `malibu-sky_${reporte}_${periodo}${version}${marca.preliminar ? `_${MARCA_PRELIMINAR}` : ''}.${extension}`;
}

export const MIME = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
} as const;

export const ETIQUETA_TRANSFERENCIA = {
  pendiente: 'Pendiente',
  transferido: 'Transferido',
  retenido: 'Retenido',
  no_aplica: 'No aplica',
} as const;

export const ETIQUETA_BENEFICIARIO = {
  empresa: 'Empresa',
  diferencia_gasolina: 'Diferencia de gasolina',
  costos_operacion: 'Costos de operación',
  dueno: 'Dueño',
  motorista: 'Motorista',
  planillero: 'Planillera',
  operador_dron: 'Operador del dron',
  fondo_mantenimiento: 'Fondo de mantenimiento',
  ahorro_motorista: 'Ahorro retenido',
} as const;

export const ETIQUETA_NOVEDAD = {
  reportada: 'Por resolver',
  aprobada: 'Aprobada',
  rechazada: 'Rechazada',
} as const;

/** «16/12/2026» a partir de «2026-12-16». */
export const fechaCorta = (f: string) => f.split('-').reverse().join('/');
