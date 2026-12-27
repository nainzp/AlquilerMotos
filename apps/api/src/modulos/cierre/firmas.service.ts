// T135 · Cadena de firmas del cierre (RF-042, RF-043, RN-17): iniciar el cierre, firmar la revisión
// del jefe de playa y la conciliación de la secretaria, y devolver la jornada. Cada firma confirma la
// contraseña (o el PIN del jefe en su dispositivo) y guarda la huella del resumen que vio quien firma.
import { Inject, Injectable } from '@nestjs/common';
import type {
  ConfirmacionDispositivo,
  CredencialFirma,
  DevolucionEntrada,
  DispositivoCierre,
  EstadoCierreRespuesta,
  FirmaCierreEntrada,
  IniciarCierreEntrada,
  PuntoVerificacion,
  VerificacionCierre as VerificacionRespuesta,
} from '@malibu/contratos';
import { BD, type BaseDatos } from '../../bd/conexion.js';
import { type ContextoAuditoria, UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { ErrorAcceso, ErrorNegocio } from '../../comun/errores.js';
import { registrarEventoSeguridad } from '../../comun/permisos.guard.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import type { Origen } from '../auth/auth.service.js';
import { ContrasenasService } from '../auth/contrasenas.service.js';
import { PinService } from '../auth/pin.service.js';
import { NotificacionesService } from '../notificaciones/notificaciones.service.js';
import { EventosOperacion } from '../servicios/eventos.service.js';
import { clavePdf } from './pdf-claves.js';
import {
  ETAPA_SIGUIENTE,
  type Etapa,
  ROL_ETAPA,
  VerificacionService,
} from './verificacion.service.js';

const NOMBRE_ETAPA: Record<Etapa, string> = {
  revision_jefe: 'revisión del jefe de playa',
  conciliacion: 'conciliación de la caja',
  aprobacion: 'aprobación',
};

export const PRECONDICIONES = (bloqueantes: PuntoVerificacion[]) =>
  new ErrorNegocio(
    422,
    'PRECONDICIONES_CIERRE',
    bloqueantes.length === 1
      ? bloqueantes[0]!.mensaje
      : `Hay ${bloqueantes.length} pendientes antes de continuar el cierre`,
    bloqueantes.map((b) => ({ campo: b.codigo, mensaje: b.mensaje })),
  );

export const RESUMEN_DESACTUALIZADO = () =>
  new ErrorNegocio(
    409,
    'RESUMEN_DESACTUALIZADO',
    'El resumen cambió desde que lo consultó: revíselo de nuevo antes de firmar',
  );

@Injectable()
export class FirmasCierre {
  constructor(
    private readonly unidad: UnidadDeTrabajo,
    @Inject(BD) private readonly base: BaseDatos,
    private readonly verificacion: VerificacionService,
    private readonly contrasenas: ContrasenasService,
    private readonly pin: PinService,
    private readonly notificaciones: NotificacionesService,
    private readonly eventos: EventosOperacion,
  ) {}

  /** `GET /jornadas/{id}/cierre/verificacion`. */
  async obtener(usuario: UsuarioSesion, jornadaId: string): Promise<VerificacionRespuesta> {
    const s = await this.verificacion.situacion(jornadaId);
    const j = s.jornada;
    const enCurso = j.versionLiquidacion + (j.estado === 'cerrada' ? 0 : 1);
    const firmas = await this.verificacion.firmas(jornadaId, enCurso);
    const siguiente = ETAPA_SIGUIENTE[j.estado];
    const sinBloqueos = s.bloqueantes.length === 0;
    const firmo = new Set(firmas.map((f) => f.firmante.id)).has(usuario.id);
    const puedeEtapa = async (etapa: Etapa) =>
      usuario.rol === ROL_ETAPA[etapa] ||
      (usuario.rol === 'administrador' &&
        !(await this.verificacion.hayOtroActivo(ROL_ETAPA[etapa], usuario.id)));

    let firmar: VerificacionRespuesta['acciones']['firmar'] = null;
    if (
      sinBloqueos &&
      (siguiente === 'revision_jefe' || siguiente === 'conciliacion') &&
      (await puedeEtapa(siguiente)) &&
      (!firmo || usuario.rol === 'administrador')
    ) {
      firmar = siguiente;
    }
    let pdfListo = false;
    if (j.estado === 'cerrada' && j.versionLiquidacion > 0) {
      const archivo = await this.unidad.bd
        .selectFrom('archivo')
        .select('id')
        .where('clave_objeto', '=', clavePdf.cierre(jornadaId, j.versionLiquidacion))
        .executeTakeFirst();
      pdfListo = !!archivo;
    }
    return {
      jornada: { id: j.id, fecha: j.fecha, estado: j.estado, version: j.version },
      version_en_curso: enCurso,
      bloqueantes: s.bloqueantes,
      advertencias: s.advertencias,
      dispositivos: s.dispositivos,
      uso_motos: s.uso,
      resumen_final: s.resumen,
      hash_resumen: s.hash,
      firmas,
      siguiente_etapa: siguiente,
      acciones: {
        iniciar:
          j.estado === 'abierta' &&
          sinBloqueos &&
          (usuario.rol === 'secretaria' || usuario.rol === 'administrador'),
        firmar,
        aprobar: j.estado === 'conciliada' && sinBloqueos && usuario.rol === 'administrador',
        devolver:
          (j.estado === 'revisada' || j.estado === 'conciliada') &&
          ['jefe_playa', 'secretaria', 'administrador'].includes(usuario.rol),
        devolver_a_operacion:
          ['en_cierre', 'revisada', 'conciliada'].includes(j.estado) &&
          usuario.rol === 'administrador',
        confirmar_dispositivos:
          j.estado !== 'cerrada' &&
          s.bloqueantes.some((b) => b.codigo === 'DISPOSITIVOS_PENDIENTES') &&
          (await puedeEtapa('revision_jefe')),
      },
      pdf_listo: pdfListo,
    };
  }

  /**
   * RF-042: el jefe de playa acepta cerrar con operaciones sin sincronizar en un dispositivo (perdido,
   * dañado o sin señal). Igual que su firma, la puede hacer el administrador si no hay jefe de playa.
   */
  async confirmarDispositivo(
    usuario: UsuarioSesion,
    jornadaId: string,
    dispositivoId: string,
    e: ConfirmacionDispositivo,
  ): Promise<DispositivoCierre> {
    const puede =
      usuario.rol === 'jefe_playa' ||
      (usuario.rol === 'administrador' &&
        !(await this.verificacion.hayOtroActivo('jefe_playa', usuario.id)));
    if (!puede) {
      throw new ErrorAcceso('SIN_PERMISO', 'Los dispositivos los confirma el jefe de playa');
    }
    const j = await this.bloquear(jornadaId);
    if (j.estado === 'cerrada') {
      throw new ErrorNegocio(409, 'JORNADA_CERRADA', 'La jornada ya está cerrada');
    }
    const buscar = async () =>
      (await this.verificacion.dispositivos(jornadaId)).find((d) => d.id === dispositivoId);
    const d = await buscar();
    if (!d) throw new ErrorNegocio(404, 'NO_ENCONTRADO', 'El dispositivo no operó esta jornada');
    if (d.pendientes === 0) {
      throw new ErrorNegocio(409, 'SIN_PENDIENTES', 'El dispositivo ya está sincronizado');
    }
    if (d.pendientes > e.pendientes) {
      throw new ErrorNegocio(
        409,
        'PENDIENTES_CAMBIARON',
        `El dispositivo ahora reporta ${d.pendientes} pendientes: revise y confirme de nuevo`,
      );
    }
    const datos = {
      pendientes: d.pendientes,
      motivo: e.motivo,
      confirmado_por: usuario.id,
      confirmado_en: new Date(),
    };
    await this.unidad.bd
      .insertInto('dispositivo_confirmacion')
      .values({ jornada_id: jornadaId, dispositivo_id: dispositivoId, ...datos })
      .onConflict((oc) => oc.columns(['jornada_id', 'dispositivo_id']).doUpdateSet(datos))
      .execute();
    return (await buscar())!;
  }

  /** RN-17: abierta → en_cierre (SEC, ADM), con la lista de RF-042 en verde. */
  async iniciar(
    usuario: UsuarioSesion,
    jornadaId: string,
    e: IniciarCierreEntrada,
  ): Promise<EstadoCierreRespuesta> {
    if (usuario.rol !== 'secretaria' && usuario.rol !== 'administrador') {
      throw new ErrorAcceso('SIN_PERMISO', 'Inician el cierre la secretaria o el administrador');
    }
    const j = await this.bloquear(jornadaId);
    if (j.version !== e.version) {
      throw new ErrorNegocio(
        409,
        'VERSION_DESACTUALIZADA',
        'La jornada cambió desde que la consultó: actualice y vuelva a intentar',
      );
    }
    if (j.estado !== 'abierta') {
      throw new ErrorNegocio(409, 'ESTADO_INVALIDO', 'El cierre de esta jornada ya se inició');
    }
    const s = await this.verificacion.situacion(jornadaId, 'revision_jefe');
    if (s.bloqueantes.length > 0) throw PRECONDICIONES(s.bloqueantes);
    const r = await this.cambiarEstado(jornadaId, 'en_cierre');
    await this.notificaciones.crear({
      rol_destino: 'jefe_playa',
      tipo: 'cierre_iniciado',
      titulo: 'Cierre iniciado: revise y firme',
      cuerpo: 'Revise tiempos, tanqueos y novedades del día y firme la revisión.',
      enlace: '/admin/cierre',
      datos: { jornada_id: jornadaId },
      jornada_id: jornadaId,
    });
    // La parte de cada motorista ya está en firme: se les pide la firma (RF-065).
    const motoristas = await this.unidad.bd
      .selectFrom('jornada_motorista as jm')
      .innerJoin('empleado as e', 'e.id', 'jm.empleado_id')
      .innerJoin('usuario as u', 'u.id', 'e.usuario_id')
      .select('u.id')
      .where('jm.jornada_id', '=', jornadaId)
      .where('jm.en_turno', '=', true)
      .where('jm.hash_firma', 'is', null)
      .where('u.activo', '=', true)
      .execute();
    for (const u of motoristas) {
      await this.notificaciones.crear({
        usuario_id: u.id,
        tipo: 'firma_motorista',
        titulo: 'Firme su día',
        cuerpo: 'La jornada está en cierre: revise su pago en «Mi día» y firme.',
        enlace: '/playa/mi-dia',
        datos: { jornada_id: jornadaId },
        jornada_id: jornadaId,
      });
    }
    return r;
  }

  /** RF-043: revisión del jefe (en_cierre → revisada) o conciliación (revisada → conciliada). */
  async firmar(
    usuario: UsuarioSesion,
    jornadaId: string,
    e: FirmaCierreEntrada,
    origen: Pick<Origen, 'ip' | 'userAgent'>,
    auditoria: ContextoAuditoria = { usuarioId: usuario.id, ip: origen.ip },
  ): Promise<EstadoCierreRespuesta> {
    // Validar orden/rol y credencial (Argon2id) fuera de la transacción para no retener FOR UPDATE (PERF-06).
    const previa = await this.base
      .selectFrom('jornada')
      .select(['id', 'estado', 'version', 'version_liquidacion'])
      .where('id', '=', jornadaId)
      .executeTakeFirst();
    if (!previa) throw new ErrorNegocio(404, 'NO_ENCONTRADO', 'La jornada no existe');
    await this.exigirFirmante(
      usuario,
      {
        id: previa.id,
        estado: previa.estado,
        versionLiquidacion: previa.version_liquidacion,
      },
      e.etapa,
    );
    await this.verificarCredencial(usuario, e.etapa, e.credencial, origen);

    const ejecutarFirma = async () => {
      const j = await this.bloquear(jornadaId);
      const excepcion = await this.exigirFirmante(usuario, j, e.etapa);
      const s = await this.verificacion.situacion(jornadaId, e.etapa);
      if (s.bloqueantes.length > 0) throw PRECONDICIONES(s.bloqueantes);
      if (s.hash !== e.hash_resumen) throw RESUMEN_DESACTUALIZADO();

      await this.unidad.bd
        .insertInto('firma_jornada')
        .values({
          jornada_id: jornadaId,
          version_liquidacion: j.versionLiquidacion + 1,
          etapa: e.etapa,
          usuario_id: usuario.id,
          hash_resumen: s.hash,
          comentario: e.comentario ?? null,
        })
        .execute();
      if (excepcion) await this.marcarExcepcion(usuario, jornadaId, e.etapa, origen);
      const r = await this.cambiarEstado(
        jornadaId,
        e.etapa === 'revision_jefe' ? 'revisada' : 'conciliada',
      );
      const siguiente = e.etapa === 'revision_jefe' ? 'secretaria' : 'administrador';
      await this.notificaciones.crear({
        rol_destino: siguiente,
        tipo: 'cierre_firma',
        titulo:
          e.etapa === 'revision_jefe'
            ? 'Jornada revisada: concilie la caja'
            : 'Caja conciliada: apruebe el cierre',
        cuerpo: `${await this.nombreDe(usuario.id)} firmó la ${NOMBRE_ETAPA[e.etapa]}.`,
        enlace: '/admin/cierre',
        datos: { jornada_id: jornadaId },
        jornada_id: jornadaId,
      });
      return r;
    };
    return this.unidad.enTransaccion()
      ? ejecutarFirma()
      : this.unidad.ejecutar(auditoria, ejecutarFirma);
  }

  /** RN-17: revisada/conciliada → en_cierre (JP, SEC, ADM); → abierta solo el ADM. */
  async devolver(
    usuario: UsuarioSesion,
    jornadaId: string,
    e: DevolucionEntrada,
  ): Promise<EstadoCierreRespuesta> {
    const j = await this.bloquear(jornadaId);
    if (e.destino === 'abierta') {
      if (usuario.rol !== 'administrador') {
        throw new ErrorAcceso(
          'SIN_PERMISO',
          'Solo el administrador devuelve la jornada a operación',
        );
      }
      if (!['en_cierre', 'revisada', 'conciliada'].includes(j.estado)) {
        throw new ErrorNegocio(409, 'ESTADO_INVALIDO', 'La jornada no está en cierre');
      }
    } else {
      if (!['jefe_playa', 'secretaria', 'administrador'].includes(usuario.rol)) {
        throw new ErrorAcceso('SIN_PERMISO', 'Su rol no devuelve el cierre');
      }
      if (j.estado !== 'revisada' && j.estado !== 'conciliada') {
        throw new ErrorNegocio(409, 'ESTADO_INVALIDO', 'La jornada no tiene firmas que devolver');
      }
    }
    const invalidadas = await this.unidad.bd
      .updateTable('firma_jornada')
      .set({
        vigente: false,
        invalidada_en: new Date(),
        invalidada_motivo: `Devuelta por ${await this.nombreDe(usuario.id)}: ${e.motivo}`.slice(
          0,
          500,
        ),
      })
      .where('jornada_id', '=', jornadaId)
      .where('version_liquidacion', '=', j.versionLiquidacion + 1)
      .where('vigente', '=', true)
      .returning('usuario_id')
      .execute();
    const r = await this.cambiarEstado(jornadaId, e.destino);
    for (const usuarioId of new Set(invalidadas.map((f) => f.usuario_id))) {
      if (usuarioId === usuario.id) continue;
      await this.notificaciones.crear({
        usuario_id: usuarioId,
        tipo: 'cierre_devuelto',
        titulo: e.destino === 'abierta' ? 'Jornada devuelta a operación' : 'Cierre devuelto',
        cuerpo: e.motivo,
        enlace: '/admin/cierre',
        datos: { jornada_id: jornadaId },
        jornada_id: jornadaId,
      });
    }
    return r;
  }

  async nombreDe(usuarioId: string): Promise<string> {
    const u = await this.unidad.bd
      .selectFrom('usuario')
      .select('nombre_completo')
      .where('id', '=', usuarioId)
      .executeTakeFirst();
    return u?.nombre_completo ?? 'Un usuario';
  }

  /** Bloquea la fila de la jornada (dos firmas simultáneas no se cruzan). */
  async bloquear(jornadaId: string) {
    const j = await this.unidad.bd
      .selectFrom('jornada')
      .select(['id', 'estado', 'version', 'version_liquidacion'])
      .where('id', '=', jornadaId)
      .forUpdate()
      .executeTakeFirst();
    if (!j) throw new ErrorNegocio(404, 'NO_ENCONTRADO', 'La jornada no existe');
    return {
      id: j.id,
      estado: j.estado,
      version: j.version,
      versionLiquidacion: j.version_liquidacion,
    };
  }

  /**
   * Orden de las firmas, rol de la etapa y firmante distinto (RF-043). Devuelve `true` si firma por
   * la excepción: el administrador, cuando no hay otro usuario activo del rol.
   */
  async exigirFirmante(
    usuario: UsuarioSesion,
    j: { estado: string; versionLiquidacion: number; id: string },
    etapa: Etapa,
  ): Promise<boolean> {
    if (ETAPA_SIGUIENTE[j.estado as keyof typeof ETAPA_SIGUIENTE] !== etapa) {
      throw new ErrorNegocio(
        409,
        'FIRMA_FUERA_DE_ORDEN',
        j.estado === 'abierta'
          ? 'El cierre no se ha iniciado'
          : `La jornada está «${j.estado.replace('_', ' ')}»: no corresponde la ${NOMBRE_ETAPA[etapa]}`,
      );
    }
    const rol = ROL_ETAPA[etapa];
    let excepcion = false;
    if (usuario.rol !== rol) {
      if (
        usuario.rol !== 'administrador' ||
        (await this.verificacion.hayOtroActivo(rol, usuario.id))
      ) {
        throw new ErrorAcceso('SIN_PERMISO', `La ${NOMBRE_ETAPA[etapa]} no corresponde a su rol`);
      }
      excepcion = true;
    }
    const previas = await this.verificacion.firmas(j.id, j.versionLiquidacion + 1);
    const propias = previas.filter((f) => f.firmante.id === usuario.id);
    if (propias.length > 0) {
      // Solo el administrador firma dos etapas, y solo si nadie más activo tiene el rol de la etapa
      // que firma ahora (si hay otro administrador, aprueba el otro).
      const permitida =
        usuario.rol === 'administrador' &&
        !(await this.verificacion.hayOtroActivo(rol, usuario.id));
      if (!permitida) {
        throw new ErrorNegocio(
          409,
          'MISMO_FIRMANTE',
          'Usted ya firmó otra etapa de este cierre: debe firmar otra persona',
        );
      }
      excepcion = true;
    }
    return excepcion;
  }

  /** Contraseña de quien firma; el PIN solo para la revisión del jefe de playa. */
  async verificarCredencial(
    usuario: UsuarioSesion,
    etapa: Etapa,
    credencial: CredencialFirma | { contrasena: string },
    origen: Pick<Origen, 'ip' | 'userAgent'>,
  ): Promise<void> {
    if ('pin' in credencial) {
      if (etapa !== 'revision_jefe' || usuario.rol !== 'jefe_playa') {
        throw new ErrorNegocio(
          422,
          'CREDENCIAL_INVALIDA',
          'Esta firma se confirma con la contraseña',
        );
      }
      await this.pin.verificarPropio(usuario, credencial.pin, origen);
      return;
    }
    const u = await this.base
      .selectFrom('usuario')
      .select(['usuario', 'password_hash', 'bloqueado_hasta'])
      .where('id', '=', usuario.id)
      .executeTakeFirst();
    if (u?.bloqueado_hasta && u.bloqueado_hasta.getTime() > Date.now()) {
      throw new ErrorNegocio(401, 'CUENTA_BLOQUEADA', 'Cuenta bloqueada temporalmente');
    }
    if (!(await this.contrasenas.verificar(u?.password_hash, credencial.contrasena))) {
      // Fuera de la transacción: el intento fallido queda registrado y cuenta para el bloqueo.
      await registrarEventoSeguridad(this.base, {
        tipo: 'firma_fallida',
        usuarioId: usuario.id,
        usuarioIntentado: u?.usuario ?? null,
        ip: origen.ip,
        userAgent: origen.userAgent,
        detalle: { etapa },
      });
      await registrarEventoSeguridad(this.base, {
        tipo: 'login_fallido',
        usuarioId: usuario.id,
        usuarioIntentado: u?.usuario ?? null,
        ip: origen.ip,
        userAgent: origen.userAgent,
        detalle: { motivo: 'firma_cierre', etapa },
      });
      throw new ErrorNegocio(401, 'CREDENCIAL_INCORRECTA', 'La contraseña no es correcta');
    }
  }

  /** La excepción de RF-043 queda marcada en la auditoría. */
  async marcarExcepcion(
    usuario: UsuarioSesion,
    jornadaId: string,
    etapa: Etapa,
    origen: Pick<Origen, 'ip' | 'userAgent'>,
  ): Promise<void> {
    await registrarEventoSeguridad(this.unidad.bd, {
      tipo: 'firma_excepcion',
      usuarioId: usuario.id,
      ip: origen.ip,
      userAgent: origen.userAgent,
      detalle: { jornada_id: jornadaId, etapa, motivo: 'Sin otro usuario activo del rol' },
    });
  }

  /** Cambia el estado, sube la versión (D-1) y emite `jornada.estado` después del COMMIT. */
  async cambiarEstado(
    jornadaId: string,
    estado: EstadoCierreRespuesta['estado'],
    extra: { cerrada_en?: Date | null; version_liquidacion?: number } = {},
  ): Promise<EstadoCierreRespuesta> {
    const j = await this.unidad.bd
      .updateTable('jornada')
      .set((eb) => ({ estado, version: eb('version', '+', 1), ...extra }))
      .where('id', '=', jornadaId)
      .returning(['id', 'fecha', 'estado', 'version', 'version_liquidacion'])
      .executeTakeFirstOrThrow();
    const r: EstadoCierreRespuesta = {
      id: j.id,
      fecha: fechaTexto(j.fecha),
      estado: j.estado,
      version: j.version,
      version_liquidacion: j.version_liquidacion,
    };
    this.eventos.jornada({
      id: r.id,
      estado: r.estado,
      version: r.version,
      version_liquidacion: r.version_liquidacion,
    });
    return r;
  }
}

/** `fecha` llega como Date (medianoche local) o como texto según el tipo configurado. */
export function fechaTexto(f: Date | string): string {
  if (typeof f === 'string') return f.slice(0, 10);
  const d = new Date(f.getTime() - f.getTimezoneOffset() * 60_000);
  return d.toISOString().slice(0, 10);
}
