// T134 · Verificación del cierre (RF-042): bloqueantes con enlace a la pantalla donde se resuelven, en la fecha de
// la jornada, y a cada servicio o novedad cuando son pocos y concretos,
// advertencias que no bloquean, dispositivos con pendientes, firmas de la versión en curso, huella del
// resumen que se firma (D-5) y las acciones que puede hacer quien consulta. La lista depende de la
// etapa: el arqueo completo y las novedades de descuadre aprobadas se exigen desde la conciliación.
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type {
  CasoVerificacion,
  FirmaCierre,
  PuntoVerificacion,
  ResumenFinalLiquidacion,
  UsoMoto,
  VerificacionCierre,
} from '@malibu/contratos';
import { Decimal, aTexto, huella } from '@malibu/dominio';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { ErrorNegocio } from '../../comun/errores.js';
import { pesos } from '../../comun/pesos.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { arqueoCompleto, hayDescuadre, leerCaja, serviciosConSaldo } from '../caja/lectura-caja.js';
import { toleranciaDe } from '../caja/caja.service.js';
import { type JornadaVigente, jornadaPorId } from '../jornadas/jornada-actual.js';
import { usoDeMotos } from '../jornadas/uso-motos.js';
import {
  type Calculo,
  CargadorLiquidacion,
  MENSAJE_SIN_REPARTIR,
  sinRepartir,
} from '../liquidacion/cargador.service.js';
import { resumenFinal } from '../liquidacion/liquidacion.service.js';
import { mensajeRepartoVencido, repartosVencidos } from '../liquidacion/reparto.service.js';

export type Etapa = 'revision_jefe' | 'conciliacion' | 'aprobacion';

/** Etapa que sigue según el estado de la jornada (RN-17). */
export const ETAPA_SIGUIENTE: Record<JornadaVigente['estado'], Etapa | null> = {
  abierta: null,
  en_cierre: 'revision_jefe',
  revisada: 'conciliacion',
  conciliada: 'aprobacion',
  cerrada: null,
};

/** Rol dueño de cada etapa (RF-043). */
export const ROL_ETAPA: Record<Etapa, 'jefe_playa' | 'secretaria' | 'administrador'> = {
  revision_jefe: 'jefe_playa',
  conciliacion: 'secretaria',
  aprobacion: 'administrador',
};

const ESTADOS_ACTIVOS: Record<string, string> = {
  vendido: 'vendido',
  pagado: 'pagado',
  en_agua: 'en el agua',
};

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Lo que se firma: el cálculo y la caja de la versión en curso, más el resumen final. */
export interface Situacion {
  jornada: JornadaVigente & { versionLiquidacion: number };
  calculo: Calculo | null;
  errorCalculo: string | null;
  resumen: ResumenFinalLiquidacion;
  hash: string;
  bloqueantes: PuntoVerificacion[];
  advertencias: PuntoVerificacion[];
  dispositivos: VerificacionCierre['dispositivos'];
  uso: UsoMoto[];
}

const RESUMEN_VACIO: ResumenFinalLiquidacion = {
  total_vendido: '0.00',
  producido_dron: '0.00',
  ingreso_duenos: '0.00',
  ingreso_empresa_motos: '0.00',
  ingreso_empresa_dron: '0.00',
  diferencia_gasolina: '0.00',
  comision_motoristas: '0.00',
  fondo_mantenimiento: '0.00',
  pago_neto_motoristas: '0.00',
  ahorro_empleados: '0.00',
  transferencia_motoristas: '0.00',
  pago_planillera: '0.00',
  costos_operacion: '0.00',
  novedades_con_ajuste: '0.00',
  recargo_medios: '0.00',
  descuadre_caja: null,
  total_recaudado: null,
  control_caja: null,
};

@Injectable()
export class VerificacionService {
  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly cargador: CargadorLiquidacion,
  ) {}

  /**
   * Evalúa la jornada para la etapa dada (o la siguiente según su estado; para iniciar el cierre,
   * `revision_jefe`).
   */
  async situacion(jornadaId: string, etapa?: Etapa | null): Promise<Situacion> {
    const bd = this.unidad.bd;
    const base = await jornadaPorId(bd, jornadaId);
    const extra = await bd
      .selectFrom('jornada')
      .select(['version_liquidacion', 'precio_real_galon'])
      .where('id', '=', jornadaId)
      .executeTakeFirstOrThrow();
    const jornada = { ...base, versionLiquidacion: extra.version_liquidacion };
    const paraEtapa = etapa ?? ETAPA_SIGUIENTE[base.estado] ?? 'revision_jefe';
    const conCaja = paraEtapa !== 'revision_jefe';

    const bloqueantes: PuntoVerificacion[] = [];
    const advertencias: PuntoVerificacion[] = [];
    const punto = (
      lista: PuntoVerificacion[],
      codigo: string,
      mensaje: string,
      detalle: string[],
      enlace: string | null,
      cantidad = detalle.length,
      casos: CasoVerificacion[] = [],
    ) => lista.push({ codigo, mensaje, cantidad, enlace, detalle, casos });
    const en = (ruta: string) => `${ruta}?fecha=${base.fecha}`;
    const servicio = (id: string, texto: string): CasoVerificacion => ({
      texto,
      enlace: `${en('/admin/servicios')}&servicio=${id}`,
    });
    /** Un punto formado por servicios: cada uno se abre por separado. */
    const deServicios = (
      lista: PuntoVerificacion[],
      codigo: string,
      mensaje: string,
      servicios: { id: string; nombre: string; texto?: string }[],
    ) =>
      punto(
        lista,
        codigo,
        mensaje,
        servicios.map((s) => s.nombre),
        en('/admin/servicios'),
        servicios.length,
        servicios.map((s) => servicio(s.id, s.texto ?? s.nombre)),
      );

    // Servicios sin finalizar.
    const activos = await bd
      .selectFrom('servicio as s')
      .leftJoin('moto as m', 'm.id', 's.moto_id')
      .select([
        // Quien espera en la fila no tiene moto: se nombra por el cliente.
        sql<string>`coalesce(m.nombre::text, 'En fila: ' || coalesce(s.cliente_nombre, 'sin nombre'))`.as(
          'nombre',
        ),
        's.id',
        's.estado',
      ])
      .where('s.jornada_id', '=', jornadaId)
      .where('s.estado', 'in', ['vendido', 'pagado', 'en_agua'])
      .orderBy('nombre')
      .execute();
    for (const estado of ['en_agua', 'pagado', 'vendido'] as const) {
      const enEstado = activos.filter((a) => a.estado === estado);
      if (enEstado.length > 0) {
        deServicios(
          bloqueantes,
          `SERVICIOS_${estado.toUpperCase()}`,
          `${plural(enEstado.length, 'servicio', 'servicios')} ${ESTADOS_ACTIVOS[estado]}: ${enEstado.map((a) => a.nombre).join(', ')}`,
          enEstado,
        );
      }
    }
    // Servicios finalizados con saldo.
    const conSaldo = (await serviciosConSaldo(bd, jornadaId)).filter(
      (s) => s.estado === 'finalizado' || s.estado === 'liquidado',
    );
    if (conSaldo.length > 0) {
      const motos = conSaldo.map((s) => s.moto);
      deServicios(
        bloqueantes,
        'SALDOS_PENDIENTES',
        `${plural(motos.length, 'servicio finalizado', 'servicios finalizados')} con saldo distinto de $0: ${motos.join(', ')}`,
        conSaldo.map((s) => ({
          id: s.id,
          nombre: s.moto,
          texto: s.saldo.startsWith('-')
            ? `${s.moto}: devolver ${pesos(s.saldo.slice(1))} al cliente`
            : `${s.moto}: cobrar ${pesos(s.saldo)}`,
        })),
      );
    }
    // Novedades reportadas (las de descuadre van con la caja).
    const novedades = await bd
      .selectFrom('novedad as n')
      .innerJoin('tipo_novedad as t', 't.id', 'n.tipo_novedad_id')
      .leftJoin('moto as m', 'm.id', 'n.moto_id')
      .select(['n.id', 't.nombre as tipo', 't.codigo', 'm.nombre as moto', 'n.servicio_id'])
      .where('n.jornada_id', '=', jornadaId)
      .where('n.estado', '=', 'reportada')
      .orderBy('n.reportado_en')
      .execute();
    // Una devolución se resuelve en su servicio, registrando el dinero que se entregó (RF-074).
    const porDevolver = new Set(conSaldo.filter((s) => s.saldo.startsWith('-')).map((s) => s.id));
    const casoNovedad = (n: (typeof novedades)[number]): CasoVerificacion => {
      const texto = n.moto ? `${n.tipo} · ${n.moto}` : n.tipo;
      return n.codigo === 'devolucion' && n.servicio_id && porDevolver.has(n.servicio_id)
        ? servicio(n.servicio_id, texto)
        : { texto, enlace: `${en('/admin/gastos-novedades')}&novedad=${n.id}` };
    };
    const operativas = novedades.filter((n) => n.codigo !== 'descuadre');
    if (operativas.length > 0) {
      const detalle = operativas.map((n) => (n.moto ? `${n.tipo} · ${n.moto}` : n.tipo));
      punto(
        bloqueantes,
        'NOVEDADES_REPORTADAS',
        `${plural(detalle.length, 'novedad', 'novedades')} sin resolver: ${detalle.join(', ')}`,
        detalle,
        `${en('/admin/gastos-novedades')}&pestana=novedades`,
        detalle.length,
        operativas.map(casoNovedad),
      );
    }
    // Tanqueos sin aprobar y precio real.
    const tanqueos = await bd
      .selectFrom('tanqueo as t')
      .innerJoin('moto as m', 'm.id', 't.moto_id')
      .select(['m.nombre', 't.aprobado_en'])
      .where('t.jornada_id', '=', jornadaId)
      .where('t.anulado', '=', false)
      .orderBy('m.nombre')
      .execute();
    const sinAprobar = tanqueos.filter((t) => !t.aprobado_en).map((t) => t.nombre);
    if (sinAprobar.length > 0) {
      punto(
        bloqueantes,
        'TANQUEOS_SIN_APROBAR',
        `${plural(sinAprobar.length, 'tanqueo', 'tanqueos')} sin aprobar: ${[...new Set(sinAprobar)].join(', ')}`,
        sinAprobar,
        en('/admin/gasolina'),
      );
    }
    if (tanqueos.length > 0 && extra.precio_real_galon === null) {
      punto(
        bloqueantes,
        'PRECIO_REAL_FALTANTE',
        'Falta el precio real del galón del día',
        [],
        `${en('/admin/gasolina')}&pestana=compras`,
        1,
      );
    }
    // Horómetro del cierre, con su foto, de cada moto que lo tiene de la apertura.
    const uso = await usoDeMotos(bd, jornadaId);
    if (base.snapshot.parametros['horometro.obligatorio']) {
      const sinFinal = uso
        .filter((m) => m.horometro_inicial !== null && m.horometro_final === null)
        .map((m) => m.moto.nombre);
      if (sinFinal.length > 0) {
        punto(
          bloqueantes,
          'HOROMETRO_PENDIENTE',
          `Falta el horómetro del cierre, con foto, de: ${sinFinal.join(', ')}`,
          sinFinal,
          '/admin/operacion',
        );
      }
    }
    // Dispositivos de la jornada con operaciones sin sincronizar (RF-063). Bloquean hasta que lleguen o el
    // jefe de playa los confirme (RF-042); la confirmación cubre el número de pendientes que aceptó.
    const dispositivos = await this.dispositivos(jornadaId);
    const conPendientes = dispositivos.filter((d) => d.pendientes > 0);
    const sinConfirmar = conPendientes.filter(
      (d) => d.pendientes > (d.confirmacion?.pendientes ?? 0),
    );
    const confirmados = conPendientes.filter((d) => !sinConfirmar.includes(d));
    const conCantidad = (lista: typeof conPendientes) =>
      lista.map((d) => `${d.nombre} (${d.pendientes})`);
    if (sinConfirmar.length > 0) {
      const detalle = conCantidad(sinConfirmar);
      punto(
        bloqueantes,
        'DISPOSITIVOS_PENDIENTES',
        `${plural(sinConfirmar.length, 'dispositivo', 'dispositivos')} con operaciones sin sincronizar: ${detalle.join(', ')}`,
        detalle,
        null,
      );
    }
    if (confirmados.length > 0) {
      const detalle = conCantidad(confirmados);
      punto(
        advertencias,
        'DISPOSITIVOS_CONFIRMADOS',
        `Se cierra con operaciones sin sincronizar, confirmadas por ${[...new Set(confirmados.map((d) => d.confirmacion!.por))].join(' y ')}: ${detalle.join(', ')}`,
        detalle,
        null,
      );
    }

    // Caja.
    const caja = await leerCaja(bd, jornadaId);
    const tolerancia = toleranciaDe(base.snapshot);
    const descuadres = caja.medios.filter((m) => hayDescuadre(m, tolerancia));
    const sinNovedad = descuadres.filter((m) => !m.novedad).map((m) => m.medio.nombre);
    if (sinNovedad.length > 0) {
      punto(
        bloqueantes,
        'DESCUADRE_SIN_NOVEDAD',
        `Descuadre sin novedad en: ${sinNovedad.join(', ')}`,
        sinNovedad,
        en('/admin/caja'),
      );
    }
    if (conCaja) {
      if (!arqueoCompleto(caja)) {
        const faltan = caja.medios
          .filter(
            (m) =>
              m.conMovimiento && (m.contado === null || (m.medio.requiereSoporte && !m.soporteId)),
          )
          .map((m) => m.medio.nombre);
        punto(
          bloqueantes,
          'ARQUEO_INCOMPLETO',
          caja.cierreId ? `Arqueo incompleto: ${faltan.join(', ')}` : 'Falta el arqueo de la caja',
          faltan,
          en('/admin/caja'),
          Math.max(faltan.length, 1),
        );
      }
      const porAprobar = descuadres
        .filter((m) => m.novedad && m.novedad.estado !== 'aprobada')
        .map((m) => m.medio.nombre);
      if (porAprobar.length > 0) {
        punto(
          bloqueantes,
          'DESCUADRE_POR_APROBAR',
          `Novedad de descuadre sin aprobar por el administrador: ${porAprobar.join(', ')}`,
          porAprobar,
          `${en('/admin/gastos-novedades')}&pestana=novedades`,
          porAprobar.length,
          novedades
            .filter((n) => n.codigo === 'descuadre')
            .map((n) => ({ ...casoNovedad(n), texto: n.tipo })),
        );
      }
    }

    // Cálculo de la liquidación.
    let calculo: Calculo | null = null;
    let errorCalculo: string | null = null;
    try {
      calculo = await this.cargador.liquidar(jornadaId);
    } catch (error) {
      if (!(error instanceof ErrorNegocio)) throw error;
      errorCalculo = error.message;
      punto(bloqueantes, 'LIQUIDACION_INVALIDA', error.message, [], en('/admin/liquidaciones'), 1);
    }
    if (calculo && calculo.excedidos.size > 0) {
      const nombres = [...calculo.excedidos].map((id) => calculo!.datos.empleados.get(id) ?? id);
      punto(
        bloqueantes,
        'AHORRO_SUPERA_NETO',
        `Ahorro mayor que el pago neto: ${nombres.join(', ')}`,
        nombres,
        en('/admin/liquidaciones'),
      );
    }

    const vencidos = calculo ? repartosVencidos(calculo) : [];
    if (vencidos.length > 0) {
      punto(
        bloqueantes,
        'REPARTO_POR_REVISAR',
        mensajeRepartoVencido(vencidos),
        vencidos,
        en('/admin/liquidaciones'),
      );
    }
    if (calculo && sinRepartir(calculo)) {
      punto(
        bloqueantes,
        'COMISION_SIN_REPARTIR',
        MENSAJE_SIN_REPARTIR(calculo),
        [],
        en('/admin/liquidaciones'),
        1,
      );
    }

    // Advertencias: motoristas sin firmar y horas corregidas en la revisión.
    if (calculo) {
      const sinFirma = calculo.salida.motoristas
        .filter((m) => !calculo!.datos.motoristas.get(m.motoristaId)?.firmadoEn)
        .map((m) => calculo!.datos.empleados.get(m.motoristaId) ?? m.motoristaId);
      if (sinFirma.length > 0) {
        punto(
          advertencias,
          'MOTORISTAS_SIN_FIRMA',
          `${plural(sinFirma.length, 'motorista', 'motoristas')} sin firmar su día: ${sinFirma.join(', ')}`,
          sinFirma,
          en('/admin/liquidaciones'),
        );
      }
    }
    // Dron de los contratos frente a lo registrado: se registra solo al vender, salvo que el operador cobre por
    // su cuenta o que alguien haya anulado el registro.
    const dron = await bd
      .selectNoFrom([
        sql<string>`(SELECT coalesce(sum(c.valor_dron), 0)::text FROM alquiler.contrato c
                      JOIN alquiler.servicio s ON s.id = c.servicio_id
                     WHERE c.jornada_id = ${jornadaId} AND s.estado <> 'anulado')`.as('contratado'),
        sql<string>`(SELECT coalesce(sum(r.valor_producido), 0)::text FROM alquiler.registro_dron r
                     WHERE r.jornada_id = ${jornadaId} AND NOT r.anulado)`.as('registrado'),
      ])
      .executeTakeFirstOrThrow();
    if (new Decimal(dron.contratado).greaterThan(dron.registrado)) {
      punto(
        advertencias,
        'DRON_SIN_REGISTRAR',
        `Los contratos suman ${pesos(dron.contratado)} de dron y hay ${pesos(dron.registrado)} registrados`,
        [],
        en('/admin/dron'),
        1,
      );
    }
    const sinAcompanante = await bd
      .selectFrom('servicio as s')
      .leftJoin('moto as m', 'm.id', 's.moto_id')
      .select(['s.id', sql<string>`coalesce(m.nombre::text, 'En fila')`.as('nombre')])
      .where('s.jornada_id', '=', jornadaId)
      .where('s.estado', '<>', 'anulado')
      .where('s.con_menor', '=', true)
      .where('s.motorista_menor_id', 'is', null)
      .execute();
    if (sinAcompanante.length > 0) {
      deServicios(
        advertencias,
        'MENOR_SIN_MOTORISTA',
        `Falta indicar qué motorista acompañó al menor de edad en: ${sinAcompanante.map((s) => s.nombre).join(', ')}`,
        sinAcompanante,
      );
    }
    const corregidas = await bd
      .selectFrom('servicio as s')
      .innerJoin('moto as m', 'm.id', 's.moto_id')
      .select(['s.id', 'm.nombre'])
      .where('s.jornada_id', '=', jornadaId)
      .where('s.estado', '<>', 'anulado')
      .where((eb) =>
        eb.or([eb('s.salida_origen', '=', 'revision'), eb('s.llegada_origen', '=', 'revision')]),
      )
      .execute();
    if (corregidas.length > 0) {
      deServicios(
        advertencias,
        'HORAS_CORREGIDAS',
        `${plural(corregidas.length, 'servicio', 'servicios')} con horas corregidas en la revisión: ${corregidas.map((c) => c.nombre).join(', ')}`,
        corregidas,
      );
    }

    const resumen = calculo ? resumenFinal(calculo) : RESUMEN_VACIO;
    const hash = huella({
      jornada_id: jornadaId,
      fecha: base.fecha,
      version: jornada.versionLiquidacion + 1,
      hash_calculo: calculo?.salida.hashCalculo ?? null,
      caja: caja.medios.map((m) => ({
        medio_pago_id: m.medio.id,
        esperado: aTexto(m.esperado),
        contado: m.contado ? aTexto(m.contado) : null,
      })),
      resumen_final: resumen,
    });
    return {
      jornada,
      calculo,
      errorCalculo,
      resumen,
      hash,
      bloqueantes,
      advertencias,
      dispositivos,
      uso,
    };
  }

  /**
   * Dispositivos que registraron algo en la jornada y los que reportaron pendientes desde ese día: un
   * celular que solo trabajó sin señal aún no tiene registros en el servidor.
   */
  async dispositivos(jornadaId: string): Promise<VerificacionCierre['dispositivos']> {
    const r = await sql<{
      id: string;
      nombre: string;
      usuario: string | null;
      pendientes: number;
      ultimo_latido: Date | null;
      confirmado_por: string | null;
      confirmado_en: Date | null;
      confirmados: number | null;
      motivo: string | null;
    }>`
      SELECT d.id, d.nombre, u.nombre_completo AS usuario, d.pendientes, d.ultimo_latido,
             c.confirmado_en, c.pendientes AS confirmados, c.motivo, uc.nombre_completo AS confirmado_por
        FROM alquiler.dispositivo d
        JOIN alquiler.jornada j ON j.id = ${jornadaId}
        LEFT JOIN alquiler.usuario u ON u.id = d.usuario_id
        LEFT JOIN alquiler.dispositivo_confirmacion c
               ON c.dispositivo_id = d.id AND c.jornada_id = j.id
        LEFT JOIN alquiler.usuario uc ON uc.id = c.confirmado_por
       WHERE (d.pendientes > 0 AND d.ultimo_latido >= j.abierta_en) OR d.id IN (
         SELECT dispositivo_id FROM alquiler.servicio WHERE jornada_id = ${jornadaId}
         UNION SELECT dispositivo_id FROM alquiler.pago WHERE jornada_id = ${jornadaId}
         UNION SELECT dispositivo_id FROM alquiler.tanqueo WHERE jornada_id = ${jornadaId}
         UNION SELECT dispositivo_id FROM alquiler.gasto WHERE jornada_id = ${jornadaId}
         UNION SELECT dispositivo_id FROM alquiler.novedad WHERE jornada_id = ${jornadaId})
       ORDER BY d.nombre`.execute(this.unidad.bd);
    return r.rows.map((d) => ({
      id: d.id,
      nombre: d.nombre,
      usuario: d.usuario,
      pendientes: Number(d.pendientes),
      ultimo_latido: d.ultimo_latido ? new Date(d.ultimo_latido).toISOString() : null,
      confirmacion: d.confirmado_en
        ? {
            por: d.confirmado_por!,
            en: new Date(d.confirmado_en).toISOString(),
            pendientes: Number(d.confirmados),
            motivo: d.motivo!,
          }
        : null,
    }));
  }

  /** Firmas vigentes de la versión en curso, en orden. */
  async firmas(jornadaId: string, version: number): Promise<FirmaCierre[]> {
    const filas = await this.unidad.bd
      .selectFrom('firma_jornada as f')
      .innerJoin('usuario as u', 'u.id', 'f.usuario_id')
      .select([
        'f.etapa',
        'f.usuario_id',
        'u.nombre_completo as nombre',
        'u.rol',
        'f.firmado_en',
        'f.hash_resumen',
        'f.comentario',
      ])
      .where('f.jornada_id', '=', jornadaId)
      .where('f.version_liquidacion', '=', version)
      .where('f.vigente', '=', true)
      .orderBy('f.firmado_en')
      .execute();
    return filas.map((f) => ({
      etapa: f.etapa,
      firmante: { id: f.usuario_id, nombre: f.nombre },
      firmado_en: new Date(f.firmado_en).toISOString(),
      hash_resumen: f.hash_resumen,
      comentario: f.comentario,
      excepcion:
        f.rol !== ROL_ETAPA[f.etapa] ||
        filas.filter((x) => x.usuario_id === f.usuario_id).length > 1,
    }));
  }

  /** Hay otro usuario activo con el rol, distinto de `usuarioId`. */
  async hayOtroActivo(rol: UsuarioSesion['rol'], usuarioId: string): Promise<boolean> {
    const fila = await this.unidad.bd
      .selectFrom('usuario')
      .select('id')
      .where('rol', '=', rol)
      .where('activo', '=', true)
      .where('id', '<>', usuarioId)
      .limit(1)
      .executeTakeFirst();
    return !!fila;
  }
}

export const sumaDecimal = (xs: Decimal[]) => xs.reduce((t, x) => t.plus(x), new Decimal(0));
