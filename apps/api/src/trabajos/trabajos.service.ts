// T050 · Cola de trabajos con pg-boss sobre la misma base (esquema pgboss, R-14): PDF posteriores a la
// aprobación, reportes largos y notificaciones. Con TRABAJOS_DESACTIVADOS=true no se conecta y los
// trabajos se ejecutan en el mismo proceso (pruebas y desarrollo sin cola).
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { PgBoss } from 'pg-boss';
import { CONFIG, type Configuracion } from '../config.js';

export type Manejador<T extends object = object> = (datos: T) => Promise<void>;

@Injectable()
export class TrabajosService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly registro = new Logger('Trabajos');
  private readonly manejadores = new Map<string, Manejador>();
  private readonly programas = new Map<string, { cron: string; zona: string }>();
  private boss: PgBoss | null = null;

  constructor(@Inject(CONFIG) private readonly config: Configuracion) {}

  get activa(): boolean {
    return this.boss !== null;
  }

  /** Registra el manejador de una cola. Debe hacerse antes del arranque (en el constructor o onModuleInit). */
  registrar<T extends object>(nombre: string, manejador: Manejador<T>): void {
    if (this.manejadores.has(nombre)) throw new Error(`La cola ${nombre} ya tiene manejador`);
    this.manejadores.set(nombre, manejador as Manejador);
  }

  /** Ejecuta una cola con una expresión cron en la zona dada (solo con la cola activa). */
  programar(nombre: string, cron: string, zona: string): void {
    this.programas.set(nombre, { cron, zona });
  }

  async onApplicationBootstrap(): Promise<void> {
    if (this.config.TRABAJOS_DESACTIVADOS === 'true') return;
    // El esquema lo crea la migración con dueño app_runtime: el rol de la API no crea esquemas.
    const boss = new PgBoss({
      connectionString: this.config.DATABASE_URL,
      schema: 'pgboss',
      createSchema: false,
      max: 3,
    });
    boss.on('error', (error) => this.registro.error(error));
    await boss.start();
    for (const [nombre, manejador] of this.manejadores) {
      await boss.createQueue(nombre, {
        retryLimit: 3,
        retryBackoff: true,
        expireInSeconds: 600,
        retentionSeconds: 7 * 86_400,
      });
      await boss.work<object>(nombre, async (trabajos) => {
        for (const trabajo of trabajos) await manejador(trabajo.data);
      });
    }
    for (const [nombre, { cron, zona }] of this.programas) {
      await boss.schedule(nombre, cron, {}, { tz: zona });
    }
    this.boss = boss;
  }

  async onModuleDestroy(): Promise<void> {
    await this.boss?.stop({ graceful: true });
    this.boss = null;
  }

  /** Encola un trabajo; sin cola, lo ejecuta de inmediato. Devuelve el id del trabajo o null. */
  async encolar<T extends object>(nombre: string, datos: T): Promise<string | null> {
    const manejador = this.manejadores.get(nombre);
    if (!manejador) throw new Error(`No hay manejador para la cola ${nombre}`);
    if (!this.boss) {
      await manejador(datos);
      return null;
    }
    return this.boss.send(nombre, datos);
  }
}
