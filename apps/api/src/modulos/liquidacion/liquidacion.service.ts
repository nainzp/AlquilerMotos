// T122 · Consulta de la liquidación (RF-032, RF-033, RF-035, RF-036): la preliminar se calcula a pedido
// (D-6) y la definitiva se lee de `liquidacion_moto` y `liquidacion_beneficiario`. Con alcance propio,
// el motorista y la planillera ven solo sus filas y líneas; el dueño, sus motos y su línea (y la
// preliminar solo si `dueno.ve_preliminar`). También «Mi día» (M-11) y el fondo de mantenimiento.
import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type {
  BolsaComisiones,
  FondoMantenimiento,
  LiquidacionJornada,
  LiquidacionMoto,
  LiquidacionMotorista,
  MiDia,
  ResumenFinalLiquidacion,
  ParteMotoristaMoto,
  ServicioMiDia,
  TransferenciaMiDia,
} from '@malibu/contratos';
import { Decimal, almuerzoAutomatico, aTexto } from '@malibu/dominio';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { SIN_VINCULO } from '../../comun/alcance.js';
import { ErrorAcceso, ErrorNegocio } from '../../comun/errores.js';
import { fechaLocal } from '../../comun/fecha.js';
import { iso } from '../../comun/listados.js';
import type { Alcance } from '../../comun/permisos.js';
import { exigirRol } from '../../comun/registros.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { CONFIG, type Configuracion } from '../../config.js';
import { jornadaActual } from '../jornadas/jornada-actual.js';
import { huellaFirma } from './cambios.service.js';
import {
  type Calculo,
  CargadorLiquidacion,
  MENSAJE_SIN_REPARTIR,
  ahorroDe,
  firmable,
  sinRepartir,
} from './cargador.service.js';
import { mensajeRepartoVencido, repartosVencidos } from './reparto.service.js';
import type { DetalleMotoInstantanea, MotoristaInstantanea } from './definitiva.service.js';
import {
  COLUMNAS_LINEA,
  type LineaBase,
  armarLineas,
  desdeFila,
  desdeMotor,
  monto,
} from './lineas.js';

const CERO = '0.00';

interface InstantaneaVersion {
  hashCalculo: string;
  resumenFinal: ResumenFinalLiquidacion;
  motoristas: MotoristaInstantanea[];
  porMotoristaMoto: Record<string, DetalleMotoInstantanea>;
}

interface Version {
  tipo: 'preliminar' | 'definitiva';
  numero: number;
  vigente: boolean;
  calculadoEn: Date;
  lineas: LineaBase[];
  /** Filas guardadas por moto (definitiva). */
  motos: Map<string, Record<string, string | number>> | null;
  /** Instantánea inmutable de la versión definitiva (NEG-04). */
  instantanea: InstantaneaVersion | null;
}

/** RN-15 desde el cálculo del motor (con el arqueo, si está completo). */
export function resumenFinal(c: Calculo): ResumenFinalLiquidacion {
  const r = c.salida.resumenFinal;
  return {
    total_vendido: r.totalVendido,
    producido_dron: r.producidoDron,
    ingreso_duenos: r.ingresoDuenos,
    ingreso_empresa_motos: r.ingresoEmpresaMotos,
    ingreso_empresa_dron: r.ingresoEmpresaDron,
    diferencia_gasolina: r.diferenciaGasolina,
    comision_motoristas: r.comisionMotoristas,
    fondo_mantenimiento: r.fondoMantenimiento,
    pago_neto_motoristas: r.pagoNetoMotoristas,
    ahorro_empleados: r.ahorroEmpleados,
    transferencia_motoristas: r.transferenciaMotoristas,
    pago_planillera: r.pagoPlanillera,
    costos_operacion: r.costosOperacion,
    novedades_con_ajuste: r.novedadesConAjuste,
    recargo_medios: r.recargoMedios,
    descuadre_caja: r.descuadreCaja,
    total_recaudado: r.totalRecaudado,
    control_caja: r.controlCaja,
  };
}

@Injectable()
export class LiquidacionService {
  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly cargador: CargadorLiquidacion,
    @Inject(CONFIG) private readonly config: Configuracion,
  ) {}

  async obtener(
    usuario: UsuarioSesion,
    alcance: Alcance | undefined,
    jornadaId: string,
    version?: number,
  ): Promise<LiquidacionJornada> {
    const calculo = await this.cargador.liquidar(jornadaId);
    const { datos } = calculo;
    const versiones = await this.versiones(jornadaId);
    const v = await this.version(calculo, versiones, version);
    const propio = alcance === 'propio';
    if (
      propio &&
      usuario.rol === 'dueno' &&
      v.tipo === 'preliminar' &&
      !datos.jornada.snapshot.parametros['dueno.ve_preliminar']
    ) {
      throw new ErrorAcceso(
        'PRELIMINAR_NO_VISIBLE',
        'La liquidación del día estará disponible al cerrar la jornada',
      );
    }

    let porMoto = this.porMoto(calculo, v);
    let motoristas = await this.motoristas(calculo, v);
    const bolsa = this.bolsa(calculo, v);
    let lineas = v.lineas;
    if (propio) {
      if (usuario.rol === 'dueno') {
        const duenoId = usuario.duenoId ?? SIN_VINCULO;
        porMoto = porMoto.filter((m) => m.dueno.id === duenoId);
        lineas = lineas.filter((l) => l.tipo === 'dueno' && l.duenoId === duenoId);
      } else {
        const empleadoId = usuario.empleadoId ?? SIN_VINCULO;
        porMoto = [];
        lineas = lineas.filter((l) => l.empleadoId === empleadoId);
      }
      motoristas = motoristas.filter((m) => m.motorista.id === usuario.empleadoId);
    }

    return {
      jornada: { id: datos.jornada.id, fecha: datos.jornada.fecha, estado: datos.jornada.estado },
      tipo: v.tipo,
      version: v.numero,
      versiones,
      vigente: v.vigente,
      calculado_en: iso(v.calculadoEn)!,
      hash_calculo: v.instantanea?.hashCalculo ?? calculo.salida.hashCalculo,
      por_moto: porMoto,
      motoristas,
      bolsa: propio && usuario.rol !== 'motorista' ? null : bolsa,
      almuerzos: propio ? null : this.almuerzos(calculo, v),
      repartos: propio || v.tipo === 'definitiva' ? null : this.repartos(calculo),
      fondos: propio ? null : await this.fondos(calculo, v),
      beneficiarios: await armarLineas(this.unidad.bd, usuario.rol, lineas),
      resumen_final: propio ? null : (v.instantanea?.resumenFinal ?? this.resumen(calculo)),
      tanqueos_pendientes: datos.tanqueosPendientes,
      advertencias: propio ? [] : this.advertencias(calculo, v),
    };
  }

  private async versiones(jornadaId: string): Promise<number[]> {
    const filas = await this.unidad.bd
      .selectFrom('liquidacion_beneficiario')
      .select('version')
      .distinct()
      .where('jornada_id', '=', jornadaId)
      .orderBy('version')
      .execute();
    return filas.map((f) => f.version);
  }

  /** La versión pedida, la definitiva vigente si la jornada cerró o, si no, la preliminar. */
  private async version(c: Calculo, versiones: number[], pedida?: number): Promise<Version> {
    const j = c.datos.jornada;
    const numero = pedida ?? (j.estado === 'cerrada' ? j.versionLiquidacion : 0);
    if (pedida !== undefined && !versiones.includes(pedida)) {
      throw new ErrorNegocio(
        404,
        'VERSION_INEXISTENTE',
        `La jornada no tiene la versión ${pedida}`,
      );
    }
    if (numero === 0 || !versiones.includes(numero)) {
      return {
        tipo: 'preliminar',
        numero: 0,
        vigente: j.estado !== 'cerrada',
        calculadoEn: new Date(),
        lineas: c.salida.beneficiarios.map(desdeMotor),
        motos: null,
        instantanea: null,
      };
    }
    const bd = this.unidad.bd;
    const [lineas, motos, versionRow] = await Promise.all([
      bd
        .selectFrom('liquidacion_beneficiario')
        .select([...COLUMNAS_LINEA, 'vigente'])
        .where('jornada_id', '=', j.id)
        .where('version', '=', numero)
        .orderBy('tipo')
        .orderBy('valor', 'desc')
        .execute(),
      bd
        .selectFrom('liquidacion_moto')
        .selectAll()
        .where('jornada_id', '=', j.id)
        .where('version', '=', numero)
        .execute(),
      bd
        .selectFrom('liquidacion_version')
        .select(['hash_calculo', 'resumen_final', 'motoristas', 'por_motorista_moto', 'creado_en'])
        .where('jornada_id', '=', j.id)
        .where('version', '=', numero)
        .executeTakeFirst(),
    ]);
    return {
      tipo: 'definitiva',
      numero,
      vigente: lineas.some((l) => l.vigente),
      calculadoEn: versionRow?.creado_en ?? motos[0]?.calculado_en ?? new Date(),
      lineas: lineas.map(desdeFila),
      motos: new Map(
        motos.map((m) => [m.moto_id, m as unknown as Record<string, string | number>]),
      ),
      instantanea: versionRow
        ? {
            hashCalculo: versionRow.hash_calculo,
            resumenFinal: versionRow.resumen_final as unknown as ResumenFinalLiquidacion,
            motoristas: versionRow.motoristas as unknown as MotoristaInstantanea[],
            porMotoristaMoto: versionRow.por_motorista_moto as unknown as Record<
              string,
              DetalleMotoInstantanea
            >,
          }
        : null,
    };
  }

  private porMoto(c: Calculo, v: Version): LiquidacionMoto[] {
    const { datos, salida } = c;
    const nombre = (id: string) => datos.empleados.get(id) ?? '';
    return salida.porMoto.map((m) => {
      const info = datos.motos.find((x) => x.id === m.motoId)!;
      // En la definitiva mandan los valores guardados (inmutables).
      const g = v.motos?.get(m.motoId);
      const det = v.instantanea?.porMotoristaMoto[m.motoId];
      const val = (columna: string, calculado: string) =>
        g ? monto(g[columna] as string) : calculado;
      return {
        moto: { id: info.id, nombre: info.nombre },
        dueno: { id: info.duenoId, nombre: info.duenoNombre },
        servicios: g ? Number(g.servicios) : m.servicios,
        minutos_facturados: g ? Number(g.minutos_facturados) : m.minutosFacturados,
        valor_venta: val('valor_venta', m.valorVenta),
        pct_empresa: g ? monto(g.pct_empresa as string) : m.pctEmpresa,
        ingreso_empresa: val('ingreso_empresa', m.ingresoEmpresa),
        neto: val('neto', m.neto),
        galones: g ? monto(g.galones as string) : m.galones,
        gasolina: val('gasolina', m.gasolina),
        otros_playa: val('otros_playa', m.otrosPlaya),
        planillera: val('planillera', m.planillera),
        almuerzo: val('almuerzo', m.almuerzo),
        base_calculo: val('base_calculo', m.baseCalculo),
        motorista: val('motorista', m.motorista),
        mantenimiento: val('mantenimiento', m.mantenimiento),
        motorista_neto: val('motorista_neto', m.motoristaNeto),
        ingreso_dueno: val('ingreso_dueno', m.ingresoDueno),
        dueno_retenido: det ? det.dueno_retenido : m.duenoRetenido,
        por_motorista:
          det?.por_motorista ??
          m.porMotorista.map((p) => ({
            motorista: { id: p.motoristaId, nombre: nombre(p.motoristaId) },
            ventas: p.ventas,
            comision: p.motorista,
            mantenimiento: p.mantenimiento,
            neto: p.motoristaNeto,
          })),
      };
    });
  }

  /** Parte del motorista en cada moto (RN-11). */
  private partes(c: Calculo, empleadoId: string): ParteMotoristaMoto[] {
    return c.salida.porMoto.flatMap((m) => {
      const info = c.datos.motos.find((x) => x.id === m.motoId)!;
      return m.porMotorista
        .filter((p) => p.motoristaId === empleadoId)
        .map((p) => ({
          moto: { id: info.id, nombre: info.nombre },
          ventas: p.ventas,
          comision: p.motorista,
          mantenimiento: p.mantenimiento,
          neto: p.motoristaNeto,
        }));
    });
  }

  /** Bolsa de comisiones del día; `null` en las jornadas que pagan por servicio. */
  private bolsa(c: Calculo, v: Version | null): BolsaComisiones | null {
    if (!c.datos.enBolsa) return null;
    return {
      total:
        v?.instantanea?.resumenFinal.comision_motoristas ??
        c.salida.resumenFinal.comisionMotoristas,
      motoristas: v?.instantanea?.motoristas.length ?? c.salida.motoristas.length,
    };
  }

  /** Almuerzos por motorista (27-dic-2026); `null` si la jornada los anota como gasto. */
  private almuerzos(c: Calculo, v: Version): LiquidacionJornada['almuerzos'] {
    const p = c.datos.jornada.snapshot.parametros;
    if (!almuerzoAutomatico(p)) return null;
    return {
      valor_motorista: monto(p['almuerzo.valor_motorista']),
      motoristas: v.instantanea?.motoristas.length ?? c.datos.motoristas.size,
      total: aTexto(this.porMoto(c, v).reduce((t, m) => t.plus(m.almuerzo), new Decimal(0))),
    };
  }

  /** Reparto de la planillera y los almuerzos entre las motos (RN-28). */
  private repartos({ datos, salida }: Calculo): LiquidacionJornada['repartos'] {
    const { planillera, almuerzo } = salida.repartos;
    if (!planillera && !almuerzo) return null;
    const armar = (r: NonNullable<typeof planillera>) => ({
      total: r.total,
      estado: r.estado,
      por_moto: salida.porMoto.map((m, i) => ({
        moto: { id: m.motoId, nombre: datos.motos.find((x) => x.id === m.motoId)?.nombre ?? '' },
        activa: m.servicios > 0,
        valor: r.valores[i]!,
        propuesto: r.propuestos[i]!,
      })),
    });
    return {
      planillera: planillera && armar(planillera),
      almuerzo: almuerzo && armar(almuerzo),
    };
  }

  private async saldosAhorro(ids: string[]): Promise<Map<string, string>> {
    if (ids.length === 0) return new Map();
    const filas = await this.unidad.bd
      .selectFrom('v_ahorro_motorista')
      .select(['empleado_id', 'retenido_acumulado'])
      .where('empleado_id', 'in', ids)
      .execute();
    return new Map(filas.map((f) => [f.empleado_id!, monto(f.retenido_acumulado)]));
  }

  /** Tabla de motoristas: los que manejaron y los que tienen ahorro o firma en la jornada. */
  private async motoristas(c: Calculo, v: Version): Promise<LiquidacionMotorista[]> {
    if (v.instantanea) {
      const ids = v.instantanea.motoristas.map((m) => m.motorista.id);
      const saldos = await this.saldosAhorro(ids);
      return v.instantanea.motoristas.map((m) => ({
        ...m,
        saldo_ahorro: saldos.get(m.motorista.id) ?? CERO,
      }));
    }
    const { datos, salida } = c;
    const ids = [
      ...new Set([...salida.motoristas.map((m) => m.motoristaId), ...datos.motoristas.keys()]),
    ];
    const saldos = await this.saldosAhorro(ids);
    return ids
      .map((id) => this.filaMotorista(c, id, saldos.get(id) ?? CERO))
      .sort((a, b) => a.motorista.nombre.localeCompare(b.motorista.nombre, 'es'));
  }

  private filaMotorista(c: Calculo, id: string, saldo: string): LiquidacionMotorista {
    const fila = c.salida.motoristas.find((m) => m.motoristaId === id);
    const registrado = c.datos.motoristas.get(id);
    const neto = fila?.neto ?? CERO;
    return {
      motorista: { id, nombre: c.datos.empleados.get(id) ?? '' },
      por_moto: this.partes(c, id),
      comision: fila?.comision ?? CERO,
      mantenimiento: fila?.mantenimiento ?? CERO,
      neto,
      ahorro: ahorroDe(c.datos, id),
      ahorro_excede_neto: c.excedidos.has(id),
      transferencia: fila?.transferencia ?? neto,
      saldo_ahorro: saldo,
      firma: {
        estado: registrado?.hashFirma ? 'firmada' : 'pendiente',
        firmado_en: registrado?.hashFirma ? iso(registrado.firmadoEn) : null,
      },
    };
  }

  private async fondos(c: Calculo, v: Version): Promise<LiquidacionJornada['fondos']> {
    const bd = this.unidad.bd;
    const [saldo, aportes, diferencia] = await Promise.all([
      bd.selectFrom('v_fondo_mantenimiento').select('saldo_acumulado').executeTakeFirst(),
      bd.selectFrom('v_fondo_mantenimiento_aportes').select(['moto_id', 'aportado']).execute(),
      bd
        .selectFrom('liquidacion_beneficiario')
        .select(sql<string>`coalesce(sum(valor), 0)::text`.as('total'))
        .where('vigente', '=', true)
        .where('tipo', '=', 'diferencia_gasolina')
        .executeTakeFirstOrThrow(),
    ]);
    const acumulado = new Map(aportes.map((a) => [a.moto_id!, monto(a.aportado)]));
    const aporteDia =
      v.instantanea?.resumenFinal.fondo_mantenimiento ?? c.salida.resumenFinal.fondoMantenimiento;
    const diferenciaDia =
      v.instantanea?.resumenFinal.diferencia_gasolina ?? c.salida.resumenFinal.diferenciaGasolina;
    return {
      mantenimiento: {
        aporte_dia: aporteDia,
        saldo: monto(saldo?.saldo_acumulado),
        por_moto: c.salida.porMoto.map((m) => {
          const info = c.datos.motos.find((x) => x.id === m.motoId)!;
          const g = v.motos?.get(m.motoId);
          return {
            moto: { id: info.id, nombre: info.nombre },
            aporte_dia: g ? monto(g.mantenimiento as string) : m.mantenimiento,
            acumulado: acumulado.get(m.motoId) ?? CERO,
          };
        }),
      },
      gasolina: {
        precio_fijo: c.datos.precio.fijo,
        precio_real: c.datos.precio.real,
        precio_origen: c.datos.precio.origen,
        diferencia_dia: diferenciaDia,
        acumulada: monto(diferencia.total),
      },
    };
  }

  private resumen(c: Calculo): LiquidacionJornada['resumen_final'] {
    return resumenFinal(c);
  }

  private advertencias(c: Calculo, v: Version): LiquidacionJornada['advertencias'] {
    const lista: LiquidacionJornada['advertencias'] = [];
    if (v.tipo === 'definitiva') return lista;
    const { datos } = c;
    if (datos.tanqueosPendientes > 0) {
      lista.push({
        codigo: 'TANQUEOS_PENDIENTES',
        mensaje: `${datos.tanqueosPendientes} tanqueo(s) por aprobar no entran en la gasolina`,
      });
    }
    if (datos.almuerzosAnotados && this.almuerzos(c, v)) {
      lista.push({
        codigo: 'ALMUERZO_ANOTADO',
        mensaje:
          'Los almuerzos ya se descuentan por motorista: los anotados como gasto salen de la caja, pero no se restan otra vez',
      });
    }
    const vencidos = repartosVencidos(c);
    if (vencidos.length > 0) {
      lista.push({ codigo: 'REPARTO_POR_REVISAR', mensaje: mensajeRepartoVencido(vencidos) });
    }
    if (sinRepartir(c)) {
      lista.push({ codigo: 'COMISION_SIN_REPARTIR', mensaje: MENSAJE_SIN_REPARTIR(c) });
    }
    if (datos.precio.origen !== 'real') {
      lista.push({
        codigo: 'PRECIO_REAL_PENDIENTE',
        mensaje:
          datos.precio.origen === 'sugerido'
            ? 'La diferencia de gasolina usa el precio sugerido: falta confirmar el precio real'
            : 'Sin compras ni precio real: la diferencia de gasolina se calcula con el precio fijo',
      });
    }
    for (const id of c.excedidos) {
      lista.push({
        codigo: 'AHORRO_SUPERA_NETO',
        mensaje: `El ahorro de ${datos.empleados.get(id) ?? 'un motorista'} supera su pago neto: corríjalo antes del cierre`,
      });
    }
    return lista;
  }

  // Mi día (M-11) --------------------------------------------------------------------------------

  async miDia(usuario: UsuarioSesion): Promise<MiDia> {
    exigirRol(usuario, ['motorista', 'planillero', 'vendedor']);
    const bd = this.unidad.bd;
    const vacio: MiDia = {
      jornada: null,
      tipo: null,
      version: 0,
      motorista: null,
      planillero: null,
      vendedor: null,
      advertencias: [],
    };
    let jornadaId: string;
    try {
      jornadaId = (await jornadaActual(bd, fechaLocal(this.config.TZ_NEGOCIO))).id;
    } catch (error) {
      if (error instanceof ErrorNegocio && error.codigo === 'SIN_JORNADA') return vacio;
      throw error;
    }
    const c = await this.cargador.liquidar(jornadaId);
    const j = c.datos.jornada;
    const definitiva = j.estado === 'cerrada' && j.versionLiquidacion > 0;
    const empleadoId = usuario.empleadoId ?? SIN_VINCULO;
    const pago = definitiva ? await this.pagoPropio(j.id, empleadoId) : null;
    const servicio = (s: Calculo['datos']['servicios'][number]): ServicioMiDia => ({
      id: s.id,
      moto: s.motoId
        ? { id: s.motoId, nombre: c.datos.motos.find((m) => m.id === s.motoId)?.nombre ?? '' }
        : null,
      minutos: s.minutos,
      valor_total: s.valorTotal,
      estado: s.estado,
      salida_en: iso(s.salidaEn),
    });

    const respuesta: MiDia = {
      ...vacio,
      jornada: { id: j.id, fecha: j.fecha, estado: j.estado },
      tipo: definitiva ? 'definitiva' : 'preliminar',
      version: definitiva ? j.versionLiquidacion : 0,
    };
    if (usuario.rol === 'motorista') {
      const saldo = (await this.saldosAhorro([empleadoId])).get(empleadoId) ?? CERO;
      const fila = this.filaMotorista(c, empleadoId, saldo);
      const { motorista: _m, ...resto } = fila;
      respuesta.motorista = {
        ...resto,
        empleado_id: empleadoId,
        servicios: c.datos.servicios.filter((s) => s.motoristaId === empleadoId).map(servicio),
        huella: huellaFirma(j.id, empleadoId, fila.comision, fila.ahorro),
        bolsa: this.bolsa(c, null),
        en_turno: c.datos.motoristas.has(empleadoId),
        firmable: firmable(c.datos),
        editable: j.estado !== 'cerrada',
        pago: pago?.get('motorista') ?? null,
      };
      if (fila.ahorro_excede_neto) {
        respuesta.advertencias.push({
          codigo: 'AHORRO_SUPERA_NETO',
          mensaje: 'Su ahorro de hoy supera su pago neto: pida que lo corrijan',
        });
      }
    } else if (usuario.rol === 'planillero') {
      const propia = j.planilleroId === empleadoId;
      const porMoto = propia
        ? c.salida.porMoto
            .filter((m) => !new Decimal(m.planillera).isZero())
            .map((m) => ({
              moto: {
                id: m.motoId,
                nombre: c.datos.motos.find((x) => x.id === m.motoId)?.nombre ?? '',
              },
              minutos: m.minutosFacturados,
              pago: m.planillera,
            }))
        : [];
      respuesta.planillero = {
        por_moto: porMoto,
        minutos: porMoto.reduce((t, m) => t + m.minutos, 0),
        total: aTexto(porMoto.reduce((t, m) => t.plus(m.pago), new Decimal(0))),
        pago: pago?.get('planillero') ?? null,
      };
    } else {
      const ventas = c.datos.servicios.filter((s) => s.vendedorId === empleadoId).map(servicio);
      respuesta.vendedor = {
        ventas,
        total: aTexto(ventas.reduce((t, s) => t.plus(s.valor_total), new Decimal(0))),
      };
    }
    return respuesta;
  }

  /** Estado de las líneas propias de la definitiva vigente (transferencia del motorista o planillera). */
  private async pagoPropio(
    jornadaId: string,
    empleadoId: string,
  ): Promise<Map<string, TransferenciaMiDia>> {
    const filas = await this.unidad.bd
      .selectFrom('liquidacion_beneficiario')
      .select(['tipo', 'valor', 'estado_transferencia', 'referencia', 'transferido_en'])
      .where('jornada_id', '=', jornadaId)
      .where('empleado_id', '=', empleadoId)
      .where('vigente', '=', true)
      .where('tipo', 'in', ['motorista', 'planillero'])
      .execute();
    return new Map(
      filas.map((f) => [
        f.tipo,
        {
          estado: f.estado_transferencia,
          valor: monto(f.valor),
          referencia: f.referencia,
          transferido_en: iso(f.transferido_en),
        },
      ]),
    );
  }

  // Fondo de mantenimiento (RF-035) ----------------------------------------------------------------

  async fondoMantenimiento(usuario: UsuarioSesion): Promise<FondoMantenimiento> {
    if (usuario.rol !== 'administrador' && usuario.rol !== 'secretaria') {
      throw new ErrorAcceso(
        'FUERA_DE_ALCANCE',
        'El fondo de mantenimiento lo consultan la secretaria y el administrador',
      );
    }
    const bd = this.unidad.bd;
    const [total, aportes] = await Promise.all([
      bd
        .selectFrom('v_fondo_mantenimiento')
        .select([
          'saldo_acumulado',
          sql<string | null>`to_char(ultimo_aporte, 'YYYY-MM-DD')`.as('ultimo'),
        ])
        .executeTakeFirst(),
      bd
        .selectFrom('v_fondo_mantenimiento_aportes as a')
        .innerJoin('moto as m', 'm.id', 'a.moto_id')
        .select([
          'm.id',
          'm.nombre',
          'a.aportado',
          sql<string>`to_char(a.ultimo_aporte, 'YYYY-MM-DD')`.as('ultimo'),
        ])
        .orderBy('m.nombre')
        .execute(),
    ]);
    return {
      saldo: monto(total?.saldo_acumulado),
      ultimo_aporte: total?.ultimo ?? null,
      por_moto: aportes.map((a) => ({
        moto: { id: a.id, nombre: a.nombre },
        aportado: monto(a.aportado),
        ultimo_aporte: a.ultimo,
      })),
    };
  }
}
