// T072 · Exportación de listados a Excel con ExcelJS en streaming (RF-005, RF-060, PERF-03):
// cabecera congelada, montos con formato "$"#,##0, cifras como celdas numéricas y protección contra
// inyección de fórmulas. La exportación respeta los filtros del listado y queda como evento `exportacion`.
import { PassThrough } from 'node:stream';
import { StreamableFile } from '@nestjs/common';
import ExcelJS from 'exceljs';
import type { Response } from 'express';
import type { BaseDatos } from '../../bd/conexion.js';
import { exigirPermiso } from '../../comun/alcance.js';
import { registrarEventoSeguridad } from '../../comun/permisos.guard.js';
import type { Modulo } from '../../comun/permisos.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { fechaLocal, instanteLocal } from '../../comun/fecha.js';
import { textoSeguroExcel } from './hojas.js';

export type TipoColumna = 'texto' | 'monto' | 'numero' | 'decimal' | 'instante';

export interface ColumnaExcel<T> {
  titulo: string;
  valor: (fila: T) => string | number | boolean | null | undefined;
  tipo?: TipoColumna;
  ancho?: number;
}

/** Máximo de filas por exportación: un listado más grande se filtra antes de exportarlo. */
export const MAX_FILAS_EXPORTACION = 20_000;

const FORMATOS: Partial<Record<TipoColumna, string>> = {
  monto: '"$"#,##0',
  decimal: '#,##0.0#',
  numero: '0',
  instante: 'yyyy-mm-dd hh:mm:ss',
};

const zonaDefecto = () => process.env.TZ_NEGOCIO || 'America/Bogota';

function celda(valor: unknown, tipo: TipoColumna, zona: string): ExcelJS.CellValue {
  if (valor === null || valor === undefined || valor === '') return null;
  if (tipo === 'monto' || tipo === 'numero' || tipo === 'decimal') return Number(valor);
  if (tipo === 'instante') return instanteLocal(zona, new Date(String(valor)));
  if (typeof valor === 'boolean') return valor ? 'Sí' : 'No';
  return textoSeguroExcel(String(valor));
}

/** Libro de una hoja en streaming con la cabecera congelada y en negrita. */
export async function generarXlsx<T>(
  hoja: string,
  columnas: ColumnaExcel<T>[],
  filas: readonly T[],
  zona = zonaDefecto(),
): Promise<Buffer> {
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
  libro.creator = 'Malibú Sky';
  const h = libro.addWorksheet(hoja.slice(0, 31), { views: [{ state: 'frozen', ySplit: 1 }] });
  h.columns = columnas.map((c) => ({
    header: c.titulo,
    width: c.ancho ?? Math.max(12, c.titulo.length + 2),
    style: FORMATOS[c.tipo ?? 'texto'] ? { numFmt: FORMATOS[c.tipo ?? 'texto'] } : {},
  }));
  h.getRow(1).font = { bold: true };
  h.getRow(1).commit();
  for (const fila of filas) {
    h.addRow(columnas.map((c) => celda(c.valor(fila), c.tipo ?? 'texto', zona))).commit();
  }
  h.commit();
  await libro.commit();
  return finalizado;
}

/**
 * Responde un listado como archivo .xlsx: exige el permiso E del módulo (403 registrado si falta) y
 * deja el evento `exportacion` con el listado, los filtros y el número de filas.
 */
export async function exportarListado<T>(opciones: {
  bd: BaseDatos;
  usuario: UsuarioSesion;
  modulo: Modulo;
  listado: string;
  filtros: Record<string, unknown>;
  columnas: ColumnaExcel<T>[];
  filas: () => Promise<readonly T[]>;
  res: Response;
  zona?: string;
}): Promise<StreamableFile> {
  exigirPermiso(opciones.usuario, opciones.modulo, 'E');
  const zona = opciones.zona ?? zonaDefecto();
  const filas = await opciones.filas();
  const contenido = await generarXlsx(opciones.listado, opciones.columnas, filas, zona);
  await registrarEventoSeguridad(opciones.bd, {
    tipo: 'exportacion',
    usuarioId: opciones.usuario.id,
    detalle: {
      listado: opciones.listado,
      formato: 'xlsx',
      filtros: opciones.filtros,
      filas: filas.length,
    },
  });
  const fecha = fechaLocal(zona);
  opciones.res.setHeader(
    'Content-Disposition',
    `attachment; filename="${opciones.listado}-${fecha}.xlsx"`,
  );
  return new StreamableFile(contenido, {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
