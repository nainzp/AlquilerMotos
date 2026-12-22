// T124 · Ahorro voluntario y firma del motorista (RF-064, RF-065, RN-24, P-L, P-N). El ahorro lo
// registran el propio motorista, el JP, la SEC o el ADM con la jornada sin cerrar; con retención no puede
// superar el pago neto preliminar. La firma la hace solo el propio motorista con su PIN sobre la huella
// de su comisión y su ahorro; si cambian, la firma queda sin efecto y se le notifica.
import { Injectable } from '@nestjs/common';
import type { AhorroEntrada, FirmaMotoristaEntrada, MotoristaJornada } from '@malibu/contratos';
import { Decimal } from '@malibu/dominio';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { exigirAlcance } from '../../comun/alcance.js';
import { ErrorAcceso, ErrorNegocio } from '../../comun/errores.js';
import { iso } from '../../comun/listados.js';
import type { Alcance } from '../../comun/permisos.js';
import { pesos } from '../../comun/pesos.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import type { Origen } from '../auth/auth.service.js';
import { PinService } from '../auth/pin.service.js';
import { dispositivoRegistrado } from '../servicios/reglas.js';
import { CambiosLiquidacion, huellaFirma } from './cambios.service.js';
import {
  CargadorLiquidacion,
  type DatosJornada,
  comisionDe,
  firmable,
  netoDe,
} from './cargador.service.js';
import { monto } from './lineas.js';

const JORNADA_CERRADA = () =>
  new ErrorNegocio(409, 'JORNADA_CERRADA', 'La jornada está cerrada: use la reapertura auditada');

@Injectable()
export class MotoristasService {
  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly cargador: CargadorLiquidacion,
    private readonly cambios: CambiosLiquidacion,
    private readonly pin: PinService,
  ) {}

  /** El motorista trabaja en la jornada: está en la lista del día o atendió algún servicio. */
  private exigirDeLaJornada(datos: DatosJornada, empleadoId: string): void {
    const esta =
      datos.motoristas.has(empleadoId) || datos.servicios.some((s) => s.motoristaId === empleadoId);
    if (!esta) {
      throw new ErrorNegocio(
        422,
        'MOTORISTA_SIN_JORNADA',
        'El motorista no está en la lista de motoristas de la jornada',
      );
    }
  }

  private async fila(jornadaId: string, empleadoId: string): Promise<MotoristaJornada> {
    const f = await this.unidad.bd
      .selectFrom('jornada_motorista')
      .select(['ahorro_voluntario', 'firmado_en', 'hash_firma'])
      .where('jornada_id', '=', jornadaId)
      .where('empleado_id', '=', empleadoId)
      .executeTakeFirstOrThrow();
    return {
      jornada_id: jornadaId,
      empleado_id: empleadoId,
      ahorro: monto(f.ahorro_voluntario),
      firma: {
        estado: f.hash_firma ? 'firmada' : 'pendiente',
        firmado_en: f.hash_firma ? iso(f.firmado_en) : null,
      },
    };
  }

  async ahorro(
    usuario: UsuarioSesion,
    alcance: Alcance | undefined,
    jornadaId: string,
    empleadoId: string,
    entrada: AhorroEntrada,
    dispositivo: string | null,
  ): Promise<MotoristaJornada> {
    exigirAlcance(usuario, alcance, { empleadoIds: [empleadoId] });
    const datos = await this.cargador.cargar(jornadaId);
    if (datos.jornada.estado === 'cerrada') throw JORNADA_CERRADA();
    this.exigirDeLaJornada(datos, empleadoId);

    const valor = new Decimal(entrada.valor);
    if (datos.jornada.snapshot.parametros['motorista.retiene_ahorro']) {
      const neto = netoDe(this.cargador.calcular(datos, []), empleadoId);
      if (valor.gt(neto)) {
        throw new ErrorNegocio(
          422,
          'AHORRO_SUPERA_NETO',
          `El ahorro (${pesos(entrada.valor)}) supera el pago neto de hoy (${pesos(neto)})`,
          [{ campo: 'valor', mensaje: `Máximo ${pesos(neto)}` }],
        );
      }
    }

    const anterior = datos.motoristas.get(empleadoId);
    const bd = this.unidad.bd;
    await bd
      .insertInto('jornada_motorista')
      .values({
        jornada_id: jornadaId,
        empleado_id: empleadoId,
        ahorro_voluntario: valor.toFixed(0),
        dispositivo_id: await dispositivoRegistrado(bd, dispositivo),
      })
      .onConflict((oc) =>
        oc
          .columns(['jornada_id', 'empleado_id'])
          .doUpdateSet({ ahorro_voluntario: valor.toFixed(0) }),
      )
      .execute();
    if (anterior && !valor.equals(anterior.ahorro)) {
      // Lo firmado ya no corresponde: si lo cambió otro, se le avisa al motorista.
      await this.cambios.invalidarFirma(jornadaId, empleadoId, usuario.empleadoId !== empleadoId);
    }
    await this.cambios.revisarCierre(jornadaId);
    this.cambios.publicar(jornadaId);
    return this.fila(jornadaId, empleadoId);
  }

  async firmar(
    usuario: UsuarioSesion,
    jornadaId: string,
    empleadoId: string,
    entrada: FirmaMotoristaEntrada,
    origen: Origen,
  ): Promise<MotoristaJornada> {
    if (usuario.rol !== 'motorista' || usuario.empleadoId !== empleadoId) {
      throw new ErrorAcceso('FUERA_DE_ALCANCE', 'Solo el propio motorista firma su día');
    }
    const datos = await this.cargador.cargar(jornadaId);
    if (datos.jornada.estado === 'cerrada') throw JORNADA_CERRADA();
    this.exigirDeLaJornada(datos, empleadoId);
    if (!firmable(datos)) {
      throw new ErrorNegocio(
        409,
        'FIRMA_ANTES_DEL_CIERRE',
        'Podrá firmar cuando la oficina inicie el cierre: antes, cada alquiler cambia su parte',
      );
    }
    await this.pin.verificarPropio(usuario, entrada.pin, origen);

    const calculo = this.cargador.calcular(datos);
    const ahorro = datos.motoristas.get(empleadoId)?.ahorro ?? '0.00';
    const actual = huellaFirma(jornadaId, empleadoId, comisionDe(calculo, empleadoId), ahorro);
    if (entrada.hash !== actual) {
      throw new ErrorNegocio(
        409,
        'HUELLA_DESACTUALIZADA',
        'Su comisión o su ahorro cambiaron mientras revisaba: actualice «Mi día» y firme de nuevo',
      );
    }
    const bd = this.unidad.bd;
    const firma = {
      firmado_en: new Date(),
      firmado_por: usuario.id,
      hash_firma: actual,
      dispositivo_id: await dispositivoRegistrado(bd, origen.dispositivoId),
    };
    await bd
      .insertInto('jornada_motorista')
      .values({ jornada_id: jornadaId, empleado_id: empleadoId, ...firma })
      .onConflict((oc) => oc.columns(['jornada_id', 'empleado_id']).doUpdateSet(firma))
      .execute();
    return this.fila(jornadaId, empleadoId);
  }
}
