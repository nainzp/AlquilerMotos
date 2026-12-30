// T090 · Apertura de la jornada, estado completo y reasignaciones (RF-006, RF-007, RF-003).
import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type {
  JornadaHistorial,
  CambioMotoJornada,
  CambioMotoristas,
  ConsultaJornadas,
  EstadoJornadaActual,
  JornadaApertura,
  LecturaMotoEntrada,
  UltimosHorometros,
  JornadaRespuesta,
  MotoJornada,
  MotoristasJornada,
  Paginado,
  SnapshotEstadoJornada,
  SnapshotJornada,
} from '@malibu/contratos';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { ErrorAcceso, ErrorNegocio } from '../../comun/errores.js';
import { fechaLocal } from '../../comun/fecha.js';
import { desplazamiento, iso, noEncontrado } from '../../comun/listados.js';
import { alcanceDe } from '../../comun/permisos.js';
import { exigirAdjuntos } from '../../comun/registros.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { CONFIG, type Configuracion } from '../../config.js';
import { TiempoRealGateway } from '../../tiempo-real/tiempo-real.gateway.js';
import { SnapshotService } from '../configuracion/snapshot.service.js';
import { NotificacionesService } from '../notificaciones/notificaciones.service.js';
import { EventosOperacion } from '../servicios/eventos.service.js';
import { plantillaVigente } from '../contrato/plantilla.js';
import {
  ServiciosLectura,
  minutosHorometro,
  motoristasDeJornada,
  motosDeJornada,
} from '../servicios/lectura.service.js';
import { alertaDe } from '../../planificador/alertas.js';
import { exigirAbierta, jornadaActual, jornadaPorId } from './jornada-actual.js';
import { CambiosLiquidacion } from '../liquidacion/cambios.service.js';

/** Empleados activos con el cargo pedido; los demás ids se devuelven como inválidos. */
async function invalidos(
  bd: UnidadDeTrabajo['bd'],
  ids: string[],
  cargo: 'motorista' | 'planillero',
): Promise<string[]> {
  if (ids.length === 0) return [];
  const validos = await bd
    .selectFrom('empleado')
    .select('id')
    .where('id', 'in', ids)
    .where('cargo', '=', cargo)
    .where('activo', '=', true)
    .execute();
  const ok = new Set(validos.map((v) => v.id));
  return ids.filter((id) => !ok.has(id));
}

export async function exigirEmpleado(
  bd: UnidadDeTrabajo['bd'],
  id: string,
  cargo: 'motorista' | 'planillero',
): Promise<void> {
  if ((await invalidos(bd, [id], cargo)).length > 0) {
    throw cargo === 'motorista'
      ? new ErrorNegocio(
          422,
          'MOTORISTA_INVALIDO',
          'El motorista no existe, no está activo o no tiene ese cargo',
        )
      : new ErrorNegocio(
          422,
          'PLANILLERO_INVALIDO',
          'La planillera no existe, no está activa o no tiene ese cargo',
        );
  }
}

async function exigirMotoristas(bd: UnidadDeTrabajo['bd'], ids: string[]): Promise<void> {
  const malos = await invalidos(bd, ids, 'motorista');
  if (malos.length > 0) {
    throw new ErrorNegocio(
      422,
      'MOTORISTA_INVALIDO',
      'Hay motoristas que no existen, no están activos o no tienen ese cargo',
      malos.map((id) => ({ campo: 'motoristas', mensaje: id })),
    );
  }
}

@Injectable()
export class JornadasService {
  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly snapshots: SnapshotService,
    private readonly notificaciones: NotificacionesService,
    private readonly lectura: ServiciosLectura,
    private readonly eventos: EventosOperacion,
    private readonly cambios: CambiosLiquidacion,
    private readonly tiempoReal: TiempoRealGateway,
    @Inject(CONFIG) private readonly config: Configuracion,
  ) {}

  hoy(): string {
    return fechaLocal(this.config.TZ_NEGOCIO);
  }

  private consulta() {
    return this.unidad.bd
      .selectFrom('jornada as j')
      .innerJoin('usuario as u', 'u.id', 'j.abierta_por')
      .leftJoin('empleado as p', 'p.id', 'j.planillero_id')
      .select([
        'j.id',
        sql<string>`to_char(j.fecha, 'YYYY-MM-DD')`.as('fecha'),
        'j.estado',
        'j.version',
        'j.version_liquidacion',
        'j.planillero_id',
        'p.nombre_completo as planillero',
        'u.nombre_completo as abierta_por',
        'j.abierta_en',
        'j.cerrada_en',
        'j.apertura_forzada_motivo',
      ]);
  }

  private static armar(
    j: Awaited<ReturnType<ReturnType<JornadasService['consulta']>['execute']>>[number],
  ): JornadaRespuesta {
    return {
      id: j.id,
      fecha: j.fecha,
      estado: j.estado,
      version: j.version,
      version_liquidacion: j.version_liquidacion,
      planillero: j.planillero_id ? { id: j.planillero_id, nombre: j.planillero ?? '' } : null,
      abierta_por: j.abierta_por,
      abierta_en: iso(j.abierta_en)!,
      cerrada_en: iso(j.cerrada_en),
      apertura_forzada_motivo: j.apertura_forzada_motivo,
    };
  }

  async obtener(id: string): Promise<JornadaRespuesta> {
    const j = await this.consulta().where('j.id', '=', id).executeTakeFirst();
    if (!j) throw noEncontrado('La jornada');
    return JornadasService.armar(j);
  }

  async abrir(usuario: UsuarioSesion, a: JornadaApertura): Promise<JornadaRespuesta> {
    const bd = this.unidad.bd;
    const hoy = this.hoy();
    const existente = await bd
      .selectFrom('jornada')
      .select('id')
      .where(sql<boolean>`fecha = ${hoy}::date`)
      .executeTakeFirst();
    if (existente) {
      throw new ErrorNegocio(409, 'JORNADA_EXISTENTE', 'La jornada de hoy ya está abierta', [
        { campo: 'jornada_id', mensaje: existente.id },
      ]);
    }
    const anterior = await bd
      .selectFrom('jornada')
      .select(sql<string>`to_char(fecha, 'YYYY-MM-DD')`.as('fecha'))
      .where('estado', '<>', 'cerrada')
      .where(sql<boolean>`fecha < ${hoy}::date`)
      .orderBy('fecha', 'desc')
      .executeTakeFirst();
    if (anterior) {
      if (!a.forzar_motivo) {
        throw new ErrorNegocio(
          409,
          'JORNADA_ANTERIOR_ABIERTA',
          `La jornada del ${anterior.fecha} no está cerrada: el administrador puede forzar la apertura con un motivo`,
        );
      }
      if (usuario.rol !== 'administrador') {
        throw new ErrorAcceso(
          'SOLO_ADMINISTRADOR',
          'Solo el administrador puede forzar la apertura',
        );
      }
    }

    const motoIds = a.motos.map((m) => m.moto_id);
    const activas = await bd
      .selectFrom('moto')
      .select('id')
      .where('id', 'in', motoIds)
      .where('activo', '=', true)
      .execute();
    const ok = new Set(activas.map((m) => m.id));
    const inactivas = motoIds.filter((id) => !ok.has(id));
    if (inactivas.length > 0) {
      throw new ErrorNegocio(
        422,
        'MOTO_INACTIVA',
        'Hay motos que no existen o no están activas',
        inactivas.map((id) => ({ campo: 'motos', mensaje: id })),
      );
    }
    await exigirMotoristas(bd, a.motoristas);
    await exigirEmpleado(bd, a.planillero_id, 'planillero');

    const snapshot = await this.snapshots.vigente(hoy);
    const sinHorometro = a.motos.filter((m) => !m.horometro);
    if (snapshot.parametros['horometro.obligatorio'] && sinHorometro.length > 0) {
      throw new ErrorNegocio(
        422,
        'HOROMETRO_REQUERIDO',
        'Anote el horómetro de cada moto con su foto',
        sinHorometro.map((m) => ({ campo: 'motos', mensaje: m.moto_id })),
      );
    }
    await exigirAdjuntos(
      bd,
      a.motos.map((m) => m.horometro_foto_id),
      'foto_horometro',
    );
    const forzada = anterior ? (a.forzar_motivo ?? null) : null;
    const jornada = await bd
      .insertInto('jornada')
      .values({
        fecha: sql<Date>`${hoy}::date`,
        planillero_id: a.planillero_id,
        parametros_snapshot: JSON.stringify(snapshot),
        abierta_por: usuario.id,
        apertura_forzada_motivo: forzada,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await bd
      .insertInto('jornada_moto')
      .values(
        a.motos.map((m) => ({
          jornada_id: jornada.id,
          moto_id: m.moto_id,
          gasolina_inicial_pct: m.gasolina_inicial_pct,
          horometro_inicial: m.horometro ?? null,
          horometro_inicial_foto_id: m.horometro_foto_id ?? null,
        })),
      )
      .execute();
    for (const m of a.motos) if (m.horometro) await this.actualizarCatalogo(m.moto_id, m.horometro);
    await bd
      .insertInto('jornada_motorista')
      .values(a.motoristas.map((id) => ({ jornada_id: jornada.id, empleado_id: id })))
      .execute();
    if (forzada) {
      await this.notificaciones.crear({
        rol_destino: 'administrador',
        tipo: 'apertura_forzada',
        titulo: 'Jornada abierta con la anterior sin cerrar',
        cuerpo: `La jornada del ${anterior!.fecha} sigue sin cerrar. Motivo: ${forzada}`.slice(
          0,
          500,
        ),
        jornada_id: jornada.id,
      });
    }
    const respuesta = await this.obtener(jornada.id);
    this.unidad.alConfirmar(() => this.tiempoReal.incorporarAJornada(jornada.id));
    this.eventos.jornada({
      id: respuesta.id,
      estado: respuesta.estado,
      version: respuesta.version,
      version_liquidacion: respuesta.version_liquidacion,
    });
    return respuesta;
  }

  async actual(): Promise<JornadaRespuesta> {
    return this.obtener((await jornadaActual(this.unidad.bd, this.hoy())).id);
  }

  private static proyectarSnapshot(
    usuario: UsuarioSesion,
    s: SnapshotJornada,
  ): SnapshotEstadoJornada {
    if (alcanceDe(usuario.rol, 'M01', 'L') === 'todo') return s;
    const p = s.parametros;
    const conGasolina = alcanceDe(usuario.rol, 'M10', 'C') !== null;
    return {
      fecha: s.fecha,
      planes: s.planes,
      tramos_planillera: [],
      porcentaje_empresa_por_moto: {},
      parametros: {
        'motorista.retiene_ahorro': p['motorista.retiene_ahorro'],
        'tarifa.valor_minuto': p['tarifa.valor_minuto'],
        'tarifa.repite_bloque_60': p['tarifa.repite_bloque_60'],
        'exceso.tolerancia_minutos': p['exceso.tolerancia_minutos'],
        'exceso.redondeo': p['exceso.redondeo'],
        'alerta.minutos_previos': p['alerta.minutos_previos'],
        ...(p['alerta.repetir_minutos'] !== undefined
          ? { 'alerta.repetir_minutos': p['alerta.repetir_minutos'] }
          : {}),
        ...(p['horometro.obligatorio'] !== undefined
          ? { 'horometro.obligatorio': p['horometro.obligatorio'] }
          : {}),
        'salida.permite_sin_pago': p['salida.permite_sin_pago'],
        ...(conGasolina ? { 'gasolina.precio_fijo_galon': p['gasolina.precio_fijo_galon'] } : {}),
        ...(p['clientes.meses_anonimizacion'] !== undefined
          ? { 'clientes.meses_anonimizacion': p['clientes.meses_anonimizacion'] }
          : {}),
        ...(p['contrato.obligatorio'] !== undefined
          ? { 'contrato.obligatorio': p['contrato.obligatorio'] }
          : {}),
      },
    };
  }

  async estado(usuario: UsuarioSesion): Promise<EstadoJornadaActual> {
    const bd = this.unidad.bd;
    const vigente = await jornadaActual(bd, this.hoy());
    const alcanceServicios = alcanceDe(usuario.rol, 'M07', 'L') ?? 'propio';
    const [
      jornada,
      motos,
      motoristas,
      servicios,
      medios,
      tiposGasto,
      tiposNovedad,
      motivosCambio,
      plantilla,
    ] = await Promise.all([
      this.obtener(vigente.id),
      motosDeJornada(bd, vigente.id),
      motoristasDeJornada(bd, vigente.id),
      this.lectura.deJornada(vigente.id, usuario, alcanceServicios),
      bd
        .selectFrom('medio_pago')
        .select(['id', 'nombre', 'es_efectivo', 'requiere_referencia', 'recargo_pct'])
        .where('activo', '=', true)
        .orderBy('orden')
        .orderBy('id')
        .execute(),
      bd
        .selectFrom('tipo_gasto')
        .select(['id', 'codigo', 'nombre', 'columna_liquidacion'])
        .where('activo', '=', true)
        .orderBy('id')
        .execute(),
      bd
        .selectFrom('tipo_novedad')
        .select(['id', 'codigo', 'nombre', 'requiere_foto', 'permite_ajuste_valor'])
        .where('activo', '=', true)
        .orderBy('id')
        .execute(),
      bd
        .selectFrom('motivo_cambio_moto')
        .select(['id', 'nombre', 'a_mantenimiento'])
        .where('activo', '=', true)
        .orderBy('id')
        .execute(),
      alcanceDe(usuario.rol, 'M07', 'C') ? plantillaVigente(bd) : null,
    ]);
    const ahora = Date.now();
    const previos = vigente.snapshot.parametros['alerta.minutos_previos'];
    const alertas = servicios
      .filter((s) => s.estado === 'en_agua' && s.salida_en)
      .map((s) =>
        alertaDe(
          {
            servicio_id: s.id,
            moto_id: s.moto!.id,
            salida_en: new Date(s.salida_en!),
            minutos_contratados: s.minutos_contratados,
          },
          previos,
          ahora,
        ),
      )
      .filter((a) => a !== null);
    return {
      jornada,
      motos,
      motoristas,
      servicios,
      snapshot: JornadasService.proyectarSnapshot(usuario, vigente.snapshot),
      alertas,
      medios_pago: medios,
      tipos_gasto: tiposGasto.map((t) => ({
        ...t,
        columna_liquidacion: t.columna_liquidacion as 'otros_playa' | 'almuerzo' | null,
      })),
      tipos_novedad: tiposNovedad,
      motivos_cambio_moto: motivosCambio,
      contrato_plantilla: plantilla,
      hora_servidor: new Date(ahora).toISOString(),
      version: jornada.version,
    };
  }

  /** O-19: la jornada con sus servicios, lo vendido, la diferencia de caja y quién la cerró. */
  async listar(usuario: UsuarioSesion, c: ConsultaJornadas): Promise<Paginado<JornadaHistorial>> {
    const veCifras = alcanceDe(usuario.rol, 'M14', 'L') !== null;
    let q = this.consulta().select([
      sql<string>`(SELECT count(*) FROM alquiler.servicio s
                     WHERE s.jornada_id = j.id AND s.estado <> 'anulado')`.as('servicios'),
      sql<string>`(SELECT coalesce(sum(s.valor_total), 0)::numeric(14,2)::text
                     FROM alquiler.servicio s
                     WHERE s.jornada_id = j.id AND s.estado <> 'anulado')`.as('vendido'),
      sql<string | null>`(SELECT c.diferencia_total::numeric(14,2)::text
                     FROM alquiler.cierre_caja c WHERE c.jornada_id = j.id)`.as('diferencia_caja'),
      sql<string | null>`(SELECT uc.nombre_completo FROM alquiler.firma_jornada f
                     JOIN alquiler.usuario uc ON uc.id = f.usuario_id
                     WHERE f.jornada_id = j.id AND f.etapa = 'aprobacion'
                       AND f.version_liquidacion = j.version_liquidacion AND j.estado = 'cerrada'
                     ORDER BY f.firmado_en DESC LIMIT 1)`.as('cerrada_por'),
    ]);
    if (c.desde) q = q.where(sql<boolean>`j.fecha >= ${c.desde}::date`);
    if (c.hasta) q = q.where(sql<boolean>`j.fecha <= ${c.hasta}::date`);
    if (c.estado) q = q.where('j.estado', '=', c.estado);
    const [filas, total] = await Promise.all([
      q
        .orderBy('j.fecha', 'desc')
        .limit(c.tamano)
        .offset(desplazamiento(c.pagina, c.tamano))
        .execute(),
      q
        .clearSelect()
        .select((eb) => eb.fn.countAll<string>().as('n'))
        .executeTakeFirstOrThrow(),
    ]);
    return {
      datos: filas.map((f) => ({
        ...JornadasService.armar(f),
        servicios: Number(f.servicios),
        vendido: veCifras ? f.vendido : null,
        diferencia_caja: veCifras ? f.diferencia_caja : null,
        cerrada_por: f.cerrada_por,
      })),
      total: Number(total.n),
      pagina: c.pagina,
      tamano: c.tamano,
    };
  }

  async cambiarMoto(jornadaId: string, motoId: string, c: CambioMotoJornada): Promise<MotoJornada> {
    const bd = this.unidad.bd;
    exigirAbierta(await jornadaPorId(bd, jornadaId));
    const jm = await bd
      .selectFrom('jornada_moto')
      .select(['id', 'estado', 'observacion'])
      .where('jornada_id', '=', jornadaId)
      .where('moto_id', '=', motoId)
      .forUpdate()
      .executeTakeFirst();
    if (!jm) throw noEncontrado('La moto en la jornada');
    if (jm.estado === 'en_agua') {
      throw new ErrorNegocio(
        409,
        'MOTO_EN_AGUA',
        'La moto está en el agua: registre primero la llegada',
      );
    }
    const estado = c.estado ?? jm.estado;
    const observacion =
      c.observacion !== undefined
        ? c.observacion
        : c.estado === 'disponible'
          ? null
          : jm.observacion;
    if ((estado === 'mantenimiento' || estado === 'fuera_servicio') && !observacion) {
      throw new ErrorNegocio(
        422,
        'OBSERVACION_REQUERIDA',
        'La observación es obligatoria en mantenimiento o fuera de servicio',
      );
    }
    await bd
      .updateTable('jornada_moto')
      .set({ estado, observacion })
      .where('id', '=', jm.id)
      .execute();
    await this.eventos.moto(jornadaId, motoId);
    const [moto] = await motosDeJornada(bd, jornadaId, motoId);
    return moto!;
  }

  /** El catálogo de motos muestra siempre la última lectura. */
  private async actualizarCatalogo(motoId: string, lectura: string): Promise<void> {
    await this.unidad.bd
      .updateTable('moto')
      .set({ horometro: lectura })
      .where('id', '=', motoId)
      .execute();
  }

  /** Última lectura de cada moto activa, para sugerirla al abrir la jornada. */
  async horometros(): Promise<UltimosHorometros> {
    const hoy = this.hoy();
    const [snapshot, filas] = await Promise.all([
      this.snapshots.vigente(hoy),
      this.unidad.bd
        .selectFrom('jornada_moto as jm')
        .innerJoin('jornada as j', 'j.id', 'jm.jornada_id')
        .innerJoin('moto as m', 'm.id', 'jm.moto_id')
        .distinctOn('jm.moto_id')
        .select([
          'jm.moto_id',
          sql<string>`coalesce(jm.horometro_final, jm.horometro_inicial)::text`.as('lectura'),
          sql<string>`to_char(j.fecha, 'YYYY-MM-DD')`.as('fecha'),
        ])
        .where('m.activo', '=', true)
        .where('jm.horometro_inicial', 'is not', null)
        .orderBy('jm.moto_id')
        .orderBy('j.fecha', 'desc')
        .execute(),
    ]);
    return { obligatorio: snapshot.parametros['horometro.obligatorio'] ?? false, motos: filas };
  }

  /** La lectura al cerrar, o corregir la de la apertura. Se admite hasta que empiezan las firmas. */
  async registrarHorometro(
    jornadaId: string,
    motoId: string,
    e: LecturaMotoEntrada,
  ): Promise<MotoJornada> {
    const bd = this.unidad.bd;
    const j = await jornadaPorId(bd, jornadaId);
    if (j.estado !== 'abierta' && j.estado !== 'en_cierre') {
      throw new ErrorNegocio(
        409,
        'JORNADA_NO_ABIERTA',
        'El horómetro se anota antes de las firmas del cierre',
      );
    }
    const jm = await bd
      .selectFrom('jornada_moto')
      .select(['id', 'estado', 'horometro_inicial', 'horometro_final'])
      .where('jornada_id', '=', jornadaId)
      .where('moto_id', '=', motoId)
      .forUpdate()
      .executeTakeFirst();
    if (!jm) throw noEncontrado('La moto en la jornada');
    const invalida = (mensaje: string) =>
      new ErrorNegocio(422, 'HOROMETRO_INVALIDO', mensaje, [{ campo: 'lectura', mensaje }]);
    const esFinal = e.momento === 'final';
    const inicial = esFinal ? jm.horometro_inicial : e.lectura;
    const final = esFinal ? e.lectura : jm.horometro_final;
    if (esFinal && jm.estado === 'en_agua') {
      throw new ErrorNegocio(
        409,
        'MOTO_EN_AGUA',
        'La moto está en el agua: registre primero la llegada',
      );
    }
    if (inicial === null) throw invalida('Anote primero el horómetro de la apertura');
    const minutos = minutosHorometro(inicial, final);
    if (minutos !== null && minutos < 0) {
      throw invalida('La lectura del cierre no puede ser menor que la de la apertura');
    }
    // Un día tiene 24 horas: más que eso es un dígito de más.
    if (minutos !== null && minutos > 24 * 60) {
      throw invalida('La diferencia supera 24 horas: revise la lectura');
    }
    await exigirAdjuntos(bd, [e.foto_id], 'foto_horometro');
    await bd
      .updateTable('jornada_moto')
      .set(
        esFinal
          ? { horometro_final: e.lectura, horometro_final_foto_id: e.foto_id }
          : { horometro_inicial: e.lectura, horometro_inicial_foto_id: e.foto_id },
      )
      .where('id', '=', jm.id)
      .execute();
    if (esFinal || jm.horometro_final === null) await this.actualizarCatalogo(motoId, e.lectura);
    await this.eventos.moto(jornadaId, motoId);
    const [moto] = await motosDeJornada(bd, jornadaId, motoId);
    return moto!;
  }

  /**
   * RF-007: reemplaza la lista de motoristas del día. Se puede hasta aprobar el cierre, porque decide entre
   * cuántos se divide la bolsa (RN-11); si ya había firmas, quedan sin efecto. Quien atendió algún alquiler no
   * se quita: perdería su parte.
   */
  async cambiarMotoristas(jornadaId: string, c: CambioMotoristas): Promise<MotoristasJornada> {
    const bd = this.unidad.bd;
    // Dos cambios a la vez se ordenan aquí: el segundo ve la versión nueva.
    await bd.selectFrom('jornada').select('id').where('id', '=', jornadaId).forUpdate().execute();
    const j = await this.obtener(jornadaId);
    if (j.estado === 'cerrada') {
      throw new ErrorNegocio(
        409,
        'JORNADA_CERRADA',
        'La jornada está cerrada: use la reapertura auditada',
      );
    }
    if (j.version !== c.version) {
      throw new ErrorNegocio(
        409,
        'VERSION_DESACTUALIZADA',
        'La jornada cambió desde que la consultó: actualice y vuelva a intentar',
      );
    }
    const antes = new Set((await motoristasDeJornada(bd, jornadaId)).map((m) => m.id));
    const nuevos = c.motoristas.filter((id) => !antes.has(id));
    const salen = [...antes].filter((id) => !c.motoristas.includes(id));
    await exigirMotoristas(bd, nuevos);
    if (salen.length > 0) {
      const conServicios = await bd
        .selectFrom('empleado')
        .select('nombre_completo')
        .where('id', 'in', salen)
        .where((eb) =>
          eb.exists(
            eb
              .selectFrom('servicio as s')
              .select('s.id')
              .where((w) =>
                w.or([
                  w('s.motorista_id', '=', w.ref('empleado.id')),
                  w('s.motorista_menor_id', '=', w.ref('empleado.id')),
                ]),
              )
              .where('s.jornada_id', '=', jornadaId)
              .where('s.estado', '<>', 'anulado'),
          ),
        )
        .orderBy('nombre_completo')
        .execute();
      if (conServicios.length > 0) {
        const nombres = conServicios.map((e) => e.nombre_completo).join(', ');
        throw new ErrorNegocio(
          422,
          'MOTORISTA_CON_SERVICIOS',
          `No se puede quitar a quien ya atendió alquileres hoy: ${nombres}`,
          [{ campo: 'motoristas', mensaje: nombres }],
        );
      }
      // Sin parte en la bolsa tampoco hay de dónde retener el ahorro.
      await bd
        .updateTable('jornada_motorista')
        .set({
          en_turno: false,
          ahorro_voluntario: '0',
          firmado_en: null,
          firmado_por: null,
          hash_firma: null,
        })
        .where('jornada_id', '=', jornadaId)
        .where('empleado_id', 'in', salen)
        .execute();
    }
    if (nuevos.length > 0) {
      await bd
        .insertInto('jornada_motorista')
        .values(nuevos.map((id) => ({ jornada_id: jornadaId, empleado_id: id })))
        .onConflict((oc) =>
          oc.columns(['jornada_id', 'empleado_id']).doUpdateSet({ en_turno: true }),
        )
        .execute();
    }
    if (nuevos.length > 0 || salen.length > 0) {
      await bd
        .updateTable('jornada')
        .set((eb) => ({ version: eb('version', '+', 1) }))
        .where('id', '=', jornadaId)
        .execute();
      await this.cambios.registrar(jornadaId);
    }
    const r = await this.obtener(jornadaId);
    this.eventos.jornada({
      id: r.id,
      estado: r.estado,
      version: r.version,
      version_liquidacion: r.version_liquidacion,
    });
    return { version: r.version, motoristas: await motoristasDeJornada(bd, jornadaId) };
  }

  async cambiarPlanillera(jornadaId: string, planilleroId: string): Promise<JornadaRespuesta> {
    const bd = this.unidad.bd;
    exigirAbierta(await jornadaPorId(bd, jornadaId));
    await exigirEmpleado(bd, planilleroId, 'planillero');
    await bd
      .updateTable('jornada')
      .set((eb) => ({ planillero_id: planilleroId, version: eb('version', '+', 1) }))
      .where('id', '=', jornadaId)
      .execute();
    await this.cambios.registrar(jornadaId);
    return this.obtener(jornadaId);
  }
}
