// T110 · Dron (RF-030, RN-10, RN-18): lo producido con sus pagos en la misma transacción; el porcentaje
// de la empresa y el recaudo en caja salen del snapshot de la jornada. Con recaudo en caja, los pagos
// suman lo producido; sin él, solo lo que el operador entrega a la empresa (EMPRESA_DRON).
import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type {
  ConsultaDron,
  ListadoDron,
  RegistroDronEntrada,
  RegistroDronRespuesta,
} from '@malibu/contratos';
import { Decimal, aTexto, liquidarDron, recargoDe } from '@malibu/dominio';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { ErrorNegocio } from '../../comun/errores.js';
import { fechaLocal } from '../../comun/fecha.js';
import { desplazamiento, iso, noEncontrado } from '../../comun/listados.js';
import { pesos } from '../../comun/pesos.js';
import { YA_ANULADO, exigirAdjuntos, exigirAnulable, exigirMedio } from '../../comun/registros.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { CONFIG, type Configuracion } from '../../config.js';
import { exigirAbierta, jornadaActual } from '../jornadas/jornada-actual.js';
import { EventosOperacion } from '../servicios/eventos.service.js';
import { ServiciosLectura } from '../servicios/lectura.service.js';
import { centavos, dispositivoRegistrado } from '../servicios/reglas.js';
import { CambiosLiquidacion } from '../liquidacion/cambios.service.js';

type Bd = UnidadDeTrabajo['bd'];

function consultaRegistros(bd: Bd) {
  return bd
    .selectFrom('registro_dron as r')
    .leftJoin('usuario as uc', 'uc.id', 'r.creado_por')
    .leftJoin('servicio as s', 's.id', 'r.servicio_id')
    .leftJoin('moto as m', 'm.id', 's.moto_id')
    .select([
      'r.id',
      'r.jornada_id',
      'r.operador_nombre',
      'r.descripcion',
      'r.valor_producido',
      'r.pct_empresa',
      'r.valor_empresa',
      'r.valor_operador',
      'r.recaudo_en_caja',
      'r.anulado',
      'r.anulado_motivo',
      'r.creado_en',
      'r.creado_por',
      'uc.nombre_completo as creado_nombre',
      'r.servicio_id',
      's.cliente_nombre',
      sql<string | null>`m.nombre::text`.as('moto_nombre'),
    ]);
}

const texto = (v: string | null) => aTexto(new Decimal(v ?? 0));

@Injectable()
export class DronService {
  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly lectura: ServiciosLectura,
    private readonly eventos: EventosOperacion,
    private readonly cambios: CambiosLiquidacion,
    @Inject(CONFIG) private readonly config: Configuracion,
  ) {}

  private hoy(): string {
    return fechaLocal(this.config.TZ_NEGOCIO);
  }

  private async armar(
    filas: Awaited<ReturnType<ReturnType<typeof consultaRegistros>['execute']>>,
  ): Promise<RegistroDronRespuesta[]> {
    const pagos = await this.lectura.pagosDeDron(filas.map((f) => f.id));
    return filas.map((f) => ({
      id: f.id,
      jornada_id: f.jornada_id,
      operador_nombre: f.operador_nombre,
      descripcion: f.descripcion,
      valor_producido: texto(f.valor_producido),
      pct_empresa: texto(f.pct_empresa),
      valor_empresa: texto(f.valor_empresa),
      valor_operador: texto(f.valor_operador),
      recaudo_en_caja: f.recaudo_en_caja,
      servicio: f.servicio_id
        ? { id: f.servicio_id, cliente: f.cliente_nombre, moto: f.moto_nombre }
        : null,
      pagos: pagos.filter((p) => p.registro_dron_id === f.id),
      anulado: f.anulado,
      anulado_motivo: f.anulado_motivo,
      creado_en: iso(f.creado_en)!,
      creado_por: { id: f.creado_por, nombre: f.creado_nombre },
    }));
  }

  async obtener(id: string): Promise<RegistroDronRespuesta> {
    const f = await consultaRegistros(this.unidad.bd).where('r.id', '=', id).executeTakeFirst();
    if (!f) throw noEncontrado('El registro del dron');
    const [r] = await this.armar([f]);
    return r!;
  }

  /** Registra lo producido y sus pagos; si el identificador ya existe (reenvío), lo devuelve. */
  async crear(
    usuario: UsuarioSesion,
    e: RegistroDronEntrada,
    dispositivoId: string | null,
  ): Promise<{ registro: RegistroDronRespuesta; creado: boolean }> {
    const bd = this.unidad.bd;
    if (e.id) {
      const previo = await bd
        .selectFrom('registro_dron')
        .select('id')
        .where('id', '=', e.id)
        .executeTakeFirst();
      if (previo) return { registro: await this.obtener(e.id), creado: false };
    }
    const j = await jornadaActual(bd, this.hoy());
    exigirAbierta(j);
    const pct = j.snapshot.parametros['dron.porcentaje_empresa'];
    const recaudo = j.snapshot.parametros['dron.recaudo_en_caja'];
    const { empresa } = liquidarDron({ valorProducido: e.valor_producido, pctEmpresa: pct });
    const objetivo = recaudo ? new Decimal(e.valor_producido) : new Decimal(empresa);
    const suma = e.pagos.reduce((t, p) => t.plus(p.valor), new Decimal(0));
    if (!suma.equals(objetivo)) {
      throw new ErrorNegocio(
        422,
        'PAGOS_NO_CUADRAN',
        recaudo
          ? `Los pagos suman ${pesos(aTexto(suma))} y deben sumar lo producido, ${pesos(aTexto(objetivo))}`
          : `Los pagos suman ${pesos(aTexto(suma))} y deben sumar lo que corresponde a la empresa, ${pesos(aTexto(objetivo))}`,
        [{ campo: 'pagos', mensaje: `Total esperado: ${pesos(aTexto(objetivo))}` }],
      );
    }
    const pctRecargo = new Map<number, string>();
    for (const [i, p] of e.pagos.entries()) {
      const medio = await exigirMedio(bd, p.medio_pago_id);
      pctRecargo.set(p.medio_pago_id, medio.recargo_pct);
      if (medio.requiere_referencia && !p.referencia) {
        throw new ErrorNegocio(
          422,
          'REFERENCIA_REQUERIDA',
          `El pago en ${medio.nombre} exige la referencia`,
          [{ campo: `pagos.${i}.referencia`, mensaje: 'Referencia de 4 a 60 caracteres' }],
        );
      }
    }
    await exigirAdjuntos(
      bd,
      e.pagos.map((p) => p.comprobante_id),
      'comprobante_pago',
    );

    const id = e.id ?? randomUUID();
    await bd
      .insertInto('registro_dron')
      .values({
        id,
        jornada_id: j.id,
        operador_nombre: e.operador_nombre,
        descripcion: e.descripcion ?? null,
        valor_producido: e.valor_producido,
        pct_empresa: pct,
        recaudo_en_caja: recaudo,
        creado_por: usuario.id,
      })
      .execute();
    const dispositivo = await dispositivoRegistrado(bd, dispositivoId);
    if (e.pagos.length > 0) {
      await bd
        .insertInto('pago')
        .values(
          e.pagos.map((p) => ({
            id: p.id,
            jornada_id: j.id,
            registro_dron_id: id,
            concepto: 'dron' as const,
            medio_pago_id: p.medio_pago_id,
            valor: p.valor,
            recargo_pct: pctRecargo.get(p.medio_pago_id)!,
            recargo: recargoDe({ valor: p.valor, pct: pctRecargo.get(p.medio_pago_id)! }).recargo,
            referencia: p.referencia ?? null,
            comprobante_id: p.comprobante_id ?? null,
            dispositivo_id: dispositivo,
            registrado_por: usuario.id,
          })),
        )
        .execute();
    }
    await this.cambios.registrar(j.id);
    await this.eventos.caja(j.id);
    return { registro: await this.obtener(id), creado: true };
  }

  async listar(c: ConsultaDron): Promise<ListadoDron> {
    const bd = this.unidad.bd;
    let q = consultaRegistros(bd);
    if (c.jornada_id) q = q.where('r.jornada_id', '=', c.jornada_id);
    const [filas, total, kpis] = await Promise.all([
      q
        .orderBy('r.creado_en', 'desc')
        .limit(c.tamano)
        .offset(desplazamiento(c.pagina, c.tamano))
        .execute(),
      q
        .clearSelect()
        .select((eb) => eb.fn.countAll<string>().as('n'))
        .executeTakeFirstOrThrow(),
      q
        .clearSelect()
        .select([
          sql<string>`coalesce(sum(r.valor_producido) FILTER (WHERE NOT r.anulado), 0)::text`.as(
            'producido',
          ),
          sql<string>`coalesce(sum(r.valor_empresa) FILTER (WHERE NOT r.anulado), 0)::text`.as(
            'empresa',
          ),
          sql<string>`coalesce(sum(r.valor_operador) FILTER (WHERE NOT r.anulado), 0)::text`.as(
            'operador',
          ),
        ])
        .executeTakeFirstOrThrow(),
    ]);
    return {
      datos: await this.armar(filas),
      total: Number(total.n),
      pagina: c.pagina,
      tamano: c.tamano,
      kpis: {
        producido: texto(kpis.producido),
        empresa: texto(kpis.empresa),
        operador: texto(kpis.operador),
      },
    };
  }

  /** RN-18: el ADM, o el JP si el registro es del día y lo creó otro. Anula también sus pagos. */
  async anular(usuario: UsuarioSesion, id: string, motivo: string): Promise<RegistroDronRespuesta> {
    const bd = this.unidad.bd;
    const r = await bd
      .selectFrom('registro_dron as r')
      .innerJoin('jornada as j', 'j.id', 'r.jornada_id')
      .select([
        'r.id',
        'r.jornada_id',
        'r.anulado',
        'r.creado_por',
        'r.servicio_id',
        sql<string>`to_char(j.fecha, 'YYYY-MM-DD')`.as('fecha'),
      ])
      .where('r.id', '=', id)
      .forUpdate('r')
      .executeTakeFirst();
    if (!r) throw noEncontrado('El registro del dron');
    exigirAnulable(
      usuario,
      'M13',
      { registradoPor: r.creado_por, fechaJornada: r.fecha },
      this.hoy(),
    );
    if (r.anulado) throw YA_ANULADO('El registro del dron');
    const ahora = new Date();
    await bd
      .updateTable('pago')
      .set({ anulado: true, anulado_motivo: motivo, anulado_por: usuario.id, anulado_en: ahora })
      .where('registro_dron_id', '=', id)
      .where('anulado', '=', false)
      .execute();
    await bd
      .updateTable('registro_dron')
      .set({ anulado: true, anulado_motivo: motivo, anulado_por: usuario.id, anulado_en: ahora })
      .where('id', '=', id)
      .execute();
    if (r.servicio_id) {
      // Sin el dron, un alquiler que solo debía esa parte queda pagado.
      const s = await this.lectura.fila(r.servicio_id);
      const alDia = centavos(this.lectura.saldoDe(s)) <= 0n;
      await bd
        .updateTable('servicio')
        .set((eb) => ({
          estado: s.estado === 'vendido' && alDia ? 'pagado' : s.estado,
          version: eb('version', '+', 1),
          actualizado_por: usuario.id,
        }))
        .where('id', '=', s.id)
        .execute();
      await this.eventos.servicio(s.id);
    }
    await this.cambios.registrar(r.jornada_id);
    await this.eventos.caja(r.jornada_id);
    return this.obtener(id);
  }
}
