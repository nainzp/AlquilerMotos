// T175 · Trabajo `anonimizar-clientes` (RNF-17, Ley 1581 de 2012): todos los días a las 02:15 (hora de
// Colombia) borra el nombre y el teléfono del cliente de los servicios de jornadas cerradas con más de
// `clientes.meses_anonimizacion` meses (24 por defecto), también en sus copias de la auditoría. Lo hace la
// función de la base `fn_anonimizar_clientes` (migración 20261219000100). Sin cola (pruebas y desarrollo)
// no se programa; `ejecutar` se puede llamar a mano.
import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { sql } from 'kysely';
import { BD, type BaseDatos } from '../bd/conexion.js';
import { CONFIG, type Configuracion } from '../config.js';
import { fechaLocal } from '../comun/fecha.js';
import { TrabajosService } from './trabajos.service.js';

export const TRABAJO_ANONIMIZAR = 'anonimizar-clientes';
export const MESES_POR_DEFECTO = 24;

/** Fecha «aaaa-mm-dd» que queda `meses` antes de `fecha` (el 31 pasa al último día del mes si no existe). */
export function restarMeses(fecha: string, meses: number): string {
  const [a, m, d] = fecha.split('-').map(Number) as [number, number, number];
  const total = a * 12 + (m - 1) - meses;
  const anio = Math.floor(total / 12);
  const mes = (total % 12) + 1;
  const ultimo = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  return `${anio}-${String(mes).padStart(2, '0')}-${String(Math.min(d, ultimo)).padStart(2, '0')}`;
}

@Injectable()
export class AnonimizarClientesTrabajo implements OnModuleInit {
  private readonly registro = new Logger('Anonimizar');

  constructor(
    private readonly trabajos: TrabajosService,
    @Inject(BD) private readonly bd: BaseDatos,
    @Inject(CONFIG) private readonly config: Configuracion,
  ) {}

  onModuleInit(): void {
    this.trabajos.registrar(TRABAJO_ANONIMIZAR, () => this.ejecutar().then(() => undefined));
    this.trabajos.programar(TRABAJO_ANONIMIZAR, '15 2 * * *', this.config.TZ_NEGOCIO);
  }

  /** Anonimiza lo anterior al corte y devuelve cuántos servicios cambió. */
  async ejecutar(hoy = fechaLocal(this.config.TZ_NEGOCIO)): Promise<number> {
    const { rows } = await sql<{ valor: unknown }>`
      SELECT valor FROM alquiler.parametro
       WHERE clave = 'clientes.meses_anonimizacion'
         AND vigente_desde <= ${hoy}::date AND (vigente_hasta IS NULL OR vigente_hasta > ${hoy}::date)
       ORDER BY vigente_desde DESC LIMIT 1`.execute(this.bd);
    const meses = Number(rows[0]?.valor ?? MESES_POR_DEFECTO);
    const corte = restarMeses(
      hoy,
      Number.isInteger(meses) && meses > 0 ? meses : MESES_POR_DEFECTO,
    );
    const r = await sql<{ total: number }>`
      SELECT alquiler.fn_anonimizar_clientes(${corte}::date) AS total`.execute(this.bd);
    const total = Number(r.rows[0]?.total ?? 0);
    this.registro.log(`Datos de cliente borrados en ${total} servicios anteriores al ${corte}`);
    return total;
  }
}
