// T133 · Caja (RF-039 a RF-041, RN-13 a RN-15): esperado en vivo por medio de pago, arqueo con lo
// contado y los soportes, novedades de descuadre y control del resumen final. El arqueo se guarda
// aunque haya descuadres (para no perder lo contado); lo que no deja avanzar es la verificación del
// cierre (RF-042), que exige la novedad de cada descuadre y el arqueo completo antes de conciliar.
import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { ArqueoEntrada, CajaJornada, EstadoCaja, MedioCaja } from '@malibu/contratos';
import { Decimal, aTexto, liquidarDron } from '@malibu/dominio';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { ErrorNegocio } from '../../comun/errores.js';
import { exigirAdjuntos } from '../../comun/registros.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { CONFIG, type Configuracion } from '../../config.js';
import { jornadaPorId } from '../jornadas/jornada-actual.js';
import { CambiosLiquidacion } from '../liquidacion/cambios.service.js';
import { CargadorLiquidacion } from '../liquidacion/cargador.service.js';
import { EventosOperacion } from '../servicios/eventos.service.js';
import {
  type CajaLeida,
  arqueoCompleto,
  hayDescuadre,
  leerCaja,
  serviciosConSaldo,
  totalRecargos,
} from './lectura-caja.js';

const cero = new Decimal(0);

/** Estado de la caja según RN-14. */
export function estadoCaja(c: CajaLeida, tolerancia: Decimal): EstadoCaja {
  if (!c.cierreId) return 'sin_arqueo';
  if (!arqueoCompleto(c)) return 'incompleta';
  const descuadres = c.medios.filter((m) => hayDescuadre(m, tolerancia));
  if (descuadres.length === 0) return 'cuadrada';
  if (descuadres.some((m) => !m.novedad)) return 'descuadre_sin_novedad';
  if (descuadres.some((m) => m.novedad!.estado !== 'aprobada')) return 'novedad_por_aprobar';
  return 'conciliada_con_novedades';
}

export function toleranciaDe(snapshot: { parametros: Record<string, unknown> }): Decimal {
  return new Decimal(String(snapshot.parametros['caja.tolerancia'] ?? '0'));
}

@Injectable()
export class CajaService {
  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly cargador: CargadorLiquidacion,
    private readonly cambios: CambiosLiquidacion,
    private readonly eventos: EventosOperacion,
    @Inject(CONFIG) private readonly config: Configuracion,
  ) {}

  async obtener(jornadaId: string): Promise<CajaJornada> {
    const bd = this.unidad.bd;
    const j = await jornadaPorId(bd, jornadaId);
    const caja = await leerCaja(bd, jornadaId);
    const tolerancia = toleranciaDe(j.snapshot);
    const suma = (f: (m: CajaLeida['medios'][number]) => Decimal | null) =>
      caja.medios.reduce((t, m) => t.plus(f(m) ?? cero), cero);
    const conArqueo = caja.cierreId !== null;

    const medios: MedioCaja[] = caja.medios.map((m) => ({
      medio_pago: {
        id: m.medio.id,
        nombre: m.medio.nombre,
        es_efectivo: m.medio.esEfectivo,
        requiere_soporte_cierre: m.medio.requiereSoporte,
      },
      con_movimiento: m.conMovimiento,
      ingresos: aTexto(m.ingresos),
      recargos: aTexto(m.recargos),
      devoluciones: aTexto(m.devoluciones),
      egresos: aTexto(m.egresos),
      esperado: aTexto(m.esperado),
      contado: m.contado ? aTexto(m.contado) : null,
      diferencia: m.contado ? aTexto(m.contado.minus(m.esperado)) : null,
      soporte_id: m.soporteId,
      novedad: m.novedad,
      descuadre: hayDescuadre(m, tolerancia),
      falta_soporte: m.conMovimiento && m.medio.requiereSoporte && !m.soporteId,
    }));

    let control: CajaJornada['control'] = null;
    if (arqueoCompleto(caja)) {
      const calculo = await this.cargador.liquidar(jornadaId);
      const r = calculo.salida.resumenFinal;
      const pctDefecto = calculo.datos.jornada.snapshot.parametros['dron.porcentaje_empresa'];
      const dronEnCaja = calculo.datos.entrada.drones.reduce((t, d) => {
        if (d.recaudoEnCaja) return t.plus(String(d.valorProducido));
        const { empresa } = liquidarDron({
          valorProducido: d.valorProducido,
          pctEmpresa: d.pctEmpresa ?? pctDefecto,
        });
        return t.plus(empresa);
      }, cero);
      control = {
        total_vendido: r.totalVendido,
        dron_en_caja: aTexto(dronEnCaja),
        recargos: r.recargoMedios,
        egresos: aTexto(suma((m) => m.egresos)),
        descuadre: r.descuadreCaja ?? '0.00',
        total_recaudado: r.totalRecaudado ?? '0.00',
        cuadra: r.controlCaja ?? false,
      };
    }

    const saldos = await serviciosConSaldo(bd, jornadaId);

    return {
      jornada: { id: j.id, fecha: j.fecha, estado: j.estado, version: j.version },
      medios,
      totales: {
        ingresos: aTexto(suma((m) => m.ingresos)),
        egresos: aTexto(suma((m) => m.egresos)),
        esperado: aTexto(suma((m) => m.esperado)),
        contado: conArqueo ? aTexto(suma((m) => m.contado)) : null,
        diferencia: conArqueo
          ? aTexto(suma((m) => (m.contado ? m.contado.minus(m.esperado) : null)))
          : null,
      },
      estado: estadoCaja(caja, tolerancia),
      tolerancia: aTexto(tolerancia),
      control,
      saldos_pendientes: saldos.length,
      observaciones: caja.observaciones,
      preparado_por: caja.preparadoPor,
      preparado_en: caja.preparadoEn ? new Date(caja.preparadoEn).toISOString() : null,
      editable: j.estado !== 'cerrada',
    };
  }

  /** RF-040: guarda lo contado por medio; copia el esperado del momento y vincula los descuadres. */
  async arqueo(usuario: UsuarioSesion, jornadaId: string, e: ArqueoEntrada): Promise<CajaJornada> {
    const bd = this.unidad.bd;
    const j = await jornadaPorId(bd, jornadaId);
    if (j.estado === 'cerrada') {
      throw new ErrorNegocio(409, 'JORNADA_CERRADA', 'La jornada está cerrada: use la reapertura');
    }
    const caja = await leerCaja(bd, jornadaId);
    const porId = new Map(caja.medios.map((m) => [m.medio.id, m]));
    const entrada = new Map(e.medios.map((m) => [m.medio_pago_id, m]));

    for (const m of e.medios) {
      if (!porId.has(m.medio_pago_id)) {
        throw new ErrorNegocio(
          422,
          'MEDIO_INVALIDO',
          'El medio de pago no existe o no está activo',
          [{ campo: `medios.${m.medio_pago_id}`, mensaje: 'Medio inválido' }],
        );
      }
    }
    const faltan = caja.medios.filter((m) => m.conMovimiento && !entrada.has(m.medio.id));
    if (faltan.length > 0) {
      throw new ErrorNegocio(
        422,
        'ARQUEO_INCOMPLETO',
        `Falta lo contado en: ${faltan.map((m) => m.medio.nombre).join(', ')}`,
        faltan.map((m) => ({ campo: `medios.${m.medio.id}`, mensaje: 'Digite lo contado' })),
      );
    }
    const sinSoporte = caja.medios.filter(
      (m) => m.conMovimiento && m.medio.requiereSoporte && !entrada.get(m.medio.id)?.soporte_id,
    );
    if (sinSoporte.length > 0) {
      throw new ErrorNegocio(
        422,
        'SOPORTE_REQUERIDO',
        `Adjunte el soporte del cierre de: ${sinSoporte.map((m) => m.medio.nombre).join(', ')}`,
        sinSoporte.map((m) => ({ campo: `medios.${m.medio.id}`, mensaje: 'Adjunte el soporte' })),
      );
    }
    await exigirAdjuntos(
      bd,
      e.medios.map((m) => m.soporte_id ?? null),
      'soporte_caja',
    );

    const contado = e.medios.reduce((t, m) => t.plus(m.valor_contado), cero);
    const esperado = caja.medios.reduce((t, m) => t.plus(m.esperado), cero);
    const egresos = caja.medios.reduce((t, m) => t.plus(m.egresos), cero);
    const desglose = await bd
      .selectFrom('pago')
      .select([
        sql<string>`coalesce(sum(valor) FILTER (WHERE servicio_id IS NOT NULL), 0)::text`.as(
          'servicios',
        ),
        sql<string>`coalesce(sum(valor) FILTER (WHERE registro_dron_id IS NOT NULL), 0)::text`.as(
          'dron',
        ),
      ])
      .where('jornada_id', '=', jornadaId)
      .where('anulado', '=', false)
      .executeTakeFirstOrThrow();
    const totales = {
      total_vendido: aTexto(new Decimal(desglose.servicios)),
      total_dron: aTexto(new Decimal(desglose.dron)),
      total_recargos: aTexto(totalRecargos(caja)),
      total_egresos: aTexto(egresos),
      total_esperado: aTexto(esperado),
      total_contado: aTexto(contado),
      observaciones: e.observaciones ?? null,
      preparado_por: usuario.id,
      preparado_en: new Date(),
    };
    const fila = await bd
      .insertInto('cierre_caja')
      .values({ jornada_id: jornadaId, ...totales })
      .onConflict((oc) => oc.column('jornada_id').doUpdateSet(totales))
      .returning('id')
      .executeTakeFirstOrThrow();

    for (const m of e.medios) {
      const leido = porId.get(m.medio_pago_id)!;
      const valores = {
        valor_esperado: aTexto(leido.esperado),
        valor_contado: m.valor_contado,
        soporte_id: m.soporte_id ?? null,
        novedad_id: leido.novedad?.id ?? null,
      };
      await bd
        .insertInto('cierre_caja_medio')
        .values({
          cierre_caja_id: fila.id,
          jornada_id: jornadaId,
          medio_pago_id: m.medio_pago_id,
          ...valores,
        })
        .onConflict((oc) => oc.columns(['cierre_caja_id', 'medio_pago_id']).doUpdateSet(valores))
        .execute();
    }
    await this.cambios.registrar(jornadaId);
    await this.eventos.caja(jornadaId);
    return this.obtener(jornadaId);
  }

  /** Vincula una novedad de descuadre al arqueo del medio, si ya existe (RF-041). */
  async vincularDescuadre(jornadaId: string, medioId: number, novedadId: string): Promise<void> {
    await this.unidad.bd
      .updateTable('cierre_caja_medio')
      .set({ novedad_id: novedadId })
      .where('jornada_id', '=', jornadaId)
      .where('medio_pago_id', '=', medioId)
      .execute();
  }
}
