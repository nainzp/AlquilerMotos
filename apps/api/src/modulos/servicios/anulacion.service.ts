// T093 · Anulación de servicios y pagos (RF-014, RN-18, D-4). La hace el administrador o, con su
// autorización digitada en el mismo dispositivo, quien puede registrar ventas o cobros.
import { Injectable } from '@nestjs/common';
import type {
  AnulacionPago,
  AnulacionServicio,
  RetiroReserva,
  PagoRespuesta,
  ServicioRespuesta,
} from '@malibu/contratos';
import { type ContextoAuditoria, UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { exigirAlcance, exigirPermiso } from '../../comun/alcance.js';
import { ErrorAcceso, ErrorNegocio } from '../../comun/errores.js';
import { noEncontrado } from '../../comun/listados.js';
import { alcanceDe, type Modulo } from '../../comun/permisos.js';
import { pesos } from '../../comun/pesos.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { AuthService, type Origen } from '../auth/auth.service.js';
import { jornadaPorId } from '../jornadas/jornada-actual.js';
import { EventosOperacion } from './eventos.service.js';
import { ServiciosLectura } from './lectura.service.js';
import {
  centavos,
  ESTADO_INVALIDO,
  exigirVersion,
  propiedad,
  VERSION_DESACTUALIZADA,
} from './reglas.js';
import { novedadDevolucion } from './servicios.service.js';
import { CambiosLiquidacion } from '../liquidacion/cambios.service.js';

@Injectable()
export class AnulacionService {
  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly lectura: ServiciosLectura,
    private readonly eventos: EventosOperacion,
    private readonly cambios: CambiosLiquidacion,
    private readonly auth: AuthService,
  ) {}

  /**
   * Con N en el módulo, anula por sí mismo. Si no, necesita C (registrar) y la autorización de un
   * administrador activo; devuelve quién autorizó.
   */
  private async autorizar(
    usuario: UsuarioSesion,
    modulo: Modulo,
    autorizacion: AnulacionServicio['autorizacion'],
    origen: Origen,
  ): Promise<{ autorizadoPor: string | null; alcance: ReturnType<typeof alcanceDe> }> {
    const propio = alcanceDe(usuario.rol, modulo, 'N');
    if (propio) return { autorizadoPor: null, alcance: propio };
    const alcance = exigirPermiso(usuario, modulo, 'C');
    if (!autorizacion) {
      throw new ErrorAcceso(
        'AUTORIZACION_REQUERIDA',
        'Se requiere la autorización de un administrador',
      );
    }
    const autorizadoPor = await this.auth.autorizarAdministrador(autorizacion, {
      ...origen,
      solicitadoPor: usuario.id,
    });
    return { autorizadoPor, alcance };
  }

  async anularServicio(
    usuario: UsuarioSesion,
    id: string,
    a: AnulacionServicio,
    origen: Origen,
    auditoria: ContextoAuditoria = { usuarioId: usuario.id, ip: origen.ip, motivo: a.motivo },
  ): Promise<ServicioRespuesta> {
    // Verificar existencia y autorización (Argon2id) fuera de la transacción para no retener FOR UPDATE (PERF-06).
    const existe = await this.unidad.bd
      .selectFrom('servicio')
      .select('id')
      .where('id', '=', id)
      .executeTakeFirst();
    if (!existe) throw noEncontrado('El servicio');
    const { autorizadoPor, alcance } = await this.autorizar(usuario, 'M07', a.autorizacion, origen);
    const ejecutar = () => this.anular(usuario, alcance, id, a, autorizadoPor, false);
    return this.unidad.enTransaccion() ? ejecutar() : this.unidad.ejecutar(auditoria, ejecutar);
  }

  /**
   * Retirar de la fila a quien reservó y se fue sin pagar (respuesta del cliente, 27-dic-2026): lo hace quien
   * vende, sin autorización, y queda en la auditoría con el motivo.
   */
  retirarReserva(
    usuario: UsuarioSesion,
    alcance: ReturnType<typeof alcanceDe>,
    id: string,
    r: RetiroReserva,
  ): Promise<ServicioRespuesta> {
    return this.anular(usuario, alcance, id, r, null, true);
  }

  private async anular(
    usuario: UsuarioSesion,
    alcance: ReturnType<typeof alcanceDe>,
    id: string,
    a: RetiroReserva,
    autorizadoPor: string | null,
    soloReserva: boolean,
  ): Promise<ServicioRespuesta> {
    {
      const bd = this.unidad.bd;
      // Bloquea el servicio antes de anular pagos para impedir cobros concurrentes sobre un servicio anulado.
      const bloqueado = await bd
        .selectFrom('servicio')
        .select('id')
        .where('id', '=', id)
        .forUpdate()
        .executeTakeFirst();
      if (!bloqueado) throw noEncontrado('El servicio');
      const f = await this.lectura.fila(id);
      exigirAlcance(usuario, alcance ?? undefined, propiedad(f));
      exigirVersion(f, a.version);
      if (f.estado === 'anulado') throw ESTADO_INVALIDO('El servicio ya está anulado');
      if (
        soloReserva &&
        (!f.es_reserva ||
          f.estado !== 'vendido' ||
          centavos(f.pagado) !== 0n ||
          centavos(f.dron_pagado) !== 0n)
      ) {
        throw new ErrorNegocio(
          409,
          'RESERVA_CON_PAGOS',
          'Solo se retira de la fila una reserva sin pagos ni salida: las demás se anulan con autorización',
        );
      }
      if (f.estado === 'en_agua') {
        throw new ErrorNegocio(
          409,
          'SERVICIO_EN_AGUA',
          'El servicio está en el agua: registre primero la llegada',
        );
      }
      if (f.estado === 'liquidado')
        throw ESTADO_INVALIDO('El servicio ya está liquidado: reabra la jornada');
      const j = await jornadaPorId(bd, f.jornada_id);
      if (j.estado === 'cerrada')
        throw new ErrorNegocio(409, 'JORNADA_CERRADA', 'La jornada está cerrada');

      const ahora = new Date();
      const pagos = await bd
        .updateTable('pago')
        .set({
          anulado: true,
          anulado_motivo: a.motivo,
          anulado_por: usuario.id,
          anulado_en: ahora,
        })
        .where((eb) =>
          eb.or([
            eb('servicio_id', '=', id),
            ...(f.dron_id ? [eb('registro_dron_id', '=', f.dron_id)] : []),
          ]),
        )
        .where('anulado', '=', false)
        .returning(['valor', 'recargo'])
        .execute();
      if (f.dron_id) {
        await bd
          .updateTable('registro_dron')
          .set({
            anulado: true,
            anulado_motivo: a.motivo,
            anulado_por: usuario.id,
            anulado_en: ahora,
          })
          .where('id', '=', f.dron_id)
          .execute();
      }
      const hecho = await bd
        .updateTable('servicio')
        .set((eb) => ({
          estado: 'anulado',
          anulado_motivo: a.motivo,
          anulado_por: usuario.id,
          autorizado_por: autorizadoPor,
          anulado_en: ahora,
          version: eb('version', '+', 1),
          actualizado_por: usuario.id,
        }))
        .where('id', '=', id)
        .where('version', '=', a.version)
        .executeTakeFirst();
      if (hecho.numUpdatedRows === 0n) throw VERSION_DESACTUALIZADA();
      const recibido = pagos.reduce((t, p) => t + centavos(p.valor) + centavos(p.recargo), 0n);
      if (recibido > 0n) {
        const monto = `${recibido / 100n}.${String(recibido % 100n).padStart(2, '0')}`;
        await novedadDevolucion(bd, {
          jornadaId: j.id,
          motoId: f.moto_id,
          servicioId: id,
          usuarioId: usuario.id,
          descripcion: `Devolución de ${pesos(monto)} por anulación del servicio. Motivo: ${a.motivo}`,
        });
        await this.eventos.caja(j.id);
      }
      await this.cambios.registrar(j.id);
      await this.eventos.servicio(id);
      await this.eventos.moto(j.id, f.moto_id);
      return this.lectura.obtener(id);
    }
  }

  async anularPago(
    usuario: UsuarioSesion,
    id: string,
    a: AnulacionPago,
    origen: Origen,
    auditoria: ContextoAuditoria = { usuarioId: usuario.id, ip: origen.ip, motivo: a.motivo },
  ): Promise<PagoRespuesta> {
    const existe = await this.unidad.bd
      .selectFrom('pago')
      .select('id')
      .where('id', '=', id)
      .executeTakeFirst();
    if (!existe) throw noEncontrado('El pago');
    const { alcance } = await this.autorizar(usuario, 'M08', a.autorizacion, origen);

    const ejecutar = async () => {
      const bd = this.unidad.bd;
      const pago = await bd
        .selectFrom('pago as p')
        .leftJoin('registro_dron as r', 'r.id', 'p.registro_dron_id')
        .select((eb) => [
          'p.id',
          'p.jornada_id',
          'p.anulado',
          'p.registrado_por',
          'p.pago_principal_id',
          eb.fn.coalesce('p.servicio_id', 'r.servicio_id').as('servicio_id'),
        ])
        .where('p.id', '=', id)
        .forUpdate('p')
        .executeTakeFirst();
      if (!pago) throw noEncontrado('El pago');
      const f = pago.servicio_id ? await this.lectura.fila(pago.servicio_id) : null;
      exigirAlcance(
        usuario,
        alcance ?? undefined,
        f ? propiedad(f) : { usuarioId: pago.registrado_por },
      );
      if (pago.anulado) throw new ErrorNegocio(409, 'PAGO_YA_ANULADO', 'El pago ya está anulado');
      // Un cobro de alquiler y dron son dos filas del mismo pago: se anula completo.
      const principal = pago.pago_principal_id ?? pago.id;
      await bd
        .updateTable('pago')
        .set({
          anulado: true,
          anulado_motivo: a.motivo,
          anulado_por: usuario.id,
          anulado_en: new Date(),
        })
        .where((eb) => eb.or([eb('id', '=', principal), eb('pago_principal_id', '=', principal)]))
        .where('anulado', '=', false)
        .execute();
      if (f) {
        const s = await this.lectura.obtener(f.id);
        // Si queda saldo y no ha salido, vuelve a «vendido» (RF-014).
        const estado = f.estado === 'pagado' && centavos(s.saldo) > 0n ? 'vendido' : f.estado;
        await bd
          .updateTable('servicio')
          .set((eb) => ({ estado, version: eb('version', '+', 1), actualizado_por: usuario.id }))
          .where('id', '=', f.id)
          .execute();
        await this.eventos.servicio(f.id);
      }
      await this.eventos.caja(pago.jornada_id);
      await this.cambios.revisarCierre(pago.jornada_id);
      return this.lectura.pago(id);
    };
    return this.unidad.enTransaccion() ? ejecutar() : this.unidad.ejecutar(auditoria, ejecutar);
  }
}
