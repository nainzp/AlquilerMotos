// T108 · Gastos de playa (RF-026, RN-18): almuerzo y otros gastos por moto entran en la liquidación;
// con medio de pago, el gasto es un egreso que baja el esperado de caja de ese medio.
import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { ConsultaGastos, GastoEntrada, GastoRespuesta, Paginado } from '@malibu/contratos';
import { Decimal, aTexto } from '@malibu/dominio';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { SIN_VINCULO } from '../../comun/alcance.js';
import { ErrorNegocio } from '../../comun/errores.js';
import { fechaLocal } from '../../comun/fecha.js';
import { desplazamiento, iso, noEncontrado } from '../../comun/listados.js';
import type { Alcance } from '../../comun/permisos.js';
import { YA_ANULADO, exigirAdjuntos, exigirAnulable, exigirMedio } from '../../comun/registros.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { CONFIG, type Configuracion } from '../../config.js';
import { jornadaActual } from '../jornadas/jornada-actual.js';
import { EventosOperacion } from '../servicios/eventos.service.js';
import { dispositivoRegistrado } from '../servicios/reglas.js';
import { CambiosLiquidacion } from '../liquidacion/cambios.service.js';

type Bd = UnidadDeTrabajo['bd'];

function consultaGastos(bd: Bd) {
  return bd
    .selectFrom('gasto as g')
    .innerJoin('tipo_gasto as tg', 'tg.id', 'g.tipo_gasto_id')
    .leftJoin('moto as m', 'm.id', 'g.moto_id')
    .leftJoin('medio_pago as mp', 'mp.id', 'g.medio_pago_id')
    .leftJoin('usuario as ur', 'ur.id', 'g.registrado_por')
    .select([
      'g.id',
      'g.jornada_id',
      'tg.id as tipo_id',
      'tg.codigo as tipo_codigo',
      'tg.nombre as tipo_nombre',
      'tg.columna_liquidacion',
      'm.id as moto_id',
      'm.nombre as moto_nombre',
      'g.valor',
      'g.descripcion',
      'mp.id as medio_id',
      'mp.nombre as medio_nombre',
      'g.soporte_id',
      'g.anulado',
      'g.anulado_motivo',
      'g.registrado_en',
      'g.registrado_por',
      'ur.nombre_completo as registrado_nombre',
    ]);
}

type FilaGasto = Awaited<ReturnType<ReturnType<typeof consultaGastos>['execute']>>[number];

function armarGasto(f: FilaGasto): GastoRespuesta {
  return {
    id: f.id,
    jornada_id: f.jornada_id,
    tipo: {
      id: f.tipo_id,
      codigo: f.tipo_codigo,
      nombre: f.tipo_nombre,
      columna_liquidacion: f.columna_liquidacion as 'otros_playa' | 'almuerzo' | null,
    },
    moto: f.moto_id ? { id: f.moto_id, nombre: f.moto_nombre! } : null,
    valor: aTexto(new Decimal(f.valor)),
    descripcion: f.descripcion,
    medio_pago: f.medio_id !== null ? { id: f.medio_id, nombre: f.medio_nombre! } : null,
    soporte_id: f.soporte_id,
    anulado: f.anulado,
    anulado_motivo: f.anulado_motivo,
    registrado_en: iso(f.registrado_en)!,
    registrado_por: { id: f.registrado_por, nombre: f.registrado_nombre },
  };
}

@Injectable()
export class GastosService {
  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly eventos: EventosOperacion,
    private readonly cambios: CambiosLiquidacion,
    @Inject(CONFIG) private readonly config: Configuracion,
  ) {}

  private hoy(): string {
    return fechaLocal(this.config.TZ_NEGOCIO);
  }

  async obtener(id: string): Promise<GastoRespuesta> {
    const f = await consultaGastos(this.unidad.bd).where('g.id', '=', id).executeTakeFirst();
    if (!f) throw noEncontrado('El gasto');
    return armarGasto(f);
  }

  /** Registra el gasto; si el identificador ya existe (reenvío), devuelve el existente. */
  async crear(
    usuario: UsuarioSesion,
    e: GastoEntrada,
    dispositivoId: string | null,
  ): Promise<{ gasto: GastoRespuesta; creado: boolean }> {
    const bd = this.unidad.bd;
    const previo = await bd
      .selectFrom('gasto')
      .select('id')
      .where('id', '=', e.id)
      .executeTakeFirst();
    if (previo) return { gasto: await this.obtener(e.id), creado: false };

    const j = await jornadaActual(bd, this.hoy());
    // Fase 7: un gasto que aparece al contar la caja se registra también durante el cierre; si ya
    // había firmas, la base de datos las deja sin efecto (RF-043).
    if (j.estado === 'cerrada') {
      throw new ErrorNegocio(409, 'JORNADA_CERRADA', 'La jornada está cerrada: use la reapertura');
    }
    const tipo = await bd
      .selectFrom('tipo_gasto')
      .select(['id', 'nombre', 'columna_liquidacion', 'activo'])
      .where('id', '=', e.tipo_gasto_id)
      .executeTakeFirst();
    if (!tipo || !tipo.activo) {
      throw new ErrorNegocio(422, 'TIPO_INVALIDO', 'El tipo de gasto no existe o no está activo');
    }
    if (tipo.columna_liquidacion && !e.moto_id) {
      throw new ErrorNegocio(
        422,
        'GASTO_REQUIERE_MOTO',
        `«${tipo.nombre}» entra en la liquidación: indique la moto`,
        [{ campo: 'moto_id', mensaje: 'Seleccione la moto' }],
      );
    }
    if (e.moto_id) {
      const jm = await bd
        .selectFrom('jornada_moto')
        .select('id')
        .where('jornada_id', '=', j.id)
        .where('moto_id', '=', e.moto_id)
        .executeTakeFirst();
      if (!jm) {
        throw new ErrorNegocio(422, 'MOTO_NO_EN_JORNADA', 'La moto no está en la jornada de hoy');
      }
    }
    if (e.medio_pago_id) await exigirMedio(bd, e.medio_pago_id);
    await exigirAdjuntos(bd, [e.soporte_id], 'soporte_gasto');
    await bd
      .insertInto('gasto')
      .values({
        id: e.id,
        jornada_id: j.id,
        tipo_gasto_id: tipo.id,
        moto_id: e.moto_id ?? null,
        valor: e.valor,
        descripcion: e.descripcion,
        medio_pago_id: e.medio_pago_id ?? null,
        soporte_id: e.soporte_id ?? null,
        dispositivo_id: await dispositivoRegistrado(bd, dispositivoId),
        registrado_por: usuario.id,
      })
      .execute();
    await this.cambios.registrar(j.id);
    if (e.medio_pago_id) await this.eventos.caja(j.id);
    return { gasto: await this.obtener(e.id), creado: true };
  }

  async listar(
    usuario: UsuarioSesion,
    alcance: Alcance | undefined,
    c: ConsultaGastos,
  ): Promise<Paginado<GastoRespuesta>> {
    let q = consultaGastos(this.unidad.bd);
    if (alcance === 'propio') {
      q =
        usuario.rol === 'dueno'
          ? q.where('m.dueno_id', '=', usuario.duenoId ?? SIN_VINCULO)
          : q.where('g.registrado_por', '=', usuario.id);
    }
    if (c.jornada_id) q = q.where('g.jornada_id', '=', c.jornada_id);
    if (c.moto_id) q = q.where('g.moto_id', '=', c.moto_id);
    const [filas, total] = await Promise.all([
      q
        .orderBy('g.registrado_en', 'desc')
        .limit(c.tamano)
        .offset(desplazamiento(c.pagina, c.tamano))
        .execute(),
      q
        .clearSelect()
        .select((eb) => eb.fn.countAll<string>().as('n'))
        .executeTakeFirstOrThrow(),
    ]);
    return {
      datos: filas.map(armarGasto),
      total: Number(total.n),
      pagina: c.pagina,
      tamano: c.tamano,
    };
  }

  async anular(usuario: UsuarioSesion, id: string, motivo: string): Promise<GastoRespuesta> {
    const bd = this.unidad.bd;
    const g = await bd
      .selectFrom('gasto as g')
      .innerJoin('jornada as j', 'j.id', 'g.jornada_id')
      .select([
        'g.id',
        'g.jornada_id',
        'g.anulado',
        'g.medio_pago_id',
        'g.registrado_por',
        sql<string>`to_char(j.fecha, 'YYYY-MM-DD')`.as('fecha'),
      ])
      .where('g.id', '=', id)
      .forUpdate('g')
      .executeTakeFirst();
    if (!g) throw noEncontrado('El gasto');
    exigirAnulable(
      usuario,
      'M11',
      { registradoPor: g.registrado_por, fechaJornada: g.fecha },
      this.hoy(),
    );
    if (g.anulado) throw YA_ANULADO('El gasto');
    await bd
      .updateTable('gasto')
      .set({
        anulado: true,
        anulado_motivo: motivo,
        anulado_por: usuario.id,
        anulado_en: new Date(),
      })
      .where('id', '=', id)
      .execute();
    await this.cambios.registrar(g.jornada_id);
    if (g.medio_pago_id) await this.eventos.caja(g.jornada_id);
    return this.obtener(id);
  }
}
