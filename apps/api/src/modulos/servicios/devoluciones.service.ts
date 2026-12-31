// RF-074 · Devoluciones de dinero al cliente. Cuando un servicio pagado baja de valor o se anula, queda una
// novedad de devolución y se le avisa al administrador. Al registrar la devolución, el dinero sale de la caja por
// el medio que se use, el saldo queda en $0 y las novedades de devolución del servicio quedan resueltas.
import { Injectable } from '@nestjs/common';
import type { DevolucionCliente, ServicioRespuesta } from '@malibu/contratos';
import { type ContextoAuditoria, UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { exigirAlcance } from '../../comun/alcance.js';
import { ErrorNegocio } from '../../comun/errores.js';
import { noEncontrado } from '../../comun/listados.js';
import { pesos } from '../../comun/pesos.js';
import { exigirMedio } from '../../comun/registros.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { TiempoRealGateway } from '../../tiempo-real/tiempo-real.gateway.js';
import type { Origen } from '../auth/auth.service.js';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { idPagoDron } from '../dron/dron-alquiler.js';
import { jornadaPorId } from '../jornadas/jornada-actual.js';
import { CambiosLiquidacion } from '../liquidacion/cambios.service.js';
import { NotificacionesService } from '../notificaciones/notificaciones.service.js';
import { emitirNovedad } from './evento-novedad.js';
import { EventosOperacion } from './eventos.service.js';
import { restar, saldoAlquiler, saldoDron, ServiciosLectura } from './lectura.service.js';
import { centavos, dispositivoRegistrado, ESTADO_INVALIDO, propiedad } from './reglas.js';

@Injectable()
export class DevolucionesService {
  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly lectura: ServiciosLectura,
    private readonly eventos: EventosOperacion,
    private readonly cambios: CambiosLiquidacion,
    private readonly autorizacion: AutorizacionService,
    private readonly notificaciones: NotificacionesService,
    private readonly tiempoReal: TiempoRealGateway,
  ) {}

  private get emisor() {
    return { unidad: this.unidad, tiempoReal: this.tiempoReal };
  }

  /** Deja la devolución como novedad por resolver (RF-016, D-4) y le avisa al administrador. */
  async abrir(d: {
    jornadaId: string;
    motoId: string | null;
    servicioId: string;
    usuarioId: string;
    descripcion: string;
  }): Promise<void> {
    const bd = this.unidad.bd;
    const tipo = await bd
      .selectFrom('tipo_novedad')
      .select('id')
      .where('codigo', '=', 'devolucion')
      .executeTakeFirst();
    if (!tipo) {
      throw new ErrorNegocio(
        422,
        'TIPO_NOVEDAD_INEXISTENTE',
        'Falta el tipo de novedad «devolucion»',
      );
    }
    const id = crypto.randomUUID();
    await bd
      .insertInto('novedad')
      .values({
        id,
        jornada_id: d.jornadaId,
        tipo_novedad_id: tipo.id,
        moto_id: d.motoId,
        servicio_id: d.servicioId,
        descripcion: d.descripcion.slice(0, 1000),
        reportado_por: d.usuarioId,
      })
      .execute();
    const { fecha } = await jornadaPorId(bd, d.jornadaId);
    await this.notificaciones.crear({
      rol_destino: 'administrador',
      tipo: 'devolucion',
      titulo: 'Devolución al cliente por registrar',
      cuerpo: d.descripcion.slice(0, 200),
      enlace: `/admin/gastos-novedades?fecha=${fecha}&novedad=${id}`,
      datos: { novedad_id: id },
      jornada_id: d.jornadaId,
    });
    emitirNovedad(this.emisor, 'novedad.creada', d.jornadaId, {
      id,
      tipo: 'devolucion',
      moto_id: d.motoId,
      servicio_id: d.servicioId,
      estado: 'reportada',
      valor_ajuste: '0.00',
    });
  }

  /**
   * Registra el dinero que se le entregó al cliente. Lo hace el administrador, sin segunda aprobación, o quien
   * cobra con su autorización. Si el identificador ya existe (reenvío), no repite nada.
   */
  async registrar(
    usuario: UsuarioSesion,
    servicioId: string,
    d: DevolucionCliente,
    origen: Origen,
    dispositivoId: string | null,
    auditoria: ContextoAuditoria,
  ): Promise<ServicioRespuesta> {
    const { autorizadoPor, alcance } = await this.autorizacion.autorizar(
      usuario,
      'M08',
      d.autorizacion,
      origen,
    );
    return this.unidad.ejecutar({ ...auditoria, motivo: d.nota }, async () => {
      const bd = this.unidad.bd;
      // Mismo orden de bloqueo que al resolver una novedad: primero la novedad, después el servicio.
      const abiertas = await bd
        .selectFrom('novedad as n')
        .innerJoin('tipo_novedad as t', 't.id', 'n.tipo_novedad_id')
        .select(['n.id', 'n.moto_id'])
        .where('n.servicio_id', '=', servicioId)
        .where('n.estado', '=', 'reportada')
        .where('n.valor_ajuste', '=', '0')
        .where('t.codigo', '=', 'devolucion')
        .orderBy('n.id')
        .forUpdate('n')
        .execute();
      const bloqueado = await bd
        .selectFrom('servicio')
        .select('id')
        .where('id', '=', servicioId)
        .forUpdate()
        .executeTakeFirst();
      if (!bloqueado) throw noEncontrado('El servicio');
      const f = await this.lectura.fila(servicioId);
      exigirAlcance(usuario, alcance ?? undefined, propiedad(f));
      const previo = await bd
        .selectFrom('pago')
        .select('id')
        .where('id', '=', d.id)
        .executeTakeFirst();
      if (previo) return this.lectura.obtener(servicioId);

      if (f.estado === 'anulado') {
        throw ESTADO_INVALIDO(
          'El servicio está anulado y sus pagos ya no cuentan en la caja: apruebe la novedad de devolución',
        );
      }
      const j = await jornadaPorId(bd, f.jornada_id);
      if (j.estado === 'cerrada' || f.estado === 'liquidado') {
        throw new ErrorNegocio(
          409,
          'JORNADA_CERRADA',
          'La jornada está cerrada: use la reapertura',
        );
      }
      const saldo = this.lectura.saldoDe(f);
      if (centavos(saldo) >= 0n) {
        throw new ErrorNegocio(409, 'SIN_SALDO_A_FAVOR', 'El cliente no tiene saldo a favor');
      }
      const aFavor = restar('0.00', saldo);
      if (centavos(d.valor) !== centavos(aFavor)) {
        throw new ErrorNegocio(
          409,
          'DEVOLUCION_CAMBIO',
          `Ahora hay que devolver ${pesos(aFavor)}: revise el valor y vuelva a guardar`,
        );
      }
      const medio = await exigirMedio(bd, d.medio_pago_id);

      // Alquiler y dron se cobran juntos, pero cada uno cierra su saldo: dos filas del mismo movimiento.
      const deAlquiler = saldoAlquiler(f);
      const deDron = saldoDron(f);
      const conAlquiler = centavos(deAlquiler) !== 0n;
      const comun = {
        jornada_id: f.jornada_id,
        medio_pago_id: d.medio_pago_id,
        nota: d.nota,
        autorizado_por: autorizadoPor,
        dispositivo_id: await dispositivoRegistrado(bd, dispositivoId),
        registrado_por: usuario.id,
      };
      if (conAlquiler) {
        await bd
          .insertInto('pago')
          .values({
            ...comun,
            id: d.id,
            servicio_id: f.id,
            concepto: 'ajuste',
            valor: deAlquiler,
            referencia: d.referencia ?? null,
          })
          .execute();
      }
      if (centavos(deDron) !== 0n) {
        await bd
          .insertInto('pago')
          .values({
            ...comun,
            id: conAlquiler ? idPagoDron(d.id) : d.id,
            pago_principal_id: conAlquiler ? d.id : null,
            registro_dron_id: f.dron_id,
            concepto: 'dron',
            valor: deDron,
            referencia: d.referencia ?? null,
          })
          .execute();
      }
      await bd
        .updateTable('servicio')
        .set((eb) => ({
          // Un servicio que sigue en la fila y ya no debe nada queda pagado.
          estado: f.estado === 'vendido' ? 'pagado' : f.estado,
          version: eb('version', '+', 1),
          actualizado_por: usuario.id,
        }))
        .where('id', '=', f.id)
        .execute();

      if (abiertas.length > 0) {
        await bd
          .updateTable('novedad')
          .set({
            estado: 'aprobada',
            resuelto_por: autorizadoPor ?? usuario.id,
            resuelto_en: new Date(),
            comentario_resolucion:
              `Se devolvieron ${pesos(aFavor)} por ${medio.nombre}. ${d.nota}`.slice(0, 500),
          })
          .where(
            'id',
            'in',
            abiertas.map((n) => n.id),
          )
          .execute();
        for (const n of abiertas) {
          emitirNovedad(this.emisor, 'novedad.resuelta', f.jornada_id, {
            id: n.id,
            tipo: 'devolucion',
            moto_id: n.moto_id,
            servicio_id: f.id,
            estado: 'aprobada',
            valor_ajuste: '0.00',
          });
        }
      }
      await this.eventos.servicio(f.id);
      await this.eventos.caja(f.jornada_id);
      await this.cambios.revisarCierre(f.jornada_id);
      return this.lectura.obtener(f.id);
    });
  }
}
