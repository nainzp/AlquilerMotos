// Ola 2 (PERF-08) · Limpieza técnica diaria programada (03:00 hora de Colombia):
//   - Sesiones vencidas o revocadas con más de 30 días.
//   - Notificaciones con más de 90 días (las lecturas se borran en cascada).
//   - Trabajos de reporte con más de 14 días y sus objetos en S3.
//   - Archivos solicitados y nunca confirmados tras 24 horas (objeto temporal en S3 y fila).
import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { sql } from 'kysely';
import { BD, type BaseDatos } from '../bd/conexion.js';
import { CONFIG, type Configuracion } from '../config.js';
import { ALMACEN, type AlmacenObjetos } from '../infra/almacen.js';
import { TrabajosService } from './trabajos.service.js';

export const TRABAJO_LIMPIEZA = 'limpieza-tecnica';
const PREFIJO_PENDIENTE = 'pendientes/';

export interface ResultadoLimpieza {
  sesiones: number;
  notificaciones: number;
  reportes: number;
  archivosHuerfanos: number;
}

@Injectable()
export class LimpiezaTecnicaTrabajo implements OnModuleInit {
  private readonly registro = new Logger('LimpiezaTecnica');

  constructor(
    private readonly trabajos: TrabajosService,
    @Inject(BD) private readonly bd: BaseDatos,
    @Inject(ALMACEN) private readonly almacen: AlmacenObjetos,
    @Inject(CONFIG) private readonly config: Configuracion,
  ) {}

  onModuleInit(): void {
    this.trabajos.registrar(TRABAJO_LIMPIEZA, () => this.ejecutar().then(() => undefined));
    this.trabajos.programar(TRABAJO_LIMPIEZA, '0 3 * * *', this.config.TZ_NEGOCIO);
  }

  async ejecutar(): Promise<ResultadoLimpieza> {
    const sesionesRes = await this.bd
      .deleteFrom('sesion')
      .where((eb) =>
        eb.or([
          sql<boolean>`expira_en < now() - interval '30 days'`,
          sql<boolean>`revocada_en IS NOT NULL AND revocada_en < now() - interval '30 days'`,
        ]),
      )
      .executeTakeFirst();

    const notifRes = await this.bd
      .deleteFrom('notificacion')
      .where(sql<boolean>`creada_en < now() - interval '90 days'`)
      .executeTakeFirst();

    const reportesViejos = await this.bd
      .selectFrom('trabajo_reporte')
      .select(['id', 'clave_objeto'])
      .where(sql<boolean>`creado_en < now() - interval '14 days'`)
      .limit(500)
      .execute();
    for (const r of reportesViejos) {
      if (r.clave_objeto) {
        await this.almacen.borrar(r.clave_objeto).catch(() => undefined);
      }
    }
    const reportesRes = reportesViejos.length
      ? await this.bd
          .deleteFrom('trabajo_reporte')
          .where(
            'id',
            'in',
            reportesViejos.map((r) => r.id),
          )
          .executeTakeFirst()
      : { numDeletedRows: 0n };

    const huerfanos = await this.bd
      .selectFrom('archivo')
      .select(['id', 'clave_objeto'])
      .where('confirmado_en', 'is', null)
      .where(sql<boolean>`subido_en < now() - interval '24 hours'`)
      .limit(500)
      .execute();
    for (const a of huerfanos) {
      await this.almacen.borrar(`${PREFIJO_PENDIENTE}${a.clave_objeto}`).catch(() => undefined);
      await this.almacen.borrar(a.clave_objeto).catch(() => undefined);
    }
    const archivosRes = huerfanos.length
      ? await this.bd
          .deleteFrom('archivo')
          .where(
            'id',
            'in',
            huerfanos.map((a) => a.id),
          )
          .where('confirmado_en', 'is', null)
          .executeTakeFirst()
      : { numDeletedRows: 0n };

    const resultado: ResultadoLimpieza = {
      sesiones: Number(sesionesRes.numDeletedRows),
      notificaciones: Number(notifRes.numDeletedRows),
      reportes: Number(reportesRes.numDeletedRows),
      archivosHuerfanos: Number(archivosRes.numDeletedRows),
    };
    this.registro.log(resultado, 'Limpieza técnica completada');
    return resultado;
  }
}
