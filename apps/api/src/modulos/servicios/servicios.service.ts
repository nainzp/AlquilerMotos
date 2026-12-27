// T091 · Venta, consultas y cambios antes de la salida (RF-010, RF-011, RF-015, RF-016).
import { Inject, Injectable } from '@nestjs/common';
import { valorContratado } from '@malibu/dominio';
import { llevaMenor } from '@malibu/contratos';
import type {
  AmpliacionServicio,
  ServicioCambios,
  ServicioEntradaValida,
  ServicioRespuesta,
} from '@malibu/contratos';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { exigirAlcance } from '../../comun/alcance.js';
import { ErrorNegocio } from '../../comun/errores.js';
import { fechaLocal } from '../../comun/fecha.js';
import type { Alcance } from '../../comun/permisos.js';
import { pesos } from '../../comun/pesos.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { CONFIG, type Configuracion } from '../../config.js';
import {
  exigirAbierta,
  jornadaActual,
  jornadaPorId,
  type JornadaVigente,
} from '../jornadas/jornada-actual.js';
import { EventosOperacion } from './eventos.service.js';
import { ServiciosLectura, restar, saldoDron } from './lectura.service.js';
import {
  centavos,
  dispositivoRegistrado,
  ESTADO_INVALIDO,
  exigirMotoDisponible,
  exigirEnTurno,
  exigirVersion,
  propiedad,
  VERSION_DESACTUALIZADA,
} from './reglas.js';
import { clienteDelContrato, crearContrato } from '../contrato/crear-contrato.js';
import { registrarDronDelAlquiler } from '../dron/dron-alquiler.js';
import { CambiosLiquidacion } from '../liquidacion/cambios.service.js';

/** Valores contratados con el plan y los parámetros congelados en el snapshot de la jornada (RN-01). */
export function calcularContratado(
  j: JornadaVigente,
  planId: number,
  adicionales: number,
  valorMinuto?: string,
) {
  const plan = j.snapshot.planes.find((p) => p.id === planId);
  if (!plan)
    throw new ErrorNegocio(
      422,
      'PLAN_NO_VIGENTE',
      'El plan no está activo ni vigente en la jornada',
    );
  const minuto = valorMinuto ?? j.snapshot.parametros['tarifa.valor_minuto'];
  const r = valorContratado({
    plan: { minutos: plan.minutos, valor: plan.valor },
    minutosAdicionales: adicionales,
    params: {
      valorMinuto: minuto,
      repiteBloque60: j.snapshot.parametros['tarifa.repite_bloque_60'],
    },
  });
  return { plan, minuto, ...r };
}

/** Saldo a favor del cliente: queda la devolución como novedad (RF-016, D-4). */
export async function novedadDevolucion(
  bd: UnidadDeTrabajo['bd'],
  d: {
    jornadaId: string;
    motoId: string | null;
    servicioId: string;
    usuarioId: string;
    descripcion: string;
  },
): Promise<void> {
  const tipo = await bd
    .selectFrom('tipo_novedad')
    .select('id')
    .where('codigo', '=', 'devolucion')
    .executeTakeFirst();
  if (!tipo)
    throw new ErrorNegocio(
      422,
      'TIPO_NOVEDAD_INEXISTENTE',
      'Falta el tipo de novedad «devolucion»',
    );
  await bd
    .insertInto('novedad')
    .values({
      id: crypto.randomUUID(),
      jornada_id: d.jornadaId,
      tipo_novedad_id: tipo.id,
      moto_id: d.motoId,
      servicio_id: d.servicioId,
      descripcion: d.descripcion.slice(0, 1000),
      reportado_por: d.usuarioId,
    })
    .execute();
}

@Injectable()
export class ServiciosService {
  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly lectura: ServiciosLectura,
    private readonly eventos: EventosOperacion,
    private readonly cambios: CambiosLiquidacion,
    @Inject(CONFIG) private readonly config: Configuracion,
  ) {}

  /** Crea el servicio; si el identificador ya existe (reenvío), devuelve el existente. */
  async crear(
    usuario: UsuarioSesion,
    e: ServicioEntradaValida,
    dispositivoId: string | null,
  ): Promise<{ servicio: ServicioRespuesta; creado: boolean }> {
    const bd = this.unidad.bd;
    const previo = await bd
      .selectFrom('servicio')
      .select(['id', 'motorista_id', 'vendedor_id', 'creado_por'])
      .where('id', '=', e.id)
      .executeTakeFirst();
    if (previo) {
      if (usuario.rol === 'vendedor' || usuario.rol === 'motorista') {
        exigirAlcance(usuario, 'propio', {
          empleadoIds: [previo.motorista_id, previo.vendedor_id].filter((x): x is string => !!x),
          usuarioId: previo.creado_por,
        });
      }
      return { servicio: await this.lectura.obtener(e.id), creado: false };
    }

    const j = await jornadaActual(bd, fechaLocal(this.config.TZ_NEGOCIO));
    exigirAbierta(j);
    // La moto se elige al salir (27-dic-2026); la aceptan aún las ventas que ya estaban en cola en un celular.
    if (e.moto_id) await exigirMotoDisponible(bd, j.id, e.moto_id);
    const c = calcularContratado(j, e.plan_tarifa_id, e.minutos_adicionales);
    if (e.motorista_id) await exigirEnTurno(bd, j.id, e.motorista_id);
    const conMenor = !!e.contrato && llevaMenor(e.contrato.acompanantes);
    const motoristaMenorId = conMenor ? (e.contrato?.motorista_menor_id ?? null) : null;
    if (motoristaMenorId) await exigirEnTurno(bd, j.id, motoristaMenorId);
    let vendedorId: string | null = e.vendedor_id ?? null;
    if (usuario.rol === 'vendedor') vendedorId = usuario.empleadoId;
    else if (vendedorId) {
      const v = await bd
        .selectFrom('empleado')
        .select('id')
        .where('id', '=', vendedorId)
        .where('cargo', '=', 'vendedor')
        .where('activo', '=', true)
        .executeTakeFirst();
      if (!v)
        throw new ErrorNegocio(422, 'VENDEDOR_INVALIDO', 'El vendedor no existe o no está activo');
    }

    if (!e.contrato && j.snapshot.parametros['contrato.obligatorio'] === true) {
      throw new ErrorNegocio(
        422,
        'CONTRATO_REQUERIDO',
        'La venta exige el contrato firmado por el cliente',
        [{ campo: 'contrato', mensaje: 'Diligencie y firme el contrato' }],
      );
    }
    const cliente = e.contrato
      ? clienteDelContrato(e.contrato)
      : {
          cliente_nombre: e.cliente_nombre ?? null,
          cliente_telefono: e.cliente_telefono ?? null,
          personas: e.personas,
        };
    const dispositivo = await dispositivoRegistrado(bd, dispositivoId);

    await bd
      .insertInto('servicio')
      .values({
        id: e.id,
        jornada_id: j.id,
        moto_id: e.moto_id ?? null,
        es_reserva: e.es_reserva,
        con_menor: conMenor,
        motorista_menor_id: motoristaMenorId,
        plan_tarifa_id: c.plan.id,
        minutos_adicionales: e.minutos_adicionales,
        minutos_contratados: c.minutosContratados,
        valor_plan: c.valorPlan,
        valor_minuto: c.minuto,
        valor_adicional: c.valorAdicional,
        motorista_id: e.motorista_id ?? null,
        vendedor_id: vendedorId,
        ...cliente,
        dispositivo_id: dispositivo,
        creado_por: usuario.id,
        actualizado_por: usuario.id,
      })
      .execute();
    if (e.contrato) {
      await crearContrato(bd, e.contrato, {
        servicioId: e.id,
        jornadaId: j.id,
        motoId: e.moto_id ?? null,
        minutos: c.minutosContratados,
        valor: c.valorContratado,
        usuarioId: usuario.id,
        dispositivoId: dispositivo,
      });
      if (e.contrato.usa_dron) {
        await registrarDronDelAlquiler(bd, j, {
          servicioId: e.id,
          valor: e.contrato.valor_dron,
          usuarioId: usuario.id,
        });
      }
    }
    await this.cambios.registrar(j.id);
    await this.eventos.servicio(e.id, true);
    await this.eventos.moto(j.id, e.moto_id ?? null);
    return { servicio: await this.lectura.obtener(e.id), creado: true };
  }

  /**
   * El cliente quiere más tiempo antes de devolver la moto (por ejemplo, otros 15 minutos): se suma a lo
   * contratado, también con la moto en el agua. El valor se recalcula con la tarifa de la venta y queda saldo por
   * cobrar. Con la llegada registrada, el contrato está cerrado: otra vuelta es otra venta.
   */
  async ampliar(
    usuario: UsuarioSesion,
    alcance: Alcance | undefined,
    id: string,
    a: AmpliacionServicio,
  ): Promise<ServicioRespuesta> {
    const bd = this.unidad.bd;
    const f = await this.lectura.fila(id);
    exigirAlcance(usuario, alcance, propiedad(f));
    exigirVersion(f, a.version);
    if (f.estado !== 'vendido' && f.estado !== 'pagado' && f.estado !== 'en_agua') {
      throw ESTADO_INVALIDO(
        'El tiempo se amplía antes de registrar la llegada; después, registre otro alquiler',
      );
    }
    if (a.minutos_adicionales <= f.minutos_adicionales) {
      throw new ErrorNegocio(
        422,
        'AMPLIACION_INVALIDA',
        'La ampliación debe sumar minutos a los contratados',
        [{ campo: 'minutos_adicionales', mensaje: `Más de ${f.minutos_adicionales}` }],
      );
    }
    const j = await jornadaPorId(bd, f.jornada_id);
    exigirAbierta(j);
    const r = calcularContratado(j, f.plan_id, a.minutos_adicionales, f.valor_minuto);
    const hecho = await bd
      .updateTable('servicio')
      .set((eb) => ({
        minutos_adicionales: a.minutos_adicionales,
        minutos_contratados: r.minutosContratados,
        valor_adicional: r.valorAdicional,
        version: eb('version', '+', 1),
        actualizado_por: usuario.id,
      }))
      .where('id', '=', id)
      .where('version', '=', a.version)
      .executeTakeFirst();
    if (hecho.numUpdatedRows === 0n) throw VERSION_DESACTUALIZADA();
    // Pagado y sin salir: la ampliación deja saldo, así que vuelve a «vendido» como en RF-016.
    const saldo = (await this.lectura.obtener(id)).saldo;
    if (f.estado === 'pagado' && centavos(saldo) > 0n) {
      await bd.updateTable('servicio').set({ estado: 'vendido' }).where('id', '=', id).execute();
    }
    await this.cambios.registrar(j.id);
    await this.eventos.servicio(id);
    await this.eventos.moto(j.id, f.moto_id);
    return this.lectura.obtener(id);
  }

  async actualizar(
    usuario: UsuarioSesion,
    alcance: Alcance | undefined,
    id: string,
    c: ServicioCambios,
  ): Promise<ServicioRespuesta> {
    const bd = this.unidad.bd;
    const f = await this.lectura.fila(id);
    exigirAlcance(usuario, alcance, propiedad(f));
    exigirVersion(f, c.version);
    if (f.estado !== 'vendido' && f.estado !== 'pagado') {
      throw ESTADO_INVALIDO('Solo se modifica un servicio vendido o pagado, antes de la salida');
    }
    const j = await jornadaPorId(bd, f.jornada_id);
    exigirAbierta(j);
    const motoId = c.moto_id ?? f.moto_id;
    if (motoId && motoId !== f.moto_id) await exigirMotoDisponible(bd, j.id, motoId);
    const motoristaId = c.motorista_id ?? f.motorista_id;
    if (c.motorista_id) await exigirEnTurno(bd, j.id, c.motorista_id);
    const r = calcularContratado(
      j,
      c.plan_tarifa_id ?? f.plan_id,
      c.minutos_adicionales ?? f.minutos_adicionales,
      f.valor_minuto,
    );
    const total = restar(
      restar(r.valorContratado, restar('0.00', f.valor_exceso)),
      restar('0.00', f.valor_ajuste),
    );
    const saldo = restar(total, f.pagado);
    const estado =
      centavos(saldo) > 0n || centavos(saldoDron(f)) > 0n ? ('vendido' as const) : 'pagado';

    const hecho = await bd
      .updateTable('servicio')
      .set((eb) => ({
        moto_id: motoId,
        plan_tarifa_id: r.plan.id,
        minutos_adicionales: c.minutos_adicionales ?? f.minutos_adicionales,
        minutos_contratados: r.minutosContratados,
        valor_plan: r.valorPlan,
        valor_adicional: r.valorAdicional,
        motorista_id: motoristaId,
        estado,
        version: eb('version', '+', 1),
        actualizado_por: usuario.id,
      }))
      .where('id', '=', id)
      .where('version', '=', c.version)
      .executeTakeFirst();
    if (hecho.numUpdatedRows === 0n) throw VERSION_DESACTUALIZADA();
    if (centavos(saldo) < 0n) {
      await novedadDevolucion(bd, {
        jornadaId: j.id,
        motoId,
        servicioId: id,
        usuarioId: usuario.id,
        descripcion: `Saldo a favor del cliente por ${pesos(restar('0.00', saldo))} tras cambiar el servicio`,
      });
    }
    await this.cambios.registrar(j.id);
    await this.eventos.servicio(id);
    await this.eventos.moto(j.id, f.moto_id);
    if (motoId !== f.moto_id) await this.eventos.moto(j.id, motoId);
    return this.lectura.obtener(id);
  }
}
