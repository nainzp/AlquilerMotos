// T159, T160 · Un reporte es un documento con hojas de columnas tipadas. El Excel y el PDF se arman de las
// mismas filas, así que sus cifras no pueden diferir (CP-14, R-17). Excel: celdas numéricas con formato de
// pesos, cabecera congelada, totales con fórmula y fila de control contra el resumen de la liquidación.
import { PassThrough } from 'node:stream';
import ExcelJS from 'exceljs';
import { Decimal, aTexto } from '@malibu/dominio';
import { instanteLocal } from '../../comun/fecha.js';
import {
  bloqueMarca,
  cop,
  documento,
  esc,
  fechaHora,
  type MarcaDocumento,
} from './plantillas/comun.js';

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
  /** Empresa (O-20) para el encabezado del PDF y el autor del Excel. */
  marca?: MarcaDocumento;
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

const FORMULA_PELIGROSA = /^[=+\-@\t\r]/;

/** Neutraliza el inicio de fórmulas en texto de usuario (CSV/Excel Formula Injection, SEG-11). */
export function textoSeguroExcel(texto: string): string {
  return FORMULA_PELIGROSA.test(texto) ? `'${texto}` : texto;
}

function valorExcel(v: Celda, tipo: TipoCelda, zona: string): ExcelJS.CellValue {
  if (v === null || v === '') return null;
  if (NUMERICAS.has(tipo)) return Number(v);
  if (tipo === 'fecha') return new Date(`${String(v)}T00:00:00Z`);
  if (tipo === 'instante') return instanteLocal(zona, new Date(v));
  return textoSeguroExcel(String(v));
}

function letraColumna(indiceCero: number): string {
  let n = indiceCero + 1;
  let letra = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    letra = String.fromCharCode(65 + r) + letra;
    n = Math.floor((n - 1) / 26);
  }
  return letra;
}

/** Suma exacta de una columna, como texto decimal. */
export function sumarColumna(h: Hoja, i: number): string {
  return aTexto(h.filas.reduce((t, f) => t.plus((f[i] as string | number) ?? 0), new Decimal(0)));
}

export async function libroXlsx(d: DocumentoReporte, zona: string): Promise<Buffer> {
  const salida = new PassThrough();
  const trozos: Buffer[] = [];
  const finalizado = new Promise<Buffer>((ok, err) => {
    salida.on('data', (chunk: Buffer | Uint8Array) => trozos.push(Buffer.from(chunk)));
    salida.on('end', () => ok(Buffer.concat(trozos)));
    salida.on('error', err);
  });

  const libro = new ExcelJS.stream.xlsx.WorkbookWriter({
    stream: salida,
    useStyles: true,
    useSharedStrings: false,
  });
  libro.creator = d.marca?.nombre ?? 'Malibú Sky';
  libro.calcProperties = { fullCalcOnLoad: true };
  libro.title = d.preliminar ? `${d.titulo} · ${MARCA_PRELIMINAR}` : d.titulo;

  for (const h of d.hojas) {
    const hoja = libro.addWorksheet(h.nombre.slice(0, 31), {
      views: [{ state: 'frozen', ySplit: FILA_CABECERA }],
      pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    });
    hoja.columns = h.columnas.map((c) => ({
      width: c.ancho ?? Math.max(c.tipo === 'texto' || !c.tipo ? 18 : 13, c.titulo.length + 2),
    }));

    // Fila 1: título
    const rTitulo = hoja.addRow([d.preliminar ? `${MARCA_PRELIMINAR} · ${d.titulo}` : d.titulo]);
    rTitulo.getCell(1).font = {
      bold: true,
      size: 14,
      color: { argb: d.preliminar ? 'FFB45309' : 'FF0071BB' },
    };
    rTitulo.commit();

    // Fila 2: subtítulo
    hoja.addRow([`${h.nombre} · ${d.subtitulo}`]).commit();
    // Fila 3: en blanco
    hoja.addRow([]).commit();

    // Fila 4 (FILA_CABECERA): encabezados
    const rCab = hoja.addRow(h.columnas.map((c) => c.titulo));
    h.columnas.forEach((c, i) => {
      const celda = rCab.getCell(i + 1);
      celda.font = { bold: true };
      celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
      celda.alignment = {
        horizontal: NUMERICAS.has(c.tipo ?? 'texto') ? 'right' : 'left',
        wrapText: true,
      };
    });
    rCab.commit();

    const formatos = h.columnas.map((c) => FORMATOS[c.tipo ?? 'texto']);
    const primera = FILA_CABECERA + 1;
    const ultima = FILA_CABECERA + h.filas.length;

    for (const f of h.filas) {
      const valores = h.columnas.map((c, i) => valorExcel(f[i] ?? null, c.tipo ?? 'texto', zona));
      const fila = hoja.addRow(valores);
      for (let i = 0; i < formatos.length; i++) {
        if (formatos[i]) fila.getCell(i + 1).numFmt = formatos[i]!;
      }
      fila.commit();
    }

    if (h.filas.length === 0) {
      hoja.addRow(['Sin registros']).commit();
    } else if (h.columnas.some((c) => c.sumar)) {
      const totalFila = ultima + 1;
      const celdasTotal: ExcelJS.CellValue[] = h.columnas.map((c, i) => {
        if (i === 0) return 'Total';
        if (!c.sumar) return null;
        const letra = letraColumna(i);
        return {
          formula: `SUM(${letra}${primera}:${letra}${ultima})`,
          result: Number(sumarColumna(h, i)),
        };
      });
      const rTotal = hoja.addRow(celdasTotal);
      rTotal.getCell(1).font = { bold: true };
      h.columnas.forEach((c, i) => {
        if (!c.sumar) return;
        const celda = rTotal.getCell(i + 1);
        if (formatos[i]) celda.numFmt = formatos[i]!;
        celda.font = { bold: true };
      });
      rTotal.commit();

      if (h.control) {
        const controlFila = totalFila + 1;
        const celdasCtrl: ExcelJS.CellValue[] = h.columnas.map((_, i) =>
          i === 0 ? 'Control (liquidación)' : null,
        );
        const celdasDif: ExcelJS.CellValue[] = h.columnas.map((_, i) =>
          i === 0 ? 'Diferencia' : null,
        );
        for (const [clave, esperado] of Object.entries(h.control)) {
          const i = Number(clave);
          const letra = letraColumna(i);
          celdasCtrl[i] = Number(esperado);
          celdasDif[i] = {
            formula: `${letra}${totalFila}-${letra}${controlFila}`,
            result: new Decimal(sumarColumna(h, i)).minus(esperado).toNumber(),
          };
        }
        const rCtrl = hoja.addRow(celdasCtrl);
        const rDif = hoja.addRow(celdasDif);
        for (const clave of Object.keys(h.control)) {
          const i = Number(clave);
          if (formatos[i]) {
            rCtrl.getCell(i + 1).numFmt = formatos[i]!;
            rDif.getCell(i + 1).numFmt = formatos[i]!;
          }
        }
        rCtrl.commit();
        rDif.commit();
      }
    }

    if (h.nota) {
      hoja.addRow([]).commit();
      hoja.addRow([h.nota]).commit();
    }
    hoja.commit();
  }

  await libro.commit();
  return finalizado;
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
${bloqueMarca(d.marca)}</div>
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
