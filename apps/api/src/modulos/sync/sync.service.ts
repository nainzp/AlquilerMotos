// T148 · Sincronización (contracts/sincronizacion.md §4, RF-062, RNF-23). Cada operación del lote se
// procesa en orden y en su propia transacción, con el contexto de auditoría de quien la hizo y del
// dispositivo, y delega en los mismos servicios que usan los endpoints en línea: las reglas de negocio,
// los permisos y los eventos son los mismos. El resultado queda en `operacion_sync`.
import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'kysely';
import type { z } from 'zod';
import {
  AhorroEntrada,
  AmpliacionServicio,
  ARCHIVO_PENDIENTE,
  CambioMotoServicio,
  DESFASE_MAXIMO_MS,
  GastoEntrada,
  type LoteSync,
  MarcaLlegada,
  MarcaSalida,
  NovedadEntrada,
  OPERACION_PREVIA_FALLIDA,
  type OpcionResolucion,
  type OperacionSync,
  PagoEntrada,
  type ResultadoOperacion,
  ServicioCambios,
  ServicioEntrada,
  type ServicioRespuesta,
  TanqueoEntrada,
  TipoOperacion,
  Uuid,
} from '@malibu/contratos';
import { BD, type BaseDatos } from '../../bd/conexion.js';
import { UnidadDeTrabajo, conReintentoSerializable } from '../../bd/unidad-trabajo.js';
import { ErrorAcceso, ErrorNegocio, traducirError } from '../../comun/errores.js';
import { fechaLocal } from '../../comun/fecha.js';
import { type Accion, type Alcance, type Modulo, alcanceDe } from '../../comun/permisos.js';
import { registrarEventoSeguridad } from '../../comun/permisos.guard.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { CONFIG, type Configuracion } from '../../config.js';
import { exigirSesionEnDispositivo, sesionDelUsuario } from '../auth/dispositivos.js';
import { ROLES_PLAYA } from '../auth/pin.service.js';
import { GasolinaService } from '../gasolina/gasolina.service.js';
import { GastosService } from '../gastos/gastos.service.js';
import { jornadaActual } from '../jornadas/jornada-actual.js';
import { MotoristasService } from '../liquidacion/motoristas.service.js';
import { NovedadesService } from '../novedades/novedades.service.js';
import { PagosService } from '../pagos/pagos.service.js';
import { CambioMotoService } from '../servicios/cambio-moto.service.js';
import { ServiciosLectura } from '../servicios/lectura.service.js';
import { MOTO_NO_DISPONIBLE } from '../servicios/reglas.js';
import { ServiciosService } from '../servicios/servicios.service.js';
import { TiempoService } from '../servicios/tiempo.service.js';

/** Permiso de la matriz 3.3 que exige cada operación: el mismo de su endpoint en línea. */
const PERMISO: Record<TipoOperacion, [Modulo, Accion]> = {
  'servicio.crear': ['M07', 'C'],
  'servicio.modificar': ['M07', 'A'],
  'servicio.ampliar': ['M07', 'C'],
  'pago.crear': ['M08', 'C'],
  'servicio.salida': ['M09', 'C'],
  'servicio.llegada': ['M09', 'C'],
  'servicio.cambiar_moto': ['M09', 'C'],
  'tanqueo.crear': ['M10', 'C'],
  'gasto.crear': ['M11', 'C'],
  'novedad.crear': ['M12', 'C'],
  'motorista.ahorro': ['M16', 'A'],
};

/** Creaciones que van a la jornada en curso: deben ser de esa jornada. */
const EN_JORNADA_ACTUAL: ReadonlySet<TipoOperacion> = new Set([
  'servicio.crear',
  'tanqueo.crear',
  'gasto.crear',
  'novedad.crear',
]);

export interface OrigenLote {
  ip: string | null;
  userAgent: string | null;
  dispositivoSecreto?: string | null;
}

interface Hecho {
  entidad: object;
  /** El registro ya existía con ese identificador: no se volvió a aplicar. */
  duplicada?: boolean;
}

interface Contexto {
  usuario: UsuarioSesion;
  alcance: Alcance;
  dispositivoId: string;
}

const texto = (v: unknown): string | null => (typeof v === 'string' ? v : null);

/** Archivos que cita la operación: los declarados y los de su carga. */
export function archivosDe(op: OperacionSync): string[] {
  const c = op.carga;
  const citados = [
    ...op.archivos,
    texto(c.comprobante_id),
    texto(c.recibo_id),
    texto(c.soporte_id),
    ...(Array.isArray(c.archivos) ? c.archivos.map(texto) : []),
  ];
  return [...new Set(citados.filter((id): id is string => !!id && Uuid.safeParse(id).success))];
}

/** Opciones que se ofrecen en M-10 para resolver un conflicto. */
export function opcionesDe(tipo: string, codigo: string): OpcionResolucion[] {
  if (
    (tipo === 'servicio.crear' || tipo === 'servicio.salida' || tipo === 'servicio.cambiar_moto') &&
    codigo === 'MOTO_NO_DISPONIBLE'
  ) {
    return ['cambiar_moto', 'anular'];
  }
  return ['reintentar', 'anular'];
}

@Injectable()
export class SyncService {
  private readonly registro = new Logger('Sincronizacion');

  constructor(
    private readonly unidad: UnidadDeTrabajo,
    @Inject(BD) private readonly base: BaseDatos,
    @Inject(CONFIG) private readonly config: Configuracion,
    private readonly lectura: ServiciosLectura,
    private readonly servicios: ServiciosService,
    private readonly tiempo: TiempoService,
    private readonly cambioMoto: CambioMotoService,
    private readonly pagos: PagosService,
    private readonly gasolina: GasolinaService,
    private readonly gastos: GastosService,
    private readonly novedades: NovedadesService,
    private readonly motoristas: MotoristasService,
  ) {}

  async procesar(
    quienEnvia: UsuarioSesion,
    lote: LoteSync,
    origen: OrigenLote,
  ): Promise<ResultadoOperacion[]> {
    await exigirSesionEnDispositivo(
      this.base,
      {
        sesionId: quienEnvia.sesionId,
        usuarioId: quienEnvia.id,
        userAgent: origen.userAgent,
        dispositivoSecreto: origen.dispositivoSecreto,
      },
      lote.dispositivo_id,
    );
    const resultados: ResultadoOperacion[] = [];
    // Las que dependen de una fallida no se procesan ni se guardan: el dispositivo las deja en espera.
    const entidadesFallidas = new Set<string>();
    const serviciosSinCrear = new Set<string>();
    for (const op of lote.operaciones) {
      const servicioId = texto(op.carga.servicio_id);
      if (
        entidadesFallidas.has(op.entidad_id) ||
        (servicioId !== null && serviciosSinCrear.has(servicioId))
      ) {
        resultados.push({
          id: op.id,
          resultado: 'rechazada',
          codigo: OPERACION_PREVIA_FALLIDA,
          mensaje: 'Una operación anterior del mismo registro no se aplicó: esta queda en espera',
        });
        continue;
      }
      const r = await this.operacion(op, lote.dispositivo_id, origen);
      if (r.resultado === 'conflicto' || r.resultado === 'rechazada') {
        entidadesFallidas.add(op.entidad_id);
        if (op.tipo === 'servicio.crear') serviciosSinCrear.add(op.entidad_id);
      }
      resultados.push(r);
    }
    return resultados;
  }

  private async operacion(
    op: OperacionSync,
    dispositivoId: string,
    origen: OrigenLote,
  ): Promise<ResultadoOperacion> {
    let usuario: UsuarioSesion | null = null;
    try {
      const quien = await this.usuarioDe(op.usuario_id, dispositivoId);
      usuario = quien;
      const tipo = this.tipoPermitido(op);
      const motivo = texto(op.carga.motivo);
      return await conReintentoSerializable(() =>
        this.unidad.ejecutar(
          { usuarioId: quien.id, dispositivoId, ip: origen.ip, motivo },
          async (): Promise<ResultadoOperacion> => {
            // Dos envíos simultáneos del mismo lote: el segundo espera al primero y ve su resultado.
            await sql`SELECT pg_advisory_xact_lock(hashtextextended(${op.id}, 0))`.execute(
              this.unidad.bd,
            );
            const previa = await this.unidad.bd
              .selectFrom('operacion_sync')
              .select('resultado')
              .where('id', '=', op.id)
              .executeTakeFirst();
            if (previa?.resultado === 'aplicada' || previa?.resultado === 'duplicada') {
              return { id: op.id, resultado: 'duplicada' };
            }
            const hecho = await this.aplicar(tipo, op, quien, dispositivoId);
            const resultado = hecho.duplicada ? 'duplicada' : 'aplicada';
            await this.guardar(op, dispositivoId, resultado, null);
            return { id: op.id, resultado, entidad: hecho.entidad as Record<string, unknown> };
          },
        ),
      );
    } catch (error) {
      return this.fallo(op, usuario, dispositivoId, origen, error);
    }
  }

  /** Traduce el error: 409 → conflicto; el resto → rechazada. Se guarda fuera de la transacción. */
  private async fallo(
    op: OperacionSync,
    usuario: UsuarioSesion | null,
    dispositivoId: string,
    origen: OrigenLote,
    error: unknown,
  ): Promise<ResultadoOperacion> {
    const { estado, cuerpo } = traducirError(error);
    if (estado >= 500) this.registro.error(error);
    if (error instanceof ErrorAcceso) {
      await registrarEventoSeguridad(this.base, {
        tipo: 'acceso_denegado',
        usuarioId: usuario?.id ?? null,
        ip: origen.ip,
        userAgent: origen.userAgent,
        detalle: {
          metodo: 'POST',
          ruta: '/api/v1/sync',
          codigo: cuerpo.codigo,
          operacion: op.tipo,
          usuario_declarado: op.usuario_id,
        },
      });
    }
    const resultado = estado === 409 ? 'conflicto' : 'rechazada';
    const detalles = cuerpo.detalles ? { detalles: cuerpo.detalles } : {};
    if (usuario && cuerpo.codigo !== ARCHIVO_PENDIENTE) {
      await this.unidad.ejecutar({ usuarioId: usuario.id, dispositivoId, ip: origen.ip }, () =>
        this.guardar(op, dispositivoId, resultado, {
          codigo: cuerpo.codigo,
          mensaje: cuerpo.mensaje,
          ...detalles,
        }),
      );
    }
    return {
      id: op.id,
      resultado,
      codigo: cuerpo.codigo,
      mensaje: cuerpo.mensaje,
      ...(resultado === 'conflicto' ? { opciones: opcionesDe(op.tipo, cuerpo.codigo) } : {}),
      ...detalles,
    };
  }

  /**
   * Una operación resuelta en el dispositivo (otra moto, versión al día) vuelve con el mismo id: su fila
   * pasa del conflicto al nuevo resultado. Una aplicada nunca retrocede.
   */
  private async guardar(
    op: OperacionSync,
    dispositivoId: string,
    resultado: ResultadoOperacion['resultado'],
    detalle: Record<string, unknown> | null,
  ): Promise<void> {
    const datos = {
      tipo: op.tipo,
      entidad_id: op.entidad_id,
      creada_en_disp: new Date(op.creada_en_disp),
      recibida_en: new Date(),
      resultado,
      detalle: JSON.stringify({ desfase_ms: op.desfase_ms, ...detalle }),
    };
    await this.unidad.bd
      .insertInto('operacion_sync')
      .values({ id: op.id, dispositivo_id: dispositivoId, usuario_id: op.usuario_id, ...datos })
      .onConflict((oc) =>
        oc
          .column('id')
          .doUpdateSet(datos)
          .where('operacion_sync.resultado', 'not in', ['aplicada', 'duplicada']),
      )
      .execute();
  }

  /** Quien hizo la operación: activo, de rol de playa y con sesión válida en ese dispositivo. */
  private async usuarioDe(id: string, dispositivoId: string): Promise<UsuarioSesion> {
    const u = await this.base
      .selectFrom('usuario as u')
      .leftJoin('empleado as e', 'e.usuario_id', 'u.id')
      .select(['u.id', 'u.rol', 'u.activo', 'u.debe_cambiar_clave', 'e.id as empleado_id'])
      .where('u.id', '=', id)
      .executeTakeFirst();
    const permitido = !!u && u.activo && !u.debe_cambiar_clave && ROLES_PLAYA.includes(u.rol);
    const sesionId = permitido ? await sesionDelUsuario(this.base, id, dispositivoId) : null;
    if (!u || !sesionId) {
      throw new ErrorAcceso(
        'SIN_PERMISO',
        'Quien hizo la operación no tiene una sesión válida en este dispositivo',
      );
    }
    return { id: u.id, rol: u.rol, empleadoId: u.empleado_id, duenoId: null, sesionId };
  }

  private tipoPermitido(op: OperacionSync): TipoOperacion {
    const tipo = TipoOperacion.safeParse(op.tipo);
    if (!tipo.success) {
      throw new ErrorNegocio(
        422,
        'OPERACION_NO_PERMITIDA',
        'Esta operación no se puede hacer sin conexión',
      );
    }
    return tipo.data;
  }

  private async aplicar(
    tipo: TipoOperacion,
    op: OperacionSync,
    usuario: UsuarioSesion,
    dispositivoId: string,
  ): Promise<Hecho> {
    const [modulo, accion] = PERMISO[tipo];
    const alcance = alcanceDe(usuario.rol, modulo, accion);
    if (!alcance) throw new ErrorAcceso('SIN_PERMISO', 'No tiene permiso para esta acción');
    const ctx: Contexto = { usuario, alcance, dispositivoId };
    const carga = this.validar(tipo, op);
    await this.exigirArchivos(op);
    if (EN_JORNADA_ACTUAL.has(tipo) && !op.carga.servicio_id) await this.exigirMismaJornada(op);
    const reloj = { desfaseMs: op.desfase_ms };
    switch (carga.tipo) {
      case 'servicio.crear': {
        // Las ventas nuevas no traen moto; las que ya estaban en cola, sí.
        if (carga.datos.moto_id) {
          await this.exigirSinDobleVenta(op, carga.datos.moto_id, dispositivoId);
        }
        const r = await this.servicios.crear(usuario, carga.datos, dispositivoId);
        return { entidad: r.servicio, duplicada: !r.creado };
      }
      case 'servicio.modificar':
        return this.modificar(op, ctx, carga.datos);
      case 'servicio.ampliar':
        return this.ampliar(op, ctx, carga.datos);
      case 'servicio.salida':
        return this.marcar(op, ctx, 'salida', () =>
          this.tiempo.salida(usuario, alcance, op.entidad_id, carga.datos, reloj),
        );
      case 'servicio.llegada':
        return this.marcar(op, ctx, 'llegada', () =>
          this.tiempo.llegada(usuario, alcance, op.entidad_id, carga.datos, reloj),
        );
      case 'servicio.cambiar_moto': {
        const duplicada = await this.cambioMoto.registrado(carga.datos.id);
        const s = await this.cambioMoto.cambiar(
          usuario,
          op.entidad_id,
          carga.datos,
          dispositivoId,
          reloj,
        );
        return { entidad: s, duplicada };
      }
      case 'pago.crear': {
        const r = await this.pagos.crear(usuario, alcance, carga.datos, dispositivoId);
        return { entidad: r.resultado, duplicada: !r.creado };
      }
      case 'tanqueo.crear': {
        const r = await this.gasolina.crearTanqueo(usuario, carga.datos, dispositivoId);
        return { entidad: r.tanqueo, duplicada: !r.creado };
      }
      case 'gasto.crear': {
        const r = await this.gastos.crear(usuario, carga.datos, dispositivoId);
        return { entidad: r.gasto, duplicada: !r.creado };
      }
      case 'novedad.crear': {
        const r = await this.novedades.crear(usuario, alcance, carga.datos, dispositivoId);
        return { entidad: r.novedad, duplicada: !r.creado };
      }
      case 'motorista.ahorro': {
        const m = await this.motoristas.ahorro(
          usuario,
          alcance,
          carga.jornadaId,
          op.entidad_id,
          carga.datos,
          dispositivoId,
        );
        return { entidad: m };
      }
    }
  }

  /** Valida la carga con el mismo esquema de su endpoint en línea. */
  private validar(tipo: TipoOperacion, op: OperacionSync) {
    const leer = <S extends z.ZodType>(esquema: S, carga: unknown = op.carga) =>
      esquema.parse(carga) as z.output<S>;
    const mismoId = <T extends { id: string }>(datos: T): T => {
      if (datos.id !== op.id) {
        throw new ErrorNegocio(
          400,
          'DATOS_INVALIDOS',
          'El identificador de la operación debe ser el del registro que crea',
          [{ campo: 'carga.id', mensaje: 'No coincide con el de la operación' }],
        );
      }
      return datos;
    };
    // La hora que se registra es la de la operación (contracts/sincronizacion.md §2).
    const enLinea = op.hora_origen === 'servidor';
    const marca = (campo: 'salida_en' | 'llegada_en' | 'cambiado_en') => ({
      ...op.carga,
      hora_origen: op.hora_origen,
      [campo]: enLinea ? undefined : op.creada_en_disp,
    });
    switch (tipo) {
      case 'servicio.crear':
        return { tipo, datos: mismoId(leer(ServicioEntrada)) } as const;
      case 'servicio.modificar':
        return { tipo, datos: leer(ServicioCambios) } as const;
      case 'servicio.ampliar':
        return { tipo, datos: leer(AmpliacionServicio) } as const;
      case 'pago.crear':
        return { tipo, datos: mismoId(leer(PagoEntrada)) } as const;
      case 'servicio.salida':
        return { tipo, datos: leer(MarcaSalida, marca('salida_en')) } as const;
      case 'servicio.llegada':
        return { tipo, datos: leer(MarcaLlegada, marca('llegada_en')) } as const;
      case 'servicio.cambiar_moto':
        return {
          tipo,
          datos: mismoId(leer(CambioMotoServicio, marca('cambiado_en'))),
        } as const;
      case 'tanqueo.crear':
        return { tipo, datos: mismoId(leer(TanqueoEntrada)) } as const;
      case 'gasto.crear':
        return { tipo, datos: mismoId(leer(GastoEntrada)) } as const;
      case 'novedad.crear':
        return { tipo, datos: mismoId(leer(NovedadEntrada)) } as const;
      case 'motorista.ahorro': {
        const { jornada_id, ...resto } = op.carga;
        return {
          tipo,
          jornadaId: Uuid.parse(jornada_id),
          datos: leer(AhorroEntrada, resto),
        } as const;
      }
    }
  }

  /** Regla 5: todo archivo citado existe y está confirmado; si no, el cliente lo sube y reintenta. */
  private async exigirArchivos(op: OperacionSync): Promise<void> {
    const ids = archivosDe(op);
    if (ids.length === 0) return;
    const filas = await this.unidad.bd
      .selectFrom('archivo')
      .select('id')
      .where('id', 'in', ids)
      .where('confirmado_en', 'is not', null)
      .execute();
    const listos = new Set(filas.map((f) => f.id));
    const faltan = ids.filter((id) => !listos.has(id));
    if (faltan.length > 0) {
      throw new ErrorNegocio(
        422,
        ARCHIVO_PENDIENTE,
        'Falta subir un archivo de esta operación',
        faltan.map((id) => ({ campo: 'archivos', mensaje: id })),
      );
    }
  }

  /**
   * Una operación de ayer no entra en la jornada de hoy: si la jornada en curso es posterior al día en que
   * se hizo, queda en conflicto. Sin desfase conocido la fecha del dispositivo no es confiable y no se usa.
   */
  private async exigirMismaJornada(op: OperacionSync): Promise<void> {
    if (op.desfase_ms === null) return;
    const zona = this.config.TZ_NEGOCIO;
    const dia = fechaLocal(zona, new Date(op.creada_en_disp));
    const j = await jornadaActual(this.unidad.bd, fechaLocal(zona));
    if (dia < j.fecha) {
      throw new ErrorNegocio(
        409,
        'JORNADA_DISTINTA',
        `La operación es del ${dia} y la jornada en curso es la del ${j.fecha}`,
      );
    }
  }

  /**
   * RF-062: dos celulares sin señal venden la misma moto; el primero en llegar se aplica y el segundo
   * queda en conflicto. Una segunda venta hecha a sabiendas (el dispositivo ya veía la primera) se
   * admite, igual que en línea: el cliente espera la moto.
   */
  private async exigirSinDobleVenta(
    op: OperacionSync,
    motoId: string,
    dispositivoId: string,
  ): Promise<void> {
    const bd = this.unidad.bd;
    const repetida = await bd
      .selectFrom('servicio')
      .select('id')
      .where('id', '=', op.id)
      .executeTakeFirst();
    if (repetida) return;
    const j = await jornadaActual(bd, fechaLocal(this.config.TZ_NEGOCIO));
    // Serializa las ventas sincronizadas de la misma moto: la segunda ve la primera.
    await bd
      .selectFrom('jornada_moto')
      .select('id')
      .where('jornada_id', '=', j.id)
      .where('moto_id', '=', motoId)
      .forUpdate()
      .execute();
    const visto = new Date(op.estado_visto_en ?? op.creada_en_disp);
    const otra = await bd
      .selectFrom('servicio')
      .select('id')
      .where('jornada_id', '=', j.id)
      .where('moto_id', '=', motoId)
      .where('estado', 'in', ['vendido', 'pagado', 'en_agua'])
      .where('creado_en', '>', visto)
      .where(sql<boolean>`dispositivo_id IS DISTINCT FROM ${dispositivoId}::uuid`)
      .limit(1)
      .executeTakeFirst();
    if (otra) throw MOTO_NO_DISPONIBLE();
  }

  /**
   * Salida o llegada que ya había quedado registrada (la respuesta en línea se perdió y la operación pasó
   * a la cola): la misma marca, de la misma persona y dispositivo, a menos de 2 minutos → duplicada.
   */
  private async marcar(
    op: OperacionSync,
    ctx: Contexto,
    marca: 'salida' | 'llegada',
    aplicar: () => Promise<ServicioRespuesta>,
  ): Promise<Hecho> {
    const s = await this.lectura.obtener(op.entidad_id);
    const registrada = marca === 'salida' ? s.salida_en : s.llegada_en;
    if (
      registrada &&
      s.version > Number(op.carga.version) &&
      Math.abs(Date.parse(registrada) - Date.parse(op.creada_en_disp)) <= DESFASE_MAXIMO_MS &&
      (await this.hizoElCambio(op.entidad_id, ctx))
    ) {
      return { entidad: s, duplicada: true };
    }
    return { entidad: await aplicar() };
  }

  /** ¿Este usuario ya cambió el servicio desde este dispositivo? (bitácora de auditoría). */
  private async hizoElCambio(servicioId: string, ctx: Contexto): Promise<boolean> {
    const r = await this.unidad.bd
      .selectFrom('auditoria.registro')
      .select('id')
      .where('tabla', '=', 'servicio')
      .where('registro_id', '=', servicioId)
      .where('accion', '=', 'U')
      .where('usuario_id', '=', ctx.usuario.id)
      .where('dispositivo_id', '=', ctx.dispositivoId)
      .limit(1)
      .executeTakeFirst();
    return !!r;
  }

  /** Ampliación ya aplicada: la versión avanzó y el servicio tiene esos minutos. */
  private async ampliar(op: OperacionSync, ctx: Contexto, a: AmpliacionServicio): Promise<Hecho> {
    const s = await this.lectura.obtener(op.entidad_id);
    if (
      s.version > a.version &&
      s.minutos_adicionales === a.minutos_adicionales &&
      (await this.hizoElCambio(op.entidad_id, ctx))
    ) {
      return { entidad: s, duplicada: true };
    }
    return { entidad: await this.servicios.ampliar(ctx.usuario, ctx.alcance, op.entidad_id, a) };
  }

  /** Modificación ya aplicada: la versión avanzó y el servicio quedó como pide la operación. */
  private async modificar(
    op: OperacionSync,
    ctx: Contexto,
    cambios: ServicioCambios,
  ): Promise<Hecho> {
    const s = await this.lectura.obtener(op.entidad_id);
    const igual =
      (cambios.moto_id ?? s.moto?.id) === s.moto?.id &&
      (cambios.plan_tarifa_id ?? s.plan.id) === s.plan.id &&
      (cambios.minutos_adicionales ?? s.minutos_adicionales) === s.minutos_adicionales &&
      (cambios.motorista_id ?? s.motorista?.id) === s.motorista?.id;
    if (s.version > cambios.version && igual && (await this.hizoElCambio(op.entidad_id, ctx))) {
      return { entidad: s, duplicada: true };
    }
    return {
      entidad: await this.servicios.actualizar(ctx.usuario, ctx.alcance, op.entidad_id, cambios),
    };
  }
}
