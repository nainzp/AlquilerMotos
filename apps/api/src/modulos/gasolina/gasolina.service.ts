// T107 · Gasolina (RF-023 a RF-025, RN-12, RN-18, S-11): tanqueos al precio fijo del snapshot, con la
// moto «tanqueando» mientras se registra; aprobación por otro usuario; compras del día y precio real del
// galón con el sugerido, el costo real y la diferencia de gasolina del día y del mes.
import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type {
  CompraGasolinaEntrada,
  CompraGasolinaRespuesta,
  ConsultaCompras,
  ConsultaTanqueos,
  GasolinaJornada,
  MotoJornada,
  MotoTanqueando,
  Paginado,
  PrecioRealEntrada,
  TanqueoEntrada,
  TanqueoRespuesta,
} from '@malibu/contratos';
import { Decimal, aTexto, diferenciaGasolina } from '@malibu/dominio';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { SIN_VINCULO } from '../../comun/alcance.js';
import { precioSugerido } from './precio-sugerido.js';
import { ErrorNegocio } from '../../comun/errores.js';
import { fechaLocal } from '../../comun/fecha.js';
import { desplazamiento, iso, noEncontrado } from '../../comun/listados.js';
import type { Alcance } from '../../comun/permisos.js';
import {
  YA_ANULADO,
  exigirAdjuntos,
  exigirAnulable,
  exigirMedio,
  exigirRol,
} from '../../comun/registros.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { CONFIG, type Configuracion } from '../../config.js';
import { exigirAbierta, jornadaActual, jornadaPorId } from '../jornadas/jornada-actual.js';
import { EventosOperacion } from '../servicios/eventos.service.js';
import { motosDeJornada } from '../servicios/lectura.service.js';
import { NotificacionesService } from '../notificaciones/notificaciones.service.js';
import { dispositivoRegistrado, MOTO_NO_DISPONIBLE } from '../servicios/reglas.js';
import { CambiosLiquidacion } from '../liquidacion/cambios.service.js';

/** Roles que registran tanqueos (contracts/api-rest.md §6). */
const REGISTRAN_TANQUEOS = ['planillero', 'jefe_playa', 'administrador'] as const;
/** Roles que registran compras de gasolina. */
const REGISTRAN_COMPRAS = ['secretaria', 'jefe_playa', 'administrador'] as const;
/** Roles que fijan el precio real del galón (RF-025). */
const FIJAN_PRECIO = ['secretaria', 'administrador'] as const;

const MOTO_EN_AGUA = () =>
  new ErrorNegocio(409, 'MOTO_EN_AGUA', 'La moto está en el agua: registre primero la llegada');

type Bd = UnidadDeTrabajo['bd'];

const texto = (v: string | number | null | undefined) => aTexto(new Decimal(v ?? 0));

function consultaTanqueos(bd: Bd) {
  return bd
    .selectFrom('tanqueo as t')
    .innerJoin('moto as m', 'm.id', 't.moto_id')
    .innerJoin('jornada as j', 'j.id', 't.jornada_id')
    .leftJoin('usuario as ur', 'ur.id', 't.registrado_por')
    .leftJoin('usuario as ua', 'ua.id', 't.aprobado_por')
    .select([
      't.id',
      't.jornada_id',
      'm.id as moto_id',
      'm.nombre as moto_nombre',
      'm.dueno_id',
      't.galones',
      't.precio_galon',
      't.valor',
      't.recibo_id',
      't.anulado',
      't.anulado_motivo',
      't.registrado_en',
      't.registrado_por',
      'ur.nombre_completo as registrado_nombre',
      't.aprobado_por',
      'ua.nombre_completo as aprobado_nombre',
      't.aprobado_en',
      sql<string>`to_char(j.fecha, 'YYYY-MM-DD')`.as('fecha_jornada'),
    ]);
}

type FilaTanqueo = Awaited<ReturnType<ReturnType<typeof consultaTanqueos>['execute']>>[number];

function armarTanqueo(f: FilaTanqueo): TanqueoRespuesta {
  return {
    id: f.id,
    jornada_id: f.jornada_id,
    moto: { id: f.moto_id, nombre: f.moto_nombre },
    galones: texto(f.galones),
    precio_galon: texto(f.precio_galon),
    valor: texto(f.valor),
    recibo_id: f.recibo_id,
    estado: f.anulado ? 'anulado' : f.aprobado_por ? 'aprobado' : 'pendiente',
    registrado_en: iso(f.registrado_en)!,
    registrado_por: { id: f.registrado_por, nombre: f.registrado_nombre },
    aprobado_por: f.aprobado_por ? { id: f.aprobado_por, nombre: f.aprobado_nombre } : null,
    aprobado_en: iso(f.aprobado_en),
    anulado_motivo: f.anulado_motivo,
  };
}

function consultaCompras(bd: Bd) {
  return bd
    .selectFrom('compra_gasolina as c')
    .leftJoin('medio_pago as mp', 'mp.id', 'c.medio_pago_id')
    .leftJoin('usuario as ur', 'ur.id', 'c.registrado_por')
    .select([
      'c.id',
      'c.jornada_id',
      'c.galones',
      'c.valor',
      'c.proveedor',
      'mp.id as medio_id',
      'mp.nombre as medio_nombre',
      'c.soporte_id',
      'c.anulado',
      'c.anulado_motivo',
      'c.registrado_en',
      'c.registrado_por',
      'ur.nombre_completo as registrado_nombre',
    ]);
}

type FilaCompra = Awaited<ReturnType<ReturnType<typeof consultaCompras>['execute']>>[number];

function armarCompra(f: FilaCompra): CompraGasolinaRespuesta {
  const galones = new Decimal(f.galones);
  return {
    id: f.id,
    jornada_id: f.jornada_id,
    galones: texto(f.galones),
    valor: texto(f.valor),
    precio_galon: aTexto(new Decimal(f.valor).dividedBy(galones).toDecimalPlaces(2)),
    proveedor: f.proveedor,
    medio_pago: f.medio_id !== null ? { id: f.medio_id, nombre: f.medio_nombre! } : null,
    soporte_id: f.soporte_id,
    anulado: f.anulado,
    anulado_motivo: f.anulado_motivo,
    registrado_en: iso(f.registrado_en)!,
    registrado_por: { id: f.registrado_por, nombre: f.registrado_nombre },
  };
}

@Injectable()
export class GasolinaService {
  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly eventos: EventosOperacion,
    private readonly cambios: CambiosLiquidacion,
    private readonly notificaciones: NotificacionesService,
    @Inject(CONFIG) private readonly config: Configuracion,
  ) {}

  private hoy(): string {
    return fechaLocal(this.config.TZ_NEGOCIO);
  }

  // Tanqueos -----------------------------------------------------------------------------------

  async tanqueo(id: string): Promise<TanqueoRespuesta> {
    const f = await consultaTanqueos(this.unidad.bd).where('t.id', '=', id).executeTakeFirst();
    if (!f) throw noEncontrado('El tanqueo');
    return armarTanqueo(f);
  }

  /** La moto de la jornada, bloqueada hasta el final de la transacción. */
  private async motoDeJornada(jornadaId: string, motoId: string) {
    return this.unidad.bd
      .selectFrom('jornada_moto as jm')
      .innerJoin('moto as m', 'm.id', 'jm.moto_id')
      .select(['jm.id', 'jm.estado', 'm.nombre', 'm.capacidad_tanque_gal'])
      .where('jm.jornada_id', '=', jornadaId)
      .where('jm.moto_id', '=', motoId)
      .forUpdate('jm')
      .executeTakeFirst();
  }

  /** Marca la moto «tanqueando» al abrir el formulario y la devuelve a «disponible» al cerrarlo. */
  async tanqueando(
    usuario: UsuarioSesion,
    motoId: string,
    t: MotoTanqueando,
  ): Promise<MotoJornada> {
    exigirRol(usuario, REGISTRAN_TANQUEOS);
    const bd = this.unidad.bd;
    const j = await jornadaActual(bd, this.hoy());
    exigirAbierta(j);
    const jm = await this.motoDeJornada(j.id, motoId);
    if (!jm) throw noEncontrado('La moto en la jornada');
    let estado = jm.estado;
    if (t.tanqueando) {
      if (jm.estado === 'en_agua') throw MOTO_EN_AGUA();
      if (jm.estado !== 'disponible' && jm.estado !== 'tanqueando') throw MOTO_NO_DISPONIBLE();
      estado = 'tanqueando';
    } else if (jm.estado === 'tanqueando') {
      estado = 'disponible';
    }
    if (estado !== jm.estado) {
      await bd.updateTable('jornada_moto').set({ estado }).where('id', '=', jm.id).execute();
      await this.eventos.moto(j.id, motoId);
    }
    const [moto] = await motosDeJornada(bd, j.id, motoId);
    return moto!;
  }

  /** Registra el tanqueo; si el identificador ya existe (reenvío), devuelve el existente. */
  async crearTanqueo(
    usuario: UsuarioSesion,
    e: TanqueoEntrada,
    dispositivoId: string | null,
  ): Promise<{ tanqueo: TanqueoRespuesta; creado: boolean }> {
    exigirRol(usuario, REGISTRAN_TANQUEOS);
    const bd = this.unidad.bd;
    const previo = await bd
      .selectFrom('tanqueo')
      .select('id')
      .where('id', '=', e.id)
      .executeTakeFirst();
    if (previo) return { tanqueo: await this.tanqueo(e.id), creado: false };

    const j = await jornadaActual(bd, this.hoy());
    exigirAbierta(j);
    const jm = await this.motoDeJornada(j.id, e.moto_id);
    if (!jm) {
      throw new ErrorNegocio(422, 'MOTO_NO_EN_JORNADA', 'La moto no está en la jornada de hoy');
    }
    if (jm.estado === 'en_agua') throw MOTO_EN_AGUA();
    if (new Decimal(e.galones).greaterThan(jm.capacidad_tanque_gal)) {
      throw new ErrorNegocio(
        422,
        'CAPACIDAD_TANQUE',
        `Los galones superan la capacidad del tanque de ${jm.nombre} (${Number(jm.capacidad_tanque_gal)} gal)`,
        [{ campo: 'galones', mensaje: `Máximo ${Number(jm.capacidad_tanque_gal)} galones` }],
      );
    }
    await exigirAdjuntos(bd, [e.recibo_id], 'recibo_tanqueo');
    await bd
      .insertInto('tanqueo')
      .values({
        id: e.id,
        jornada_id: j.id,
        moto_id: e.moto_id,
        galones: e.galones,
        // Principio II: el precio es el fijo de la jornada; no se recibe del cliente.
        precio_galon: j.snapshot.parametros['gasolina.precio_fijo_galon'],
        recibo_id: e.recibo_id ?? null,
        dispositivo_id: await dispositivoRegistrado(bd, dispositivoId),
        registrado_por: usuario.id,
      })
      .execute();
    if (jm.estado === 'tanqueando') {
      await bd
        .updateTable('jornada_moto')
        .set({ estado: 'disponible' })
        .where('id', '=', jm.id)
        .execute();
    }
    await this.cambios.registrar(j.id);
    await this.eventos.moto(j.id, e.moto_id);
    const tanqueo = await this.tanqueo(e.id);
    await this.notificaciones.crear({
      rol_destino: 'jefe_playa',
      tipo: 'tanqueo_por_aprobar',
      titulo: `Tanqueo por aprobar · ${jm.nombre}`,
      cuerpo: `${tanqueo.registrado_por.nombre ?? 'El equipo de playa'} registró ${Number(e.galones)} galones.`,
      enlace: '/admin/gasolina',
      datos: { tanqueo_id: e.id },
      jornada_id: j.id,
    });
    return { tanqueo, creado: true };
  }

  async listarTanqueos(
    usuario: UsuarioSesion,
    alcance: Alcance | undefined,
    c: ConsultaTanqueos,
  ): Promise<Paginado<TanqueoRespuesta>> {
    let q = consultaTanqueos(this.unidad.bd);
    if (alcance === 'propio') {
      q =
        usuario.rol === 'dueno'
          ? q.where('m.dueno_id', '=', usuario.duenoId ?? SIN_VINCULO)
          : q.where('t.registrado_por', '=', usuario.id);
    }
    if (c.jornada_id) q = q.where('t.jornada_id', '=', c.jornada_id);
    if (c.moto_id) q = q.where('t.moto_id', '=', c.moto_id);
    if (c.estado === 'anulado') q = q.where('t.anulado', '=', true);
    if (c.estado === 'aprobado')
      q = q.where('t.anulado', '=', false).where('t.aprobado_por', 'is not', null);
    if (c.estado === 'pendiente')
      q = q.where('t.anulado', '=', false).where('t.aprobado_por', 'is', null);
    const [filas, total] = await Promise.all([
      q
        .orderBy('t.registrado_en', 'desc')
        .limit(c.tamano)
        .offset(desplazamiento(c.pagina, c.tamano))
        .execute(),
      q
        .clearSelect()
        .select((eb) => eb.fn.countAll<string>().as('n'))
        .executeTakeFirstOrThrow(),
    ]);
    return {
      datos: filas.map((f) => armarTanqueo(f)),
      total: Number(total.n),
      pagina: c.pagina,
      tamano: c.tamano,
    };
  }

  /** «Quien opera registra, quien supervisa aprueba» (3.4-1): nunca quien lo registró. */
  async aprobarTanqueo(usuario: UsuarioSesion, id: string): Promise<TanqueoRespuesta> {
    const bd = this.unidad.bd;
    const t = await bd
      .selectFrom('tanqueo')
      .select(['id', 'jornada_id', 'anulado', 'aprobado_por', 'registrado_por'])
      .where('id', '=', id)
      .forUpdate()
      .executeTakeFirst();
    if (!t) throw noEncontrado('El tanqueo');
    if (t.anulado) throw YA_ANULADO('El tanqueo');
    if (t.aprobado_por) throw new ErrorNegocio(409, 'YA_APROBADO', 'El tanqueo ya está aprobado');
    if (t.registrado_por === usuario.id) {
      throw new ErrorNegocio(
        422,
        'MISMO_USUARIO',
        'Quien registró el tanqueo no puede aprobarlo: debe hacerlo otro usuario',
      );
    }
    await bd
      .updateTable('tanqueo')
      .set({ aprobado_por: usuario.id, aprobado_en: new Date() })
      .where('id', '=', id)
      .execute();
    await this.cambios.registrar(t.jornada_id);
    return this.tanqueo(id);
  }

  async anularTanqueo(
    usuario: UsuarioSesion,
    id: string,
    motivo: string,
  ): Promise<TanqueoRespuesta> {
    const bd = this.unidad.bd;
    const t = await bd
      .selectFrom('tanqueo as t')
      .innerJoin('jornada as j', 'j.id', 't.jornada_id')
      .select([
        't.id',
        't.jornada_id',
        't.moto_id',
        't.anulado',
        't.registrado_por',
        sql<string>`to_char(j.fecha, 'YYYY-MM-DD')`.as('fecha'),
      ])
      .where('t.id', '=', id)
      .forUpdate('t')
      .executeTakeFirst();
    if (!t) throw noEncontrado('El tanqueo');
    exigirAnulable(
      usuario,
      'M10',
      { registradoPor: t.registrado_por, fechaJornada: t.fecha },
      this.hoy(),
    );
    if (t.anulado) throw YA_ANULADO('El tanqueo');
    await bd
      .updateTable('tanqueo')
      .set({
        anulado: true,
        anulado_motivo: motivo,
        anulado_por: usuario.id,
        anulado_en: new Date(),
      })
      .where('id', '=', id)
      .execute();
    await this.cambios.registrar(t.jornada_id);
    await this.eventos.moto(t.jornada_id, t.moto_id);
    return this.tanqueo(id);
  }

  // Compras ------------------------------------------------------------------------------------

  async compra(id: string): Promise<CompraGasolinaRespuesta> {
    const f = await consultaCompras(this.unidad.bd).where('c.id', '=', id).executeTakeFirst();
    if (!f) throw noEncontrado('La compra');
    return armarCompra(f);
  }

  async crearCompra(
    usuario: UsuarioSesion,
    e: CompraGasolinaEntrada,
  ): Promise<{ compra: CompraGasolinaRespuesta; creado: boolean }> {
    exigirRol(usuario, REGISTRAN_COMPRAS);
    const bd = this.unidad.bd;
    if (e.id) {
      const previo = await bd
        .selectFrom('compra_gasolina')
        .select('id')
        .where('id', '=', e.id)
        .executeTakeFirst();
      if (previo) return { compra: await this.compra(e.id), creado: false };
    }
    const j = await jornadaActual(bd, this.hoy());
    exigirAbierta(j);
    if (e.medio_pago_id) await exigirMedio(bd, e.medio_pago_id);
    await exigirAdjuntos(bd, [e.soporte_id], 'recibo_tanqueo');
    const fila = await bd
      .insertInto('compra_gasolina')
      .values({
        ...(e.id ? { id: e.id } : {}),
        jornada_id: j.id,
        galones: e.galones,
        valor: e.valor,
        proveedor: e.proveedor ?? null,
        medio_pago_id: e.medio_pago_id ?? null,
        soporte_id: e.soporte_id ?? null,
        registrado_por: usuario.id,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await this.cambios.registrar(j.id);
    if (e.medio_pago_id) await this.eventos.caja(j.id);
    return { compra: await this.compra(fila.id), creado: true };
  }

  async listarCompras(
    usuario: UsuarioSesion,
    alcance: Alcance | undefined,
    c: ConsultaCompras,
  ): Promise<Paginado<CompraGasolinaRespuesta>> {
    let q = consultaCompras(this.unidad.bd);
    // Las compras son de la empresa: con alcance propio solo se ven las registradas por el usuario.
    if (alcance === 'propio') q = q.where('c.registrado_por', '=', usuario.id);
    if (c.jornada_id) q = q.where('c.jornada_id', '=', c.jornada_id);
    const [filas, total] = await Promise.all([
      q
        .orderBy('c.registrado_en', 'desc')
        .limit(c.tamano)
        .offset(desplazamiento(c.pagina, c.tamano))
        .execute(),
      q
        .clearSelect()
        .select((eb) => eb.fn.countAll<string>().as('n'))
        .executeTakeFirstOrThrow(),
    ]);
    return {
      datos: filas.map((f) => armarCompra(f)),
      total: Number(total.n),
      pagina: c.pagina,
      tamano: c.tamano,
    };
  }

  async anularCompra(
    usuario: UsuarioSesion,
    id: string,
    motivo: string,
  ): Promise<CompraGasolinaRespuesta> {
    const bd = this.unidad.bd;
    const c = await bd
      .selectFrom('compra_gasolina as c')
      .innerJoin('jornada as j', 'j.id', 'c.jornada_id')
      .select([
        'c.id',
        'c.jornada_id',
        'c.anulado',
        'c.medio_pago_id',
        'c.registrado_por',
        sql<string>`to_char(j.fecha, 'YYYY-MM-DD')`.as('fecha'),
      ])
      .where('c.id', '=', id)
      .forUpdate('c')
      .executeTakeFirst();
    if (!c) throw noEncontrado('La compra');
    exigirAnulable(
      usuario,
      'M10',
      { registradoPor: c.registrado_por, fechaJornada: c.fecha },
      this.hoy(),
    );
    if (c.anulado) throw YA_ANULADO('La compra');
    await bd
      .updateTable('compra_gasolina')
      .set({
        anulado: true,
        anulado_motivo: motivo,
        anulado_por: usuario.id,
        anulado_en: new Date(),
      })
      .where('id', '=', id)
      .execute();
    await this.cambios.registrar(c.jornada_id);
    if (c.medio_pago_id) await this.eventos.caja(c.jornada_id);
    return this.compra(id);
  }

  // Resumen y precio real ----------------------------------------------------------------------

  private sugerido(jornadaId: string, fecha: string): Promise<string | null> {
    return precioSugerido(this.unidad.bd, jornadaId, fecha);
  }

  /** Σ (valor a precio fijo − costo real) de las jornadas del mes hasta `fecha` con precio real. */
  private async diferenciaMes(fecha: string): Promise<string> {
    const inicioMes = `${fecha.slice(0, 7)}-01`;
    const filas = await this.unidad.bd
      .selectFrom('jornada as j')
      .leftJoin('tanqueo as t', (join) =>
        join.onRef('t.jornada_id', '=', 'j.id').on('t.anulado', '=', false),
      )
      .select([
        'j.id',
        'j.precio_real_galon',
        sql<string>`coalesce(sum(t.valor), 0)::text`.as('valor'),
        sql<string>`coalesce(sum(t.galones), 0)::text`.as('galones'),
      ])
      .where('j.precio_real_galon', 'is not', null)
      .where(sql<boolean>`j.fecha >= ${inicioMes}::date AND j.fecha <= ${fecha}::date`)
      .groupBy(['j.id', 'j.precio_real_galon'])
      .execute();
    return aTexto(
      filas.reduce(
        (total, f) =>
          total.plus(
            diferenciaGasolina({
              sumaGasolinaMotos: texto(f.valor),
              galonesTotales: texto(f.galones),
              precioRealGalon: texto(f.precio_real_galon),
            }).diferencia,
          ),
        new Decimal(0),
      ),
    );
  }

  async resumen(
    usuario: UsuarioSesion,
    alcance: Alcance | undefined,
    jornadaId: string,
  ): Promise<GasolinaJornada> {
    const bd = this.unidad.bd;
    const j = await jornadaPorId(bd, jornadaId);
    const fila = await bd
      .selectFrom('jornada')
      .select(['precio_real_galon', 'precio_real_motivo'])
      .where('id', '=', jornadaId)
      .executeTakeFirstOrThrow();
    // El dueño (L propio) ve solo sus motos y nada de la diferencia, que es de la empresa.
    const propio = alcance === 'propio';
    let q = bd
      .selectFrom('jornada_moto as jm')
      .innerJoin('moto as m', 'm.id', 'jm.moto_id')
      .leftJoin('tanqueo as t', (join) =>
        join
          .onRef('t.jornada_id', '=', 'jm.jornada_id')
          .onRef('t.moto_id', '=', 'jm.moto_id')
          .on('t.anulado', '=', false),
      )
      .select([
        'm.id',
        'm.nombre',
        sql<string>`count(t.id)::int`.as('tanqueos'),
        sql<string>`coalesce(sum(t.galones), 0)::text`.as('galones'),
        sql<string>`coalesce(sum(t.valor), 0)::text`.as('valor'),
        sql<string>`count(t.id) FILTER (WHERE t.aprobado_por IS NULL)::int`.as('pendientes'),
      ])
      .where('jm.jornada_id', '=', jornadaId)
      .groupBy(['m.id', 'm.nombre'])
      .orderBy('m.nombre');
    if (propio) q = q.where('m.dueno_id', '=', usuario.duenoId ?? SIN_VINCULO);
    const motos = await q.execute();

    const precioReal = fila.precio_real_galon !== null ? texto(fila.precio_real_galon) : null;
    const costo = (valor: string, galones: string) =>
      precioReal && !propio
        ? diferenciaGasolina({
            sumaGasolinaMotos: valor,
            galonesTotales: galones,
            precioRealGalon: precioReal,
          })
        : null;
    const galones = motos.reduce((t, m) => t.plus(m.galones), new Decimal(0));
    const valor = motos.reduce((t, m) => t.plus(m.valor), new Decimal(0));
    const total = costo(aTexto(valor), aTexto(galones));

    let compras = { cantidad: 0, galones: '0.00', valor: '0.00' };
    let sugerido: string | null = null;
    let diferenciaMes = '0.00';
    if (!propio) {
      const c = await bd
        .selectFrom('compra_gasolina')
        .select([
          sql<string>`count(*)::int`.as('cantidad'),
          sql<string>`coalesce(sum(galones), 0)::text`.as('galones'),
          sql<string>`coalesce(sum(valor), 0)::text`.as('valor'),
        ])
        .where('jornada_id', '=', jornadaId)
        .where('anulado', '=', false)
        .executeTakeFirstOrThrow();
      compras = { cantidad: Number(c.cantidad), galones: texto(c.galones), valor: texto(c.valor) };
      sugerido = await this.sugerido(jornadaId, j.fecha);
      diferenciaMes = await this.diferenciaMes(j.fecha);
    }

    return {
      jornada_id: j.id,
      fecha: j.fecha,
      precio_fijo_galon: texto(j.snapshot.parametros?.['gasolina.precio_fijo_galon']),
      por_moto: motos.map((m) => {
        const c = costo(texto(m.valor), texto(m.galones));
        return {
          moto: { id: m.id, nombre: m.nombre },
          tanqueos: Number(m.tanqueos),
          galones: texto(m.galones),
          valor_precio_fijo: texto(m.valor),
          costo_real: c?.costoReal ?? null,
          diferencia: c?.diferencia ?? null,
        };
      }),
      galones: aTexto(galones),
      valor_precio_fijo: aTexto(valor),
      tanqueos_pendientes: motos.reduce((t, m) => t + Number(m.pendientes), 0),
      compras,
      precio_sugerido: sugerido,
      precio_real: precioReal,
      precio_real_motivo: propio ? null : fila.precio_real_motivo,
      costo_real: total?.costoReal ?? null,
      diferencia: total?.diferencia ?? null,
      diferencia_mes: diferenciaMes,
    };
  }

  /** RF-025: la secretaria confirma el sugerido o lo corrige con motivo (queda en la auditoría). */
  async fijarPrecioReal(
    usuario: UsuarioSesion,
    alcance: Alcance | undefined,
    jornadaId: string,
    p: PrecioRealEntrada,
  ): Promise<GasolinaJornada> {
    exigirRol(usuario, FIJAN_PRECIO);
    const bd = this.unidad.bd;
    const j = await jornadaPorId(bd, jornadaId);
    if (j.estado === 'cerrada') {
      throw new ErrorNegocio(409, 'JORNADA_CERRADA', 'La jornada ya está cerrada');
    }
    const sugerido = await this.sugerido(j.id, j.fecha);
    const corrige = sugerido !== null && !new Decimal(p.precio).equals(sugerido);
    if (corrige && !p.motivo) {
      throw new ErrorNegocio(
        422,
        'MOTIVO_REQUERIDO',
        'El precio difiere del sugerido: indique el motivo de la corrección',
        [{ campo: 'motivo', mensaje: 'Mínimo 15 caracteres' }],
      );
    }
    await bd
      .updateTable('jornada')
      .set((eb) => ({
        precio_real_galon: p.precio,
        precio_real_motivo: corrige ? p.motivo! : null,
        version: eb('version', '+', 1),
      }))
      .where('id', '=', j.id)
      .execute();
    await this.cambios.registrar(j.id);
    return this.resumen(usuario, alcance, j.id);
  }
}
