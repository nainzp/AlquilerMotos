// T121 · Cargador de la liquidación: lee de una jornada los servicios no anulados, los galones de los
// tanqueos aprobados y no anulados por moto, los gastos por `columna_liquidacion`, los registros del
// dron, los ahorros, el precio real y el snapshot, y arma la entrada de `liquidarJornada`. El cálculo
// (preliminar o la base de la definitiva) siempre pasa por aquí.
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { type OrigenPrecioReal, SnapshotJornada } from '@malibu/contratos';
import {
  Decimal,
  EntradaInvalida,
  type EntradaJornada,
  type ParametrosJornada,
  type SalidaJornada,
  aTexto,
  liquidarJornada,
} from '@malibu/dominio';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { ErrorNegocio } from '../../comun/errores.js';
import { leerCaja, totalRecargos, totalesCaja } from '../caja/lectura-caja.js';
import { precioSugerido } from '../gasolina/precio-sugerido.js';

const texto = (v: string | number | null | undefined) => aTexto(new Decimal(v ?? 0));

export type EstadoJornada = 'abierta' | 'en_cierre' | 'revisada' | 'conciliada' | 'cerrada';

export interface MotoLiquidada {
  id: string;
  nombre: string;
  duenoId: string;
  duenoNombre: string;
}

export interface ServicioLeido {
  id: string;
  /** `null` mientras espera en la fila. */
  motoId: string | null;
  motoristaId: string | null;
  vendedorId: string | null;
  minutos: number;
  valorTotal: string;
  estado: string;
  salidaEn: Date | null;
}

export interface MotoristaRegistrado {
  ahorro: string;
  firmadoEn: Date | null;
  hashFirma: string | null;
}

export interface DatosJornada {
  jornada: {
    id: string;
    fecha: string;
    estado: EstadoJornada;
    versionLiquidacion: number;
    planilleroId: string | null;
    snapshot: ParametrosJornada;
  };
  motos: MotoLiquidada[];
  /** Nombre de cada empleado que aparece en la jornada. */
  empleados: Map<string, string>;
  servicios: ServicioLeido[];
  /** La comisión se junta y se divide en partes iguales (RN-11); si no, se paga por servicio. */
  enBolsa: boolean;
  /** Motoristas del día (`jornada_motorista` en turno): ahorro registrado y firma. */
  motoristas: Map<string, MotoristaRegistrado>;
  precio: { fijo: string; real: string; origen: OrigenPrecioReal };
  tanqueosPendientes: number;
  /** Hay gastos de almuerzo anotados a mano. */
  almuerzosAnotados: boolean;
  /** Entrada del motor con todos los ahorros registrados. */
  entrada: EntradaJornada;
}

export interface Calculo {
  datos: DatosJornada;
  salida: SalidaJornada;
  /** Motoristas cuyo ahorro supera su pago neto (P-N): se calculan sin retenerlo. */
  excedidos: Set<string>;
}

const SIN_SNAPSHOT = () =>
  new ErrorNegocio(409, 'SNAPSHOT_INVALIDO', 'La jornada no tiene los parámetros congelados');

@Injectable()
export class CargadorLiquidacion {
  constructor(private readonly unidad: UnidadDeTrabajo) {}

  async cargar(jornadaId: string): Promise<DatosJornada> {
    const bd = this.unidad.bd;
    const j = await bd
      .selectFrom('jornada')
      .select([
        'id',
        sql<string>`to_char(fecha, 'YYYY-MM-DD')`.as('fecha'),
        'estado',
        'version_liquidacion',
        'planillero_id',
        'parametros_snapshot',
        'precio_real_galon',
      ])
      .where('id', '=', jornadaId)
      .executeTakeFirst();
    if (!j) throw new ErrorNegocio(404, 'NO_ENCONTRADO', 'La jornada no existe');
    const snapshot = SnapshotJornada.safeParse(j.parametros_snapshot);
    if (!snapshot.success) throw SIN_SNAPSHOT();
    const parametros = snapshot.data as unknown as ParametrosJornada;

    const [todos, asignadas, tanqueos, gastos, drones, motoristas] = await Promise.all([
      bd
        .selectFrom('servicio')
        .select([
          'id',
          'moto_id',
          'motorista_id',
          'vendedor_id',
          'minutos_contratados',
          'minutos_exceso',
          'valor_total',
          'valor_ajuste',
          'estado',
          'salida_en',
        ])
        .where('jornada_id', '=', jornadaId)
        .where('estado', '<>', 'anulado')
        .orderBy('creado_en')
        .execute(),
      bd
        .selectFrom('jornada_moto')
        .select(['moto_id', 'planillera_ajuste', 'almuerzo_ajuste'])
        .where('jornada_id', '=', jornadaId)
        .execute(),
      bd
        .selectFrom('tanqueo')
        .select([
          'moto_id',
          sql<string>`coalesce(sum(galones) FILTER (WHERE aprobado_por IS NOT NULL), 0)::text`.as(
            'galones',
          ),
          sql<string>`count(*) FILTER (WHERE aprobado_por IS NULL)::int`.as('pendientes'),
        ])
        .where('jornada_id', '=', jornadaId)
        .where('anulado', '=', false)
        .groupBy('moto_id')
        .execute(),
      bd
        .selectFrom('gasto as g')
        .innerJoin('tipo_gasto as t', 't.id', 'g.tipo_gasto_id')
        .select(['g.moto_id', 't.columna_liquidacion', sql<string>`sum(g.valor)::text`.as('valor')])
        .where('g.jornada_id', '=', jornadaId)
        .where('g.anulado', '=', false)
        .where('g.moto_id', 'is not', null)
        .where('t.columna_liquidacion', 'is not', null)
        .groupBy(['g.moto_id', 't.columna_liquidacion'])
        .execute(),
      bd
        .selectFrom('registro_dron')
        .select(['operador_nombre', 'valor_producido', 'recaudo_en_caja', 'pct_empresa'])
        .where('jornada_id', '=', jornadaId)
        .where('anulado', '=', false)
        .orderBy('creado_en')
        .execute(),
      bd
        .selectFrom('jornada_motorista as jm')
        .innerJoin('empleado as e', 'e.id', 'jm.empleado_id')
        .select(['jm.empleado_id', 'jm.ahorro_voluntario', 'jm.firmado_en', 'jm.hash_firma'])
        .where('jm.jornada_id', '=', jornadaId)
        .where('jm.en_turno', '=', true)
        // El orden decide a quién van los pesos que sobran al dividir la bolsa: siempre el mismo.
        .orderBy('e.nombre_completo')
        .orderBy('e.id')
        .execute(),
    ]);

    // Los que esperan en la fila todavía no son de ninguna moto: entran al marcar la salida.
    const servicios = todos.filter(
      (s): s is (typeof todos)[number] & { moto_id: string } => s.moto_id !== null,
    );
    const idsMotos = new Set<string>([
      ...asignadas.map((a) => a.moto_id),
      ...servicios.map((s) => s.moto_id),
      ...tanqueos.map((t) => t.moto_id),
      ...gastos.map((g) => g.moto_id!),
    ]);
    const motos =
      idsMotos.size === 0
        ? []
        : await bd
            .selectFrom('moto as m')
            .innerJoin('dueno as d', 'd.id', 'm.dueno_id')
            .select(['m.id', 'm.nombre', 'm.dueno_id', 'd.nombre_completo as dueno_nombre'])
            .where('m.id', 'in', [...idsMotos])
            .orderBy('m.nombre')
            .execute();

    const idsEmpleados = new Set<string>(
      [
        ...todos.flatMap((s) => [s.motorista_id, s.vendedor_id]),
        ...motoristas.map((m) => m.empleado_id),
        j.planillero_id,
      ].filter((id): id is string => !!id),
    );
    const empleados =
      idsEmpleados.size === 0
        ? []
        : await bd
            .selectFrom('empleado')
            .select(['id', 'nombre_completo'])
            .where('id', 'in', [...idsEmpleados])
            .execute();

    const fijo = texto(parametros.parametros['gasolina.precio_fijo_galon']);
    let precio: DatosJornada['precio'];
    if (j.precio_real_galon !== null) {
      precio = { fijo, real: texto(j.precio_real_galon), origen: 'real' };
    } else {
      const sugerido = await precioSugerido(bd, jornadaId, j.fecha);
      precio = sugerido
        ? { fijo, real: sugerido, origen: 'sugerido' }
        : { fijo, real: fijo, origen: 'precio_fijo' };
    }

    const gastoDe = (motoId: string, columna: string) =>
      texto(gastos.find((g) => g.moto_id === motoId && g.columna_liquidacion === columna)?.valor);
    const ajustes = new Map(asignadas.map((a) => [a.moto_id, a]));
    const registrados = new Map(
      motoristas.map((m) => [
        m.empleado_id,
        { ahorro: texto(m.ahorro_voluntario), firmadoEn: m.firmado_en, hashFirma: m.hash_firma },
      ]),
    );

    const caja = await leerCaja(bd, jornadaId);
    const entrada: EntradaJornada = {
      motos: motos.map((m) => ({
        motoId: m.id,
        duenoId: m.dueno_id,
        servicios: servicios
          .filter((s) => s.moto_id === m.id)
          .map((s) => ({
            valorTotal: texto(s.valor_total),
            minutosContratados: s.minutos_contratados,
            minutosExceso: s.minutos_exceso,
            motoristaId: s.motorista_id,
            valorAjuste: texto(s.valor_ajuste),
          })),
        galones: texto(tanqueos.find((t) => t.moto_id === m.id)?.galones),
        otrosPlaya: gastoDe(m.id, 'otros_playa'),
        almuerzo: gastoDe(m.id, 'almuerzo'),
        planilleraAjustada: ajustes.get(m.id)?.planillera_ajuste ?? null,
        almuerzoAjustado: ajustes.get(m.id)?.almuerzo_ajuste ?? null,
      })),
      drones: drones.map((d) => ({
        operadorNombre: d.operador_nombre,
        valorProducido: texto(d.valor_producido),
        recaudoEnCaja: d.recaudo_en_caja,
        pctEmpresa: texto(d.pct_empresa),
      })),
      motoristasDelDia: motoristas.map((m) => m.empleado_id),
      precioRealGalon: precio.real,
      planilleroId: j.planillero_id,
      ahorros: [...registrados]
        .filter(([, m]) => !new Decimal(m.ahorro).isZero())
        .map(([motoristaId, m]) => ({ motoristaId, valor: m.ahorro })),
      snapshot: parametros,
      // RN-15: con el arqueo completo, el resumen final trae el descuadre y el control de caja.
      caja: totalesCaja(caja),
      recargos: aTexto(totalRecargos(caja)),
    };

    return {
      jornada: {
        id: j.id,
        fecha: j.fecha,
        estado: j.estado,
        versionLiquidacion: j.version_liquidacion,
        planilleroId: j.planillero_id,
        snapshot: parametros,
      },
      motos: motos.map((m) => ({
        id: m.id,
        nombre: m.nombre,
        duenoId: m.dueno_id,
        duenoNombre: m.dueno_nombre,
      })),
      empleados: new Map(empleados.map((e) => [e.id, e.nombre_completo])),
      servicios: todos.map((s) => ({
        id: s.id,
        motoId: s.moto_id,
        motoristaId: s.motorista_id,
        vendedorId: s.vendedor_id,
        minutos: s.minutos_contratados + s.minutos_exceso,
        valorTotal: texto(s.valor_total),
        estado: s.estado,
        salidaEn: s.salida_en,
      })),
      enBolsa: parametros.parametros['motorista.reparto'] === 'partes_iguales',
      motoristas: registrados,
      precio,
      almuerzosAnotados: gastos.some((g) => g.columna_liquidacion === 'almuerzo'),
      tanqueosPendientes: tanqueos.reduce((t, x) => t + Number(x.pendientes), 0),
      entrada,
    };
  }

  /**
   * Liquida la jornada con el motor. Con retención (P-L), el ahorro que supere el pago neto del
   * motorista no se retiene: queda en `excedidos` para que el cierre lo señale (RF-042, P-N).
   */
  calcular(datos: DatosJornada, ahorros = datos.entrada.ahorros): Calculo {
    try {
      const excedidos = new Set<string>();
      let validos = ahorros;
      if (datos.jornada.snapshot.parametros['motorista.retiene_ahorro'] && ahorros.length > 0) {
        const sinAhorro = liquidarJornada({ ...datos.entrada, ahorros: [] });
        const netos = new Map(sinAhorro.motoristas.map((m) => [m.motoristaId, m.neto]));
        validos = ahorros.filter((a) => {
          const excede = new Decimal(String(a.valor)).gt(netos.get(a.motoristaId) ?? 0);
          if (excede) excedidos.add(a.motoristaId);
          return !excede;
        });
      }
      const salida = liquidarJornada({ ...datos.entrada, ahorros: validos });
      return { datos, salida, excedidos };
    } catch (error) {
      if (error instanceof EntradaInvalida) {
        throw new ErrorNegocio(422, 'LIQUIDACION_INVALIDA', error.message);
      }
      throw error;
    }
  }

  async liquidar(jornadaId: string): Promise<Calculo> {
    return this.calcular(await this.cargar(jornadaId));
  }
}

/** Hay comisión que no le tocó a nadie: sin motoristas en la lista o sin saber quién atendió. */
export function sinRepartir(c: Calculo): boolean {
  return !new Decimal(c.salida.comisionSinRepartir).isZero();
}

export const MENSAJE_SIN_REPARTIR = (c: Calculo) =>
  c.datos.enBolsa
    ? 'No hay motoristas en la lista del día: agréguelos para repartir la comisión'
    : 'Hay alquileres sin motorista: defina quién los atendió para pagar la comisión';

/** Con la bolsa común, la parte de cada uno queda en firme cuando empieza el cierre (RF-065). */
export function firmable(datos: DatosJornada): boolean {
  const { estado } = datos.jornada;
  return estado !== 'cerrada' && !(datos.enBolsa && estado === 'abierta');
}

/** Pago neto del motorista en la jornada sin descontar el ahorro ($0 si no manejó). */
export function netoDe(c: Calculo, empleadoId: string): string {
  return c.salida.motoristas.find((m) => m.motoristaId === empleadoId)?.neto ?? '0.00';
}

/** Comisión (20 %) del motorista en la jornada ($0 si no manejó). */
export function comisionDe(c: Calculo, empleadoId: string): string {
  return c.salida.motoristas.find((m) => m.motoristaId === empleadoId)?.comision ?? '0.00';
}

/** Ahorro registrado del motorista en la jornada, con dos decimales. */
export function ahorroDe(datos: DatosJornada, empleadoId: string): string {
  return datos.motoristas.get(empleadoId)?.ahorro ?? '0.00';
}
