// T094 · Cobros (RF-012, RF-013, RF-021): uno o varios pagos por servicio, sin superar el saldo; con
// saldo $0 un servicio «vendido» pasa a «pagado». En efectivo se calcula el cambio. El dron contratado con el
// alquiler se cobra en el mismo total: el pago abona primero al alquiler y lo que sobra va al dron en otra fila.
import { Injectable } from '@nestjs/common';
import type { PagoEntrada, ResultadoPago } from '@malibu/contratos';
import { recargoDe } from '@malibu/dominio';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { exigirAlcance } from '../../comun/alcance.js';
import { ErrorNegocio } from '../../comun/errores.js';
import { noEncontrado } from '../../comun/listados.js';
import type { Alcance } from '../../comun/permisos.js';
import { pesos } from '../../comun/pesos.js';
import { exigirAdjuntos } from '../../comun/registros.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { CambiosLiquidacion } from '../liquidacion/cambios.service.js';
import { idPagoDron } from '../dron/dron-alquiler.js';
import { EventosOperacion } from '../servicios/eventos.service.js';
import { ServiciosLectura, restar, saldoAlquiler, sumar } from '../servicios/lectura.service.js';
import {
  centavos,
  dispositivoRegistrado,
  ESTADO_INVALIDO,
  propiedad,
} from '../servicios/reglas.js';

@Injectable()
export class PagosService {
  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly lectura: ServiciosLectura,
    private readonly eventos: EventosOperacion,
    private readonly cambios: CambiosLiquidacion,
  ) {}

  /** Registra el pago; si el identificador ya existe (reenvío), devuelve el existente. */
  async crear(
    usuario: UsuarioSesion,
    alcance: Alcance | undefined,
    p: PagoEntrada,
    dispositivoId: string | null,
  ): Promise<{ resultado: ResultadoPago; creado: boolean }> {
    const bd = this.unidad.bd;
    const previo = await bd
      .selectFrom('pago as p')
      .leftJoin('registro_dron as r', 'r.id', 'p.registro_dron_id')
      .select((eb) => [
        'p.id',
        'p.registrado_por',
        eb.fn.coalesce('p.servicio_id', 'r.servicio_id').as('servicio_id'),
      ])
      .where('p.id', '=', p.id)
      .executeTakeFirst();
    if (previo) {
      if (alcance === 'propio') {
        const sPrevio = previo.servicio_id ? await this.lectura.fila(previo.servicio_id) : null;
        exigirAlcance(
          usuario,
          alcance,
          sPrevio ? propiedad(sPrevio) : { usuarioId: previo.registrado_por },
        );
      }
      const saldo = previo.servicio_id
        ? (await this.lectura.obtener(previo.servicio_id)).saldo
        : '0.00';
      return {
        resultado: { pago: await this.lectura.pago(p.id), saldo, cambio: null },
        creado: false,
      };
    }
    if (!p.servicio_id) {
      // Los cobros del dron se registran con su registro, en la misma transacción (RF-030, T110).
      throw new ErrorNegocio(
        422,
        'PAGO_DRON_EN_REGISTRO',
        'Los cobros del dron se registran junto con el registro del dron',
      );
    }
    // Bloquea el servicio: dos cobros simultáneos no superan juntos el saldo.
    const bloqueado = await bd
      .selectFrom('servicio')
      .select('id')
      .where('id', '=', p.servicio_id)
      .forUpdate()
      .executeTakeFirst();
    if (!bloqueado) throw noEncontrado('El servicio');
    const f = await this.lectura.fila(p.servicio_id);
    exigirAlcance(usuario, alcance, propiedad(f));
    if (f.estado === 'anulado')
      throw new ErrorNegocio(409, 'SERVICIO_ANULADO', 'El servicio está anulado');
    if (f.estado === 'liquidado') throw ESTADO_INVALIDO('El servicio ya está liquidado');

    const medio = await bd
      .selectFrom('medio_pago')
      .select(['id', 'es_efectivo', 'requiere_referencia', 'activo', 'recargo_pct'])
      .where('id', '=', p.medio_pago_id)
      .executeTakeFirst();
    if (!medio || !medio.activo) {
      throw new ErrorNegocio(422, 'MEDIO_INVALIDO', 'El medio de pago no existe o no está activo');
    }
    if (medio.requiere_referencia && !p.referencia) {
      throw new ErrorNegocio(
        422,
        'REFERENCIA_REQUERIDA',
        'Este medio de pago exige la referencia',
        [{ campo: 'referencia', mensaje: 'Referencia de 4 a 60 caracteres' }],
      );
    }
    const saldo = this.lectura.saldoDe(f);
    if (centavos(p.valor) > centavos(saldo)) {
      throw new ErrorNegocio(
        422,
        'PAGO_EXCEDE_SALDO',
        `El pago supera el saldo de ${pesos(saldo)}`,
      );
    }
    // El recargo del medio (8 % en el datáfono) se cobra aparte: no abona al saldo ni entra en la liquidación.
    const { recargo, total: cobrado } = recargoDe({ valor: p.valor, pct: medio.recargo_pct });
    let cambio: string | null = null;
    if (p.recibido) {
      if (!medio.es_efectivo) {
        throw new ErrorNegocio(
          422,
          'RECIBIDO_SOLO_EFECTIVO',
          'El valor recibido solo aplica al efectivo',
        );
      }
      if (centavos(p.recibido) < centavos(cobrado)) {
        throw new ErrorNegocio(
          422,
          'RECIBIDO_INSUFICIENTE',
          'El valor recibido es menor que el pago',
        );
      }
      cambio = restar(p.recibido, cobrado);
    }

    await exigirAdjuntos(bd, [p.comprobante_id], 'comprobante_pago');

    const alquiler = saldoAlquiler(f);
    const paraAlquiler = centavos(p.valor) > centavos(alquiler) ? alquiler : p.valor;
    const paraDron = restar(p.valor, paraAlquiler);
    const comun = {
      jornada_id: f.jornada_id,
      medio_pago_id: medio.id,
      recargo_pct: medio.recargo_pct,
      referencia: p.referencia ?? null,
      comprobante_id: p.comprobante_id ?? null,
      dispositivo_id: await dispositivoRegistrado(bd, dispositivoId),
      registrado_por: usuario.id,
    };
    // El recargo se calcula sobre el total cobrado y se separa sin perder pesos.
    const conAlquiler = centavos(paraAlquiler) > 0n;
    const recargoAlquiler =
      centavos(paraDron) > 0n
        ? recargoDe({ valor: paraAlquiler, pct: medio.recargo_pct }).recargo
        : recargo;
    if (conAlquiler) {
      await bd
        .insertInto('pago')
        .values({
          ...comun,
          id: p.id,
          servicio_id: f.id,
          concepto: p.concepto,
          valor: paraAlquiler,
          recargo: recargoAlquiler,
        })
        .execute();
    }
    if (centavos(paraDron) > 0n) {
      await bd
        .insertInto('pago')
        .values({
          ...comun,
          id: conAlquiler ? idPagoDron(p.id) : p.id,
          pago_principal_id: conAlquiler ? p.id : null,
          registro_dron_id: f.dron_id,
          concepto: 'dron',
          valor: paraDron,
          recargo: conAlquiler ? restar(recargo, recargoAlquiler) : recargo,
        })
        .execute();
    }
    const nuevoSaldo = restar(saldo, p.valor);
    const estado = f.estado === 'vendido' && centavos(nuevoSaldo) === 0n ? 'pagado' : f.estado;
    await bd
      .updateTable('servicio')
      .set((eb) => ({ estado, version: eb('version', '+', 1), actualizado_por: usuario.id }))
      .where('id', '=', f.id)
      .execute();
    await this.eventos.servicio(f.id);
    await this.eventos.caja(f.jornada_id);
    await this.cambios.revisarCierre(f.jornada_id);
    // La respuesta trae el cobro completo, aunque se guarde separado.
    const pago = await this.lectura.pago(p.id);
    return {
      resultado: {
        pago: { ...pago, valor: sumar(p.valor, '0.00'), recargo },
        saldo: nuevoSaldo,
        cambio,
      },
      creado: true,
    };
  }
}
