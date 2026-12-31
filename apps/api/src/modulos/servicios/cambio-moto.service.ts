// RF-072 · Cambio de moto con el servicio en el agua (pedido del cliente, 30-dic-2026): por ejemplo, una falla
// mecánica. Se puede hasta que se registre la llegada. El tiempo contratado sigue corriendo y toda la venta queda
// en la moto que termina; el tiempo de uso de cada una se separa para compararlo con su horómetro.
import { Injectable } from '@nestjs/common';
import type { CambioMotoServicio, CorreccionMoto, ServicioRespuesta } from '@malibu/contratos';
import type { z } from 'zod';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { exigirAlcance } from '../../comun/alcance.js';
import { ErrorAcceso, ErrorNegocio } from '../../comun/errores.js';
import { alcanceDe } from '../../comun/permisos.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { exigirAbierta, jornadaPorId } from '../jornadas/jornada-actual.js';
import { CambiosLiquidacion } from '../liquidacion/cambios.service.js';
import { EventosOperacion } from './eventos.service.js';
import { ServiciosLectura } from './lectura.service.js';
import {
  dispositivoRegistrado,
  ESTADO_INVALIDO,
  exigirMotoDisponible,
  exigirVersion,
  propiedadEnPlaya,
  VERSION_DESACTUALIZADA,
} from './reglas.js';
import { horaDeMarca, type RelojDispositivo } from './tiempo.service.js';

type Cambio = z.output<typeof import('@malibu/contratos').CambioMotoServicio>;

@Injectable()
export class CambioMotoService {
  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly lectura: ServiciosLectura,
    private readonly eventos: EventosOperacion,
    private readonly cambios: CambiosLiquidacion,
  ) {}

  /** ¿Ya se aplicó este cambio (reenvío)? */
  async registrado(id: string): Promise<boolean> {
    const previo = await this.unidad.bd
      .selectFrom('servicio_cambio_moto')
      .select('id')
      .where('id', '=', id)
      .executeTakeFirst();
    return !!previo;
  }

  async cambiar(
    usuario: UsuarioSesion,
    servicioId: string,
    entrada: CambioMotoServicio,
    dispositivoId: string | null,
    reloj?: RelojDispositivo,
  ): Promise<ServicioRespuesta> {
    const c = entrada as Cambio;
    const bd = this.unidad.bd;
    // Quien marca salidas y llegadas (C) o las corrige (A).
    const alcance = alcanceDe(usuario.rol, 'M09', 'C') ?? alcanceDe(usuario.rol, 'M09', 'A');
    if (!alcance) throw new ErrorAcceso('SIN_PERMISO', 'No tiene permiso para esta acción');
    await bd
      .selectFrom('servicio')
      .select('id')
      .where('id', '=', servicioId)
      .forUpdate()
      .executeTakeFirst();
    const f = await this.lectura.fila(servicioId);
    exigirAlcance(usuario, alcance, await propiedadEnPlaya(bd, usuario, f));
    if (f.cambios_moto.some((x) => x.id === c.id)) return this.lectura.obtener(servicioId);
    if (f.llegada_en) {
      throw ESTADO_INVALIDO('La moto ya volvió: después de la llegada no se puede cambiar');
    }
    if (f.estado !== 'en_agua' || !f.salida_en || !f.moto_id) {
      throw ESTADO_INVALIDO('El servicio no ha salido: la moto se elige al marcar la salida');
    }
    exigirVersion(f, c.version);
    const j = await jornadaPorId(bd, f.jornada_id);
    exigirAbierta(j);
    if (c.moto_id === f.moto_id) {
      throw new ErrorNegocio(
        422,
        'MISMA_MOTO',
        'Elija una moto distinta de la que está en el agua',
        [{ campo: 'moto_id', mensaje: 'Es la moto que ya tiene' }],
      );
    }
    const motivo = await bd
      .selectFrom('motivo_cambio_moto')
      .selectAll()
      .where('id', '=', c.motivo_id)
      .executeTakeFirst();
    // Sin señal pudo elegirse un motivo que la oficina inactivó después: la operación ya ocurrió y se acepta.
    if (!motivo || (!motivo.activo && !reloj)) {
      throw new ErrorNegocio(422, 'MOTIVO_INVALIDO', 'El motivo no existe o no está activo', [
        { campo: 'motivo_id', mensaje: 'Elija un motivo de la lista' },
      ]);
    }
    await exigirMotoDisponible(bd, j.id, c.moto_id);
    const { hora, origen } = horaDeMarca(c.hora_origen, c.cambiado_en, Date.now(), reloj);
    const anterior = Math.max(
      f.salida_en.getTime(),
      ...f.cambios_moto.map((x) => Date.parse(x.en)),
    );
    if (hora.getTime() <= anterior) {
      throw new ErrorNegocio(
        422,
        'HORA_INVALIDA',
        'El cambio debe ser posterior a la salida y al cambio anterior',
      );
    }

    await bd
      .insertInto('servicio_cambio_moto')
      .values({
        id: c.id,
        servicio_id: servicioId,
        jornada_id: j.id,
        moto_anterior_id: f.moto_id,
        moto_nueva_id: c.moto_id,
        motivo_id: motivo.id,
        nota: c.nota || null,
        cambiado_en: hora,
        origen,
        dispositivo_id: await dispositivoRegistrado(bd, dispositivoId),
        registrado_por: usuario.id,
      })
      .execute();
    // Primero vuelve la anterior: el índice ux_servicio_moto_en_agua admite un servicio por moto.
    const aMantenimiento = c.a_mantenimiento ?? motivo.a_mantenimiento;
    await bd
      .updateTable('jornada_moto')
      .set(
        aMantenimiento
          ? {
              estado: 'mantenimiento',
              observacion: `${motivo.nombre}${c.nota ? `: ${c.nota}` : ''}`.slice(0, 300),
            }
          : { estado: 'disponible' },
      )
      .where('jornada_id', '=', j.id)
      .where('moto_id', '=', f.moto_id)
      .execute();
    const hecho = await bd
      .updateTable('servicio')
      .set((eb) => ({
        moto_id: c.moto_id,
        version: eb('version', '+', 1),
        actualizado_por: usuario.id,
      }))
      .where('id', '=', servicioId)
      .where('version', '=', c.version)
      .executeTakeFirst();
    if (hecho.numUpdatedRows === 0n) throw VERSION_DESACTUALIZADA();
    await bd
      .updateTable('jornada_moto')
      .set({ estado: 'en_agua' })
      .where('jornada_id', '=', j.id)
      .where('moto_id', '=', c.moto_id)
      .execute();
    await this.cambios.registrar(j.id);
    await this.eventos.servicio(servicioId);
    await this.eventos.moto(j.id, f.moto_id);
    await this.eventos.moto(j.id, c.moto_id);
    return this.lectura.obtener(servicioId);
  }

  /**
   * RF-075: el alquiler ya terminó y quedó en la moto equivocada. La venta, los minutos y las novedades del
   * servicio pasan a la moto correcta; el motivo queda en la auditoría. Las horas y los pagos no cambian, y el
   * estado de las motos tampoco: lo de hoy en el agua es de otros servicios.
   */
  async corregir(
    usuario: UsuarioSesion,
    servicioId: string,
    c: CorreccionMoto,
  ): Promise<ServicioRespuesta> {
    const bd = this.unidad.bd;
    const f = await this.lectura.fila(servicioId);
    exigirVersion(f, c.version);
    if (f.estado !== 'finalizado') {
      throw ESTADO_INVALIDO(
        f.estado === 'en_agua'
          ? 'El servicio sigue en el agua: use «Cambiar la moto»'
          : 'La moto se corrige cuando el servicio ya terminó',
      );
    }
    const j = await jornadaPorId(bd, f.jornada_id);
    exigirAbierta(j);
    const rechazo = (codigo: string, mensaje: string) =>
      new ErrorNegocio(422, codigo, mensaje, [{ campo: 'moto_id', mensaje }]);
    if (c.moto_id === f.moto_id) throw rechazo('MISMA_MOTO', 'El servicio ya está en esa moto');
    const asignada = await bd
      .selectFrom('jornada_moto')
      .select('id')
      .where('jornada_id', '=', j.id)
      .where('moto_id', '=', c.moto_id)
      .executeTakeFirst();
    if (!asignada) throw rechazo('MOTO_SIN_JORNADA', 'Esa moto no trabajó en esta jornada');

    const hecho = await bd
      .updateTable('servicio')
      .set((eb) => ({
        moto_id: c.moto_id,
        version: eb('version', '+', 1),
        actualizado_por: usuario.id,
      }))
      .where('id', '=', servicioId)
      .where('version', '=', c.version)
      .executeTakeFirst();
    if (hecho.numUpdatedRows === 0n) throw VERSION_DESACTUALIZADA();
    await bd
      .updateTable('novedad')
      .set({ moto_id: c.moto_id })
      .where('servicio_id', '=', servicioId)
      .where('moto_id', '=', f.moto_id)
      .execute();
    await this.cambios.registrar(j.id);
    await this.eventos.servicio(servicioId);
    await this.eventos.moto(j.id, f.moto_id);
    await this.eventos.moto(j.id, c.moto_id);
    return this.lectura.obtener(servicioId);
  }
}
