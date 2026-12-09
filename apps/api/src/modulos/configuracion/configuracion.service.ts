// T073 · Configuración con vigencia (RF-053 a RF-055, RN-21): planes de tarifa, parámetros y tramos de
// la planillera. Nada se edita en sitio: un cambio crea una vigencia nueva que cierra la anterior, y no
// puede empezar en un día que ya tiene jornada (la jornada congela su snapshot al abrirse).
import { Inject, Injectable } from '@nestjs/common';
import { type Expression, type SqlBool, sql } from 'kysely';
import type {
  ConsultaPlanes,
  JuegoTramos,
  ParametroEntrada,
  ParametroRespuesta,
  ParametrosRespuesta,
  PlanEntrada,
  PlanRespuesta,
  TramosEntrada,
  TramosRespuesta,
} from '@malibu/contratos';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { ErrorNegocio } from '../../comun/errores.js';
import { fechaLocal, sumarDias } from '../../comun/fecha.js';
import { noEncontrado } from '../../comun/listados.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { CONFIG, type Configuracion } from '../../config.js';
import { DECIMALES } from './snapshot.service.js';

/** DATE como «aaaa-mm-dd» sin pasar por la zona del proceso. */
const dia = (columna: string) => sql<string>`to_char(${sql.ref(columna)}, 'YYYY-MM-DD')`;
const diaNulo = (columna: string) => sql<string | null>`to_char(${sql.ref(columna)}, 'YYYY-MM-DD')`;

/** Fecha local como valor DATE en una comparación. */
const comoFecha = (f: string) => sql<Date>`${f}::date`;

/** ¿Rige en `hoy`? [desde, hasta). */
function rige(desde: string, hasta: string | null, hoy: string): boolean {
  return desde <= hoy && (hasta === null || hasta > hoy);
}

@Injectable()
export class ConfiguracionService {
  constructor(
    private readonly unidad: UnidadDeTrabajo,
    @Inject(CONFIG) private readonly config: Configuracion,
  ) {}

  hoy(): string {
    return fechaLocal(this.config.TZ_NEGOCIO);
  }

  /**
   * RN-21: una vigencia nueva no empieza en el pasado ni en un día que ya tiene jornada; rige a partir
   * del día siguiente a la última jornada abierta.
   */
  async exigirVigenciaPermitida(desde: string): Promise<void> {
    const hoy = this.hoy();
    if (desde < hoy) {
      throw new ErrorNegocio(422, 'VIGENCIA_PASADA', 'La vigencia no puede empezar en el pasado', [
        { campo: 'vigente_desde', mensaje: `Use ${hoy} o una fecha posterior` },
      ]);
    }
    const { ultima } = await this.unidad.bd
      .selectFrom('jornada')
      .select(sql<string | null>`to_char(max(fecha), 'YYYY-MM-DD')`.as('ultima'))
      .executeTakeFirstOrThrow();
    if (ultima && desde <= ultima) {
      const minima = sumarDias(ultima, 1);
      const cuando = minima === sumarDias(hoy, 1) ? 'mañana o después' : `el ${minima} o después`;
      throw new ErrorNegocio(
        422,
        'VIGENCIA_CON_JORNADA',
        `Ya se abrió la jornada del ${ultima}: el cambio debe empezar ${cuando}`,
        [{ campo: 'vigente_desde', mensaje: `Use ${minima} o una fecha posterior` }],
      );
    }
  }

  // Planes (RF-053) -----------------------------------------------------------------------------

  private consultaPlanes() {
    return this.unidad.bd
      .selectFrom('plan_tarifa')
      .select([
        'id',
        'nombre',
        'minutos',
        'valor',
        'activo',
        dia('vigente_desde').as('vigente_desde'),
        diaNulo('vigente_hasta').as('vigente_hasta'),
      ]);
  }

  private armarPlan(p: {
    id: number;
    nombre: string;
    minutos: number;
    valor: string;
    activo: boolean;
    vigente_desde: string;
    vigente_hasta: string | null;
  }): PlanRespuesta {
    return { ...p, vigente: p.activo && rige(p.vigente_desde, p.vigente_hasta, this.hoy()) };
  }

  async listarPlanes(c: ConsultaPlanes): Promise<PlanRespuesta[]> {
    let q = this.consultaPlanes().orderBy('minutos').orderBy('vigente_desde', 'desc');
    if (c.ver === 'vigentes') {
      q = q
        .where('activo', '=', true)
        .where((eb) =>
          eb.or([eb('vigente_hasta', 'is', null), eb('vigente_hasta', '>', comoFecha(this.hoy()))]),
        );
    }
    return (await q.execute()).map((p) => this.armarPlan(p));
  }

  private async obtenerPlan(id: number): Promise<PlanRespuesta> {
    const p = await this.consultaPlanes().where('id', '=', id).executeTakeFirst();
    if (!p) throw noEncontrado('El plan');
    return this.armarPlan(p);
  }

  /** Nueva vigencia de un plan: cierra la que rige en esa fecha para los mismos minutos. */
  async crearPlan(usuario: UsuarioSesion, e: PlanEntrada): Promise<PlanRespuesta> {
    await this.exigirVigenciaPermitida(e.vigente_desde);
    const hasta = await this.cerrarVigencia(
      'plan_tarifa',
      e.vigente_desde,
      sql<SqlBool>`minutos = ${e.minutos} AND activo`,
    );
    const { id } = await this.unidad.bd
      .insertInto('plan_tarifa')
      .values({ ...e, vigente_hasta: hasta, creado_por: usuario.id })
      .returning('id')
      .executeTakeFirstOrThrow();
    return this.obtenerPlan(id);
  }

  async inactivarPlan(id: number): Promise<PlanRespuesta> {
    const plan = await this.obtenerPlan(id);
    if (plan.vigente_hasta === null || plan.vigente_hasta > this.hoy()) {
      // Un plan que rige hoy o mañana puede estar congelado en una jornada: solo deja de ofrecerse.
      await this.unidad.bd
        .updateTable('plan_tarifa')
        .set({ activo: false })
        .where('id', '=', id)
        .execute();
    }
    return this.obtenerPlan(id);
  }

  /**
   * Cierra en `desde` la vigencia que lo cubre y devuelve dónde debe terminar la nueva: el inicio de
   * la siguiente vigencia ya programada, o `null`.
   */
  private async cerrarVigencia(
    tabla: 'plan_tarifa' | 'parametro' | 'tramo_pago_planillera',
    desde: string,
    filtro: Expression<SqlBool>,
  ): Promise<string | null> {
    const bd = this.unidad.bd;
    const siguiente = await bd
      .selectFrom(tabla)
      .select(sql<string | null>`to_char(min(vigente_desde), 'YYYY-MM-DD')`.as('desde'))
      .where('vigente_desde', '>', comoFecha(desde))
      .where(filtro)
      .executeTakeFirstOrThrow();
    await bd
      .updateTable(tabla)
      .set({ vigente_hasta: desde })
      .where('vigente_desde', '<', comoFecha(desde))
      .where((eb) =>
        eb.or([eb('vigente_hasta', 'is', null), eb('vigente_hasta', '>', comoFecha(desde))]),
      )
      .where(filtro)
      .execute();
    return siguiente.desde;
  }

  // Parámetros (RF-054) -------------------------------------------------------------------------

  private static valor(clave: string, texto: string): ParametroRespuesta['valor'] {
    return DECIMALES.has(clave) ? texto : (JSON.parse(texto) as ParametroRespuesta['valor']);
  }

  async listarParametros(): Promise<ParametrosRespuesta> {
    const hoy = this.hoy();
    const filas = await this.unidad.bd
      .selectFrom('parametro')
      .select([
        'id',
        'clave',
        sql<string>`valor::text`.as('valor'),
        'descripcion',
        dia('vigente_desde').as('vigente_desde'),
        diaNulo('vigente_hasta').as('vigente_hasta'),
      ])
      .orderBy('clave')
      .orderBy('vigente_desde', 'desc')
      .execute();
    const historial = filas.map((p) => ({
      ...p,
      valor: ConfiguracionService.valor(p.clave, p.valor),
      vigente: rige(p.vigente_desde, p.vigente_hasta, hoy),
    }));
    return { vigentes: historial.filter((p) => p.vigente), historial };
  }

  async crearParametro(usuario: UsuarioSesion, e: ParametroEntrada): Promise<ParametroRespuesta> {
    await this.exigirVigenciaPermitida(e.vigente_desde);
    const hasta = await this.cerrarVigencia(
      'parametro',
      e.vigente_desde,
      sql<SqlBool>`clave = ${e.clave}`,
    );
    // Montos y porcentajes se guardan como número JSON exacto (el texto decimal tal cual).
    const json = DECIMALES.has(e.clave) ? String(e.valor) : JSON.stringify(e.valor);
    const fila = await this.unidad.bd
      .insertInto('parametro')
      .values({
        clave: e.clave,
        valor: sql`${json}::jsonb`,
        vigente_desde: e.vigente_desde,
        vigente_hasta: hasta,
        creado_por: usuario.id,
      })
      .returning([
        'id',
        'clave',
        sql<string>`valor::text`.as('valor'),
        'descripcion',
        dia('vigente_desde').as('vigente_desde'),
        diaNulo('vigente_hasta').as('vigente_hasta'),
      ])
      .executeTakeFirstOrThrow();
    return {
      ...fila,
      valor: ConfiguracionService.valor(fila.clave, fila.valor),
      vigente: rige(fila.vigente_desde, fila.vigente_hasta, this.hoy()),
    };
  }

  // Tramos de la planillera (RF-055) ------------------------------------------------------------

  async listarTramos(): Promise<TramosRespuesta> {
    const hoy = this.hoy();
    const filas = await this.unidad.bd
      .selectFrom('tramo_pago_planillera')
      .select([
        'minutos_desde',
        'minutos_hasta',
        'valor',
        dia('vigente_desde').as('vigente_desde'),
        diaNulo('vigente_hasta').as('vigente_hasta'),
      ])
      .orderBy('vigente_desde', 'desc')
      .orderBy('minutos_desde')
      .execute();
    const juegos: JuegoTramos[] = [];
    for (const t of filas) {
      let juego = juegos.find(
        (j) => j.vigente_desde === t.vigente_desde && j.vigente_hasta === t.vigente_hasta,
      );
      if (!juego) {
        juego = {
          vigente_desde: t.vigente_desde,
          vigente_hasta: t.vigente_hasta,
          vigente: rige(t.vigente_desde, t.vigente_hasta, hoy),
          tramos: [],
        };
        juegos.push(juego);
      }
      juego.tramos.push({ desde: t.minutos_desde, hasta: t.minutos_hasta, valor: t.valor });
    }
    return { juegos };
  }

  /** Un juego completo reemplaza al que rige desde su fecha (cierra todos sus tramos). */
  async crearTramos(e: TramosEntrada): Promise<TramosRespuesta> {
    await this.exigirVigenciaPermitida(e.vigente_desde);
    const hasta = await this.cerrarVigencia(
      'tramo_pago_planillera',
      e.vigente_desde,
      sql<SqlBool>`true`,
    );
    await this.unidad.bd
      .insertInto('tramo_pago_planillera')
      .values(
        e.tramos.map((t) => ({
          minutos_desde: t.desde,
          minutos_hasta: t.hasta,
          valor: t.valor,
          vigente_desde: e.vigente_desde,
          vigente_hasta: hasta,
        })),
      )
      .execute();
    return this.listarTramos();
  }
}
