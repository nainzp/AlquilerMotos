// T109 · Novedades (RF-028, RF-029, RN-04, 3.4-1): reporte con fotos y ajuste propuesto; la resuelve otro
// usuario (JP sin ajuste, ADM con o sin ajuste). Al aprobar un ajuste, se suma al valor del servicio y
// cambia su saldo; un saldo a favor del cliente abre una novedad de devolución. Quien no puede resolverla le avisa a
// quien sí, o esa persona digita su usuario y contraseña en el mismo equipo. El administrador resuelve las
// devoluciones aunque las haya originado él (RF-074).
import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type {
  AutorizacionNovedad,
  AvisoNovedad,
  ConsultaNovedades,
  NovedadEntrada,
  NovedadRespuesta,
  Paginado,
  ResolucionNovedad,
  Rol,
} from '@malibu/contratos';
import { Decimal, aTexto } from '@malibu/dominio';
import { type ContextoAuditoria, UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { exigirAlcance, SIN_VINCULO } from '../../comun/alcance.js';
import { ErrorAcceso, ErrorNegocio } from '../../comun/errores.js';
import { fechaLocal } from '../../comun/fecha.js';
import { desplazamiento, iso, noEncontrado } from '../../comun/listados.js';
import type { Alcance } from '../../comun/permisos.js';
import { pesos } from '../../comun/pesos.js';
import { exigirAdjuntos, exigirMedio, exigirRol, VEN_TODO } from '../../comun/registros.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { CONFIG, type Configuracion } from '../../config.js';
import { TiempoRealGateway } from '../../tiempo-real/tiempo-real.gateway.js';
import { AuthService, type Origen } from '../auth/auth.service.js';
import { jornadaActual, jornadaPorId } from '../jornadas/jornada-actual.js';
import { NotificacionesService } from '../notificaciones/notificaciones.service.js';
import { PushService } from '../notificaciones/push.service.js';
import { DevolucionesService } from '../servicios/devoluciones.service.js';
import { emitirNovedad } from '../servicios/evento-novedad.js';
import { EventosOperacion } from '../servicios/eventos.service.js';
import { type FilaServicio, ServiciosLectura, restar } from '../servicios/lectura.service.js';
import {
  centavos,
  dispositivoRegistrado,
  enTurno,
  ESTADO_INVALIDO,
  propiedad,
  propiedadEnPlaya,
} from '../servicios/reglas.js';
import { CambiosLiquidacion } from '../liquidacion/cambios.service.js';

type Bd = UnidadDeTrabajo['bd'];

/** Minutos que se esperan antes de repetir el aviso de una misma novedad. */
const ESPERA_AVISO = 10;

/** Quienes pueden resolver una novedad: un ajuste de valor o un descuadre, solo el administrador (RF-029). */
const ROLES_RESUELVEN = (soloAdministrador: boolean): readonly Rol[] =>
  soloAdministrador ? ['administrador'] : ['jefe_playa', 'administrador'];

/** Dinero por devolver en el servicio de una devolución sin resolver; sin saldo a favor, `null` (RF-074). */
const devolucionPendiente = sql<string | null>`
  CASE WHEN tn.codigo = 'devolucion' AND n.estado = 'reportada' AND n.valor_ajuste = 0
        AND s.estado NOT IN ('anulado', 'liquidado') THEN (
    SELECT nullif(greatest(
             (SELECT coalesce(sum(p.valor), 0) FROM alquiler.pago p
               WHERE NOT p.anulado AND (p.servicio_id = s.id OR p.registro_dron_id = rd.id))
             - s.valor_total - coalesce(rd.valor_producido, 0), 0), 0)::numeric(14,2)::text
      FROM (SELECT 1) uno
      LEFT JOIN alquiler.registro_dron rd ON rd.servicio_id = s.id AND NOT rd.anulado) END`;

const JORNADA_CERRADA = () => new ErrorNegocio(409, 'JORNADA_CERRADA', 'La jornada está cerrada');

function consultaNovedades(bd: Bd) {
  return bd
    .selectFrom('novedad as n')
    .innerJoin('tipo_novedad as tn', 'tn.id', 'n.tipo_novedad_id')
    .leftJoin('moto as m', 'm.id', 'n.moto_id')
    .leftJoin('servicio as s', 's.id', 'n.servicio_id')
    .leftJoin('medio_pago as mp', 'mp.id', 'n.medio_pago_id')
    .leftJoin('empleado as er', 'er.id', 'n.responsable_empleado')
    .leftJoin('usuario as ur', 'ur.id', 'n.reportado_por')
    .leftJoin('usuario as uz', 'uz.id', 'n.resuelto_por')
    .select([
      'n.id',
      'n.jornada_id',
      'tn.id as tipo_id',
      'tn.codigo as tipo_codigo',
      'tn.nombre as tipo_nombre',
      'tn.requiere_foto',
      'tn.permite_ajuste_valor',
      'm.id as moto_id',
      'm.nombre as moto_nombre',
      'm.dueno_id',
      'n.servicio_id',
      'mp.id as medio_id',
      'mp.nombre as medio_nombre',
      'er.id as responsable_id',
      'er.nombre_completo as responsable_nombre',
      'n.descripcion',
      'n.valor_ajuste',
      'n.estado',
      sql<string[]>`coalesce((SELECT json_agg(na.archivo_id ORDER BY na.archivo_id)
                     FROM alquiler.novedad_archivo na WHERE na.novedad_id = n.id), '[]'::json)`.as(
        'archivos',
      ),
      'n.reportado_en',
      'n.reportado_por',
      'ur.nombre_completo as reportado_nombre',
      'n.resuelto_en',
      'n.resuelto_por',
      'uz.nombre_completo as resuelto_nombre',
      'n.comentario_resolucion',
      devolucionPendiente.as('devolucion_pendiente'),
    ]);
}

type FilaNovedad = Awaited<ReturnType<ReturnType<typeof consultaNovedades>['execute']>>[number];

function armarNovedad(f: FilaNovedad): NovedadRespuesta {
  return {
    id: f.id,
    jornada_id: f.jornada_id,
    tipo: {
      id: f.tipo_id,
      codigo: f.tipo_codigo,
      nombre: f.tipo_nombre,
      requiere_foto: f.requiere_foto,
      permite_ajuste_valor: f.permite_ajuste_valor,
    },
    moto: f.moto_id ? { id: f.moto_id, nombre: f.moto_nombre! } : null,
    servicio_id: f.servicio_id,
    medio_pago: f.medio_id !== null ? { id: f.medio_id, nombre: f.medio_nombre! } : null,
    responsable: f.responsable_id ? { id: f.responsable_id, nombre: f.responsable_nombre! } : null,
    descripcion: f.descripcion,
    valor_ajuste: aTexto(new Decimal(f.valor_ajuste)),
    estado: f.estado,
    archivos: f.archivos,
    reportado_en: iso(f.reportado_en)!,
    reportado_por: { id: f.reportado_por, nombre: f.reportado_nombre },
    resuelto_en: iso(f.resuelto_en),
    resuelto_por: f.resuelto_por ? { id: f.resuelto_por, nombre: f.resuelto_nombre } : null,
    comentario_resolucion: f.comentario_resolucion,
    devolucion_pendiente: f.devolucion_pendiente,
  };
}

@Injectable()
export class NovedadesService {
  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly lectura: ServiciosLectura,
    private readonly eventos: EventosOperacion,
    private readonly cambios: CambiosLiquidacion,
    private readonly devoluciones: DevolucionesService,
    private readonly auth: AuthService,
    private readonly notificaciones: NotificacionesService,
    private readonly push: PushService,
    private readonly tiempoReal: TiempoRealGateway,
    @Inject(CONFIG) private readonly config: Configuracion,
  ) {}

  async obtener(id: string): Promise<NovedadRespuesta> {
    const f = await consultaNovedades(this.unidad.bd).where('n.id', '=', id).executeTakeFirst();
    if (!f) throw noEncontrado('La novedad');
    return armarNovedad(f);
  }

  private emitir(
    evento: 'novedad.creada' | 'novedad.resuelta',
    n: NovedadRespuesta,
    usuariosExtra: readonly string[] = [],
  ): void {
    emitirNovedad(
      { unidad: this.unidad, tiempoReal: this.tiempoReal },
      evento,
      n.jornada_id,
      {
        id: n.id,
        tipo: n.tipo.codigo,
        moto_id: n.moto?.id ?? null,
        servicio_id: n.servicio_id,
        estado: n.estado,
        valor_ajuste: n.valor_ajuste,
      },
      usuariosExtra,
    );
  }

  /** Pantalla de la oficina con la novedad abierta. En la playa, la campana lleva a «Por aprobar». */
  private static enlace(fecha: string, id: string): string {
    return `/admin/gastos-novedades?fecha=${fecha}&novedad=${id}`;
  }

  /** El ajuste no deja el valor del servicio por debajo de $0 (RN-04). */
  private exigirAjusteValido(s: FilaServicio, ajuste: string): void {
    if (s.estado === 'anulado') throw ESTADO_INVALIDO('El servicio está anulado');
    if (s.estado === 'liquidado') {
      throw ESTADO_INVALIDO('El servicio ya está liquidado: reabra la jornada');
    }
    const resultado = new Decimal(s.valor_total ?? 0).plus(ajuste);
    if (resultado.isNegative()) {
      throw new ErrorNegocio(
        422,
        'AJUSTE_NEGATIVO',
        `El ajuste dejaría el servicio en ${pesos(aTexto(resultado))}: el valor no puede ser menor que $0`,
        [{ campo: 'valor_ajuste', mensaje: `Mínimo ${pesos(`-${s.valor_total}`)}` }],
      );
    }
  }

  /** Registra la novedad; si el identificador ya existe (reenvío), devuelve la existente. */
  async crear(
    usuario: UsuarioSesion,
    alcance: Alcance | undefined,
    e: NovedadEntrada,
    dispositivoId: string | null,
  ): Promise<{ novedad: NovedadRespuesta; creado: boolean }> {
    const bd = this.unidad.bd;
    const previo = await bd
      .selectFrom('novedad')
      .select(['id', 'reportado_por', 'servicio_id'])
      .where('id', '=', e.id)
      .executeTakeFirst();
    if (previo) {
      if (alcance === 'propio') {
        const sPrevio = previo.servicio_id ? await this.lectura.fila(previo.servicio_id) : null;
        exigirAlcance(
          usuario,
          alcance,
          sPrevio ? propiedad(sPrevio) : { usuarioId: previo.reportado_por },
        );
      }
      return { novedad: await this.obtener(e.id), creado: false };
    }

    const tipo = await bd
      .selectFrom('tipo_novedad')
      .select(['id', 'codigo', 'nombre', 'requiere_foto', 'permite_ajuste_valor', 'activo'])
      .where('id', '=', e.tipo_novedad_id)
      .executeTakeFirst();
    if (!tipo || !tipo.activo) {
      throw new ErrorNegocio(422, 'TIPO_INVALIDO', 'El tipo de novedad no existe o no está activo');
    }

    const descuadre = tipo.codigo === 'descuadre';
    if (descuadre) {
      exigirRol(usuario, VEN_TODO);
    }

    let servicio: FilaServicio | null = null;
    if (e.servicio_id) {
      servicio = await this.lectura.fila(e.servicio_id);
      // MOT y VEN reportan sobre sus propios servicios (C propio); el motorista, también si nadie lo atiende.
      exigirAlcance(usuario, alcance, await propiedadEnPlaya(bd, usuario, servicio));
    }
    const j = servicio
      ? await jornadaPorId(bd, servicio.jornada_id)
      : await jornadaActual(bd, fechaLocal(this.config.TZ_NEGOCIO));
    if (j.estado === 'cerrada') throw JORNADA_CERRADA();

    if (servicio && e.moto_id && e.moto_id !== servicio.moto_id) {
      throw new ErrorNegocio(422, 'MOTO_NO_COINCIDE', 'La moto no es la del servicio');
    }
    const motoId = e.moto_id ?? servicio?.moto_id ?? null;
    if (alcance === 'propio' && !servicio) {
      // Los motoristas rotan: el que trabaja hoy reporta sobre cualquier moto de la jornada.
      if (usuario.rol === 'motorista' && motoId && usuario.empleadoId) {
        const deHoy = await bd
          .selectFrom('jornada_moto')
          .select('id')
          .where('jornada_id', '=', j.id)
          .where('moto_id', '=', motoId)
          .executeTakeFirst();
        if (!deHoy || !(await enTurno(bd, j.id, usuario.empleadoId))) {
          throw new ErrorAcceso(
            'FUERA_DE_ALCANCE',
            'Solo puede reportar novedades de las motos de una jornada en la que trabaja',
          );
        }
      } else {
        throw new ErrorAcceso(
          'FUERA_DE_ALCANCE',
          'Debe indicar un servicio propio o una moto de la jornada',
        );
      }
    }
    if (motoId && !servicio) {
      const m = await bd
        .selectFrom('moto')
        .select('id')
        .where('id', '=', motoId)
        .executeTakeFirst();
      if (!m) throw noEncontrado('La moto');
    }

    const ajuste = e.valor_ajuste && !new Decimal(e.valor_ajuste).isZero() ? e.valor_ajuste : null;
    if (ajuste) {
      if (!tipo.permite_ajuste_valor) {
        throw new ErrorNegocio(
          422,
          'AJUSTE_NO_PERMITIDO',
          `Las novedades «${tipo.nombre}» no admiten ajuste de valor`,
        );
      }
      if (!servicio) {
        throw new ErrorNegocio(
          422,
          'AJUSTE_REQUIERE_SERVICIO',
          'El ajuste de valor se aplica a un servicio: selecciónelo',
          [{ campo: 'servicio_id', mensaje: 'Seleccione el servicio' }],
        );
      }
      this.exigirAjusteValido(servicio, ajuste);
    }
    if (tipo.requiere_foto && e.archivos.length === 0) {
      throw new ErrorNegocio(
        422,
        'FOTO_REQUERIDA',
        `Las novedades «${tipo.nombre}» exigen al menos una foto`,
        [{ campo: 'archivos', mensaje: 'Agregue al menos una foto' }],
      );
    }
    if (descuadre && (!e.medio_pago_id || !e.responsable)) {
      // RF-041: el descuadre dice en qué medio, quién responde y por qué.
      throw new ErrorNegocio(
        422,
        'DESCUADRE_INCOMPLETO',
        'La novedad de descuadre exige el medio de pago y el responsable',
        [
          ...(e.medio_pago_id ? [] : [{ campo: 'medio_pago_id', mensaje: 'Seleccione el medio' }]),
          ...(e.responsable
            ? []
            : [{ campo: 'responsable', mensaje: 'Seleccione el responsable' }]),
        ],
      );
    }
    await exigirAdjuntos(bd, e.archivos, 'foto_novedad');
    if (e.medio_pago_id) await exigirMedio(bd, e.medio_pago_id);
    if (e.responsable) {
      const r = await bd
        .selectFrom('empleado')
        .select('id')
        .where('id', '=', e.responsable)
        .executeTakeFirst();
      if (!r) throw new ErrorNegocio(422, 'RESPONSABLE_INVALIDO', 'El responsable no existe');
    }

    await bd
      .insertInto('novedad')
      .values({
        id: e.id,
        jornada_id: j.id,
        tipo_novedad_id: tipo.id,
        moto_id: motoId,
        servicio_id: servicio?.id ?? null,
        medio_pago_id: e.medio_pago_id ?? null,
        responsable_empleado: e.responsable ?? null,
        descripcion: e.descripcion,
        valor_ajuste: ajuste ?? '0',
        reportado_por: usuario.id,
        dispositivo_id: await dispositivoRegistrado(bd, dispositivoId),
      })
      .execute();
    if (e.archivos.length > 0) {
      await bd
        .insertInto('novedad_archivo')
        .values(e.archivos.map((archivo_id) => ({ novedad_id: e.id, archivo_id })))
        .execute();
    }
    if (descuadre) {
      // Queda vinculada al arqueo del medio, si ya se guardó (RF-041).
      await bd
        .updateTable('cierre_caja_medio')
        .set({ novedad_id: e.id })
        .where('jornada_id', '=', j.id)
        .where('medio_pago_id', '=', e.medio_pago_id!)
        .execute();
    }
    const novedad = await this.obtener(e.id);
    const titulo = `Novedad: ${tipo.nombre}${novedad.moto ? ` · ${novedad.moto.nombre}` : ''}`;
    const cuerpo = e.descripcion.slice(0, 200);
    // RN-14: el descuadre lo aprueba el administrador; las demás las ven también el jefe de playa y él.
    for (const rol_destino of descuadre
      ? (['administrador'] as const)
      : (['jefe_playa', 'administrador'] as const)) {
      await this.notificaciones.crear({
        rol_destino,
        tipo: 'novedad',
        titulo,
        cuerpo,
        enlace: NovedadesService.enlace(j.fecha, e.id),
        datos: { novedad_id: e.id },
        jornada_id: j.id,
      });
    }
    if (!descuadre) {
      this.push.avisar(
        { titulo, cuerpo, enlace: '/playa', etiqueta: `novedad-${e.id}` },
        usuario.id,
      );
    }
    this.emitir('novedad.creada', novedad, alcance === 'propio' ? [usuario.id] : []);
    if (servicio) await this.eventos.servicio(servicio.id);
    await this.cambios.revisarCierre(j.id);
    return { novedad, creado: true };
  }

  /** Las novedades que el usuario puede ver: todas, o las suyas y las de sus servicios o motos. */
  private visibles(usuario: UsuarioSesion, alcance: Alcance | undefined) {
    const q = consultaNovedades(this.unidad.bd);
    if (alcance !== 'propio') return q;
    if (usuario.rol === 'dueno') {
      return q.where('m.dueno_id', '=', usuario.duenoId ?? SIN_VINCULO);
    }
    const empleado = usuario.empleadoId;
    return q.where((eb) =>
      eb.or([
        eb('n.reportado_por', '=', usuario.id),
        ...(empleado
          ? [eb('s.motorista_id', '=', empleado), eb('s.vendedor_id', '=', empleado)]
          : []),
      ]),
    );
  }

  /** Quien pide el aviso o la autorización tiene que poder ver la novedad. */
  async exigirVisible(
    usuario: UsuarioSesion,
    alcance: Alcance | undefined,
    id: string,
  ): Promise<void> {
    const n = await this.visibles(usuario, alcance).where('n.id', '=', id).executeTakeFirst();
    if (!n) throw noEncontrado('La novedad');
  }

  async listar(
    usuario: UsuarioSesion,
    alcance: Alcance | undefined,
    c: ConsultaNovedades,
  ): Promise<Paginado<NovedadRespuesta>> {
    let q = this.visibles(usuario, alcance);
    if (c.jornada_id) q = q.where('n.jornada_id', '=', c.jornada_id);
    if (c.moto_id) q = q.where('n.moto_id', '=', c.moto_id);
    if (c.servicio_id) q = q.where('n.servicio_id', '=', c.servicio_id);
    if (c.estado !== 'todas') q = q.where('n.estado', '=', c.estado);
    const [filas, total] = await Promise.all([
      q
        .orderBy('n.reportado_en', 'desc')
        .limit(c.tamano)
        .offset(desplazamiento(c.pagina, c.tamano))
        .execute(),
      q
        .clearSelect()
        .select((eb) => eb.fn.countAll<string>().as('n'))
        .executeTakeFirstOrThrow(),
    ]);
    return {
      datos: filas.map(armarNovedad),
      total: Number(total.n),
      pagina: c.pagina,
      tamano: c.tamano,
    };
  }

  /**
   * RF-029: la resuelve otra persona con su usuario y contraseña, en el equipo de quien la está atendiendo. Queda a
   * nombre de quien autoriza. La contraseña se verifica fuera de la transacción.
   */
  async autorizar(
    usuario: UsuarioSesion,
    id: string,
    a: AutorizacionNovedad,
    origen: Origen,
    auditoria: ContextoAuditoria,
  ): Promise<NovedadRespuesta> {
    const quien = await this.auth.autorizarUsuario(
      a.autorizacion,
      { ...origen, solicitadoPor: usuario.id },
      ROLES_RESUELVEN(false),
      'El usuario o la contraseña no son válidos, o esa persona no aprueba novedades',
    );
    return this.unidad.ejecutar({ ...auditoria, motivo: a.comentario }, () =>
      this.resolver(quien, id, a),
    );
  }

  /** Pide a quienes pueden resolver la novedad que la revisen. Devuelve sus nombres. */
  async avisar(usuario: UsuarioSesion, id: string): Promise<AvisoNovedad> {
    const bd = this.unidad.bd;
    // Dos avisos a la vez no se duplican.
    await bd.selectFrom('novedad').select('id').where('id', '=', id).forUpdate().execute();
    const n = await this.obtener(id);
    if (n.estado !== 'reportada') {
      throw new ErrorNegocio(409, 'NOVEDAD_RESUELTA', 'La novedad ya fue resuelta');
    }
    const reciente = await bd
      .selectFrom('notificacion')
      .select('id')
      .where('tipo', '=', 'novedad_por_aprobar')
      .where(sql<boolean>`datos->>'novedad_id' = ${id}`)
      .where(sql<boolean>`creada_en > now() - make_interval(mins => ${ESPERA_AVISO})`)
      .limit(1)
      .executeTakeFirst();
    if (reciente) {
      throw new ErrorNegocio(
        409,
        'AVISO_RECIENTE',
        `Ya se envió un aviso hace menos de ${ESPERA_AVISO} minutos`,
      );
    }
    const soloAdministrador =
      n.tipo.codigo === 'descuadre' || !new Decimal(n.valor_ajuste).isZero();
    const destinos = await bd
      .selectFrom('usuario')
      .select(['id', 'nombre_completo'])
      .where('activo', '=', true)
      .where('rol', 'in', [...ROLES_RESUELVEN(soloAdministrador)])
      .where('id', 'not in', [usuario.id, n.reportado_por.id])
      .orderBy('nombre_completo')
      .execute();
    if (destinos.length === 0) {
      throw new ErrorNegocio(
        409,
        'SIN_APROBADOR',
        `No hay otro ${soloAdministrador ? 'administrador' : 'jefe de playa ni administrador'} activo que pueda resolverla: créelo en Usuarios`,
      );
    }
    const { fecha } = await jornadaPorId(bd, n.jornada_id);
    for (const d of destinos) {
      await this.notificaciones.crear({
        usuario_id: d.id,
        tipo: 'novedad_por_aprobar',
        titulo: `Por aprobar: ${n.tipo.nombre}${n.moto ? ` · ${n.moto.nombre}` : ''}`,
        cuerpo: n.descripcion.slice(0, 200),
        enlace: NovedadesService.enlace(fecha, id),
        datos: { novedad_id: id },
        jornada_id: n.jornada_id,
      });
    }
    return { avisados: destinos.map((d) => d.nombre_completo) };
  }

  async resolver(
    usuario: Pick<UsuarioSesion, 'id' | 'rol'>,
    id: string,
    r: ResolucionNovedad,
  ): Promise<NovedadRespuesta> {
    const bd = this.unidad.bd;
    const n = await bd
      .selectFrom('novedad')
      .select([
        'id',
        'jornada_id',
        'servicio_id',
        'moto_id',
        'estado',
        'valor_ajuste',
        'reportado_por',
        sql<string>`(SELECT t.codigo FROM alquiler.tipo_novedad t WHERE t.id = tipo_novedad_id)`.as(
          'tipo',
        ),
      ])
      .where('id', '=', id)
      .forUpdate()
      .executeTakeFirst();
    if (!n) throw noEncontrado('La novedad');
    if (n.estado !== 'reportada') {
      throw new ErrorNegocio(409, 'NOVEDAD_RESUELTA', 'La novedad ya fue resuelta');
    }
    const ajuste = new Decimal(n.valor_ajuste);
    // RF-074: el administrador registra las devoluciones sin segunda aprobación.
    const devolucionPropia =
      n.tipo === 'devolucion' && ajuste.isZero() && usuario.rol === 'administrador';
    if (n.reportado_por === usuario.id && !devolucionPropia) {
      throw new ErrorNegocio(
        422,
        'MISMO_USUARIO',
        'Quien reportó la novedad no puede resolverla: debe hacerlo otro usuario',
      );
    }
    const j = await jornadaPorId(bd, n.jornada_id);
    if (j.estado === 'cerrada') throw JORNADA_CERRADA();
    if (n.tipo === 'descuadre' && usuario.rol !== 'administrador') {
      throw new ErrorAcceso(
        'DESCUADRE_SOLO_ADMINISTRADOR',
        'Solo el administrador resuelve una novedad de descuadre de caja',
      );
    }
    if (r.decision === 'aprobar') {
      const { devolucion_pendiente } = await this.obtener(id);
      if (devolucion_pendiente) {
        throw new ErrorNegocio(
          409,
          'DEVOLUCION_SIN_REGISTRAR',
          `Faltan ${pesos(devolucion_pendiente)} por devolver: use «Registrar devolución» y la novedad queda resuelta`,
        );
      }
    }
    const aplicaAjuste = r.decision === 'aprobar' && !ajuste.isZero();
    if (aplicaAjuste && usuario.rol !== 'administrador') {
      throw new ErrorAcceso(
        'AJUSTE_SOLO_ADMINISTRADOR',
        'Solo el administrador aprueba un ajuste de valor',
      );
    }

    if (aplicaAjuste && n.servicio_id) {
      // Bloquea el servicio: el ajuste y un cobro simultáneo no se cruzan.
      await bd
        .selectFrom('servicio')
        .select('id')
        .where('id', '=', n.servicio_id)
        .forUpdate()
        .execute();
      const s = await this.lectura.fila(n.servicio_id);
      this.exigirAjusteValido(s, aTexto(ajuste));
      await bd
        .updateTable('servicio')
        .set((eb) => ({
          valor_ajuste: sql<string>`valor_ajuste + ${aTexto(ajuste)}::numeric`,
          version: eb('version', '+', 1),
          actualizado_por: usuario.id,
        }))
        .where('id', '=', s.id)
        .execute();
      const despues = await this.lectura.fila(s.id);
      const saldo = this.lectura.saldoDe(despues);
      const estado =
        despues.estado === 'vendido' && centavos(saldo) <= 0n
          ? 'pagado'
          : despues.estado === 'pagado' && centavos(saldo) > 0n
            ? 'vendido'
            : despues.estado;
      if (estado !== despues.estado) {
        await bd.updateTable('servicio').set({ estado }).where('id', '=', s.id).execute();
      }
      if (centavos(saldo) < 0n) {
        await this.devoluciones.abrir({
          jornadaId: n.jornada_id,
          motoId: s.moto_id,
          servicioId: s.id,
          usuarioId: usuario.id,
          descripcion: `Saldo a favor del cliente por ${pesos(restar('0.00', saldo))} tras el ajuste aprobado de la novedad`,
        });
      }
      await this.cambios.registrar(n.jornada_id);
      await this.eventos.servicio(s.id);
    }

    await bd
      .updateTable('novedad')
      .set({
        estado: r.decision === 'aprobar' ? 'aprobada' : 'rechazada',
        resuelto_por: usuario.id,
        resuelto_en: new Date(),
        comentario_resolucion: r.comentario,
      })
      .where('id', '=', id)
      .execute();
    const novedad = await this.obtener(id);
    await this.notificaciones.crear({
      usuario_id: n.reportado_por,
      tipo: 'novedad_resuelta',
      titulo: `Su novedad fue ${novedad.estado === 'aprobada' ? 'aprobada' : 'rechazada'}`,
      cuerpo: r.comentario,
      datos: { novedad_id: id },
      jornada_id: n.jornada_id,
    });
    this.emitir('novedad.resuelta', novedad);
    await this.cambios.revisarCierre(n.jornada_id);
    return novedad;
  }
}
