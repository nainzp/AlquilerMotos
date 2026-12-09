// T123 · Publicación de la liquidación preliminar (D-6): después de cada COMMIT que afecte el cálculo
// (servicios, tanqueos, gastos, dron, precio real o ahorros) recalcula con *debounce* de 2 s por jornada
// y emite `liquidacion.preliminar`. La oficina recibe las cifras por moto y los totales; los roles de
// playa, solo la señal para volver a pedir «Mi día»; el dueño, sus motos si `dueno.ve_preliminar`.
import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import type { EventoLiquidacionPreliminar, Rol } from '@malibu/contratos';
import { Decimal, aTexto } from '@malibu/dominio';
import { TiempoRealGateway } from '../../tiempo-real/tiempo-real.gateway.js';
import { CargadorLiquidacion } from './cargador.service.js';

type Carga = Omit<EventoLiquidacionPreliminar, 'evento_id' | 'emitido_en' | 'jornada_id'>;

const OFICINA: readonly Rol[] = ['administrador', 'secretaria', 'jefe_playa'];
const PLAYA: readonly Rol[] = ['motorista', 'planillero', 'vendedor'];

@Injectable()
export class PreliminarPublicador implements OnModuleDestroy {
  private readonly registro = new Logger('LiquidacionPreliminar');
  private readonly pendientes = new Map<string, NodeJS.Timeout>();
  /** Espera del *debounce* en milisegundos. */
  espera = 2_000;

  constructor(
    private readonly cargador: CargadorLiquidacion,
    private readonly tiempoReal: TiempoRealGateway,
  ) {}

  /** Programa la publicación. Llamarlo solo después del COMMIT (`UnidadDeTrabajo.alConfirmar`). */
  programar(jornadaId: string): void {
    clearTimeout(this.pendientes.get(jornadaId));
    const temporizador = setTimeout(() => {
      this.pendientes.delete(jornadaId);
      this.publicar(jornadaId).catch((error: unknown) =>
        this.registro.warn(`No se pudo publicar la preliminar de ${jornadaId}: ${String(error)}`),
      );
    }, this.espera);
    temporizador.unref();
    this.pendientes.set(jornadaId, temporizador);
  }

  async publicar(jornadaId: string): Promise<void> {
    const { datos, salida } = await this.cargador.liquidar(jornadaId);
    if (datos.jornada.estado === 'cerrada') return;
    const r = salida.resumenFinal;
    const porMoto = salida.porMoto.map((m) => ({
      moto_id: m.motoId,
      valor_venta: m.valorVenta,
      ingreso_dueno: m.ingresoDueno,
      motorista: m.motorista,
    }));
    const completa: Carga = {
      version: 0,
      por_moto: porMoto,
      totales: {
        valor_venta: r.totalVendido,
        ingreso_empresa: aTexto(
          new Decimal(r.ingresoEmpresaMotos).plus(new Decimal(r.ingresoEmpresaDron)),
        ),
        ingreso_duenos: r.ingresoDuenos,
        motoristas: r.comisionMotoristas,
      },
    };
    for (const rol of OFICINA)
      this.tiempoReal.emitir('liquidacion.preliminar', completa, { rol, jornadaId });
    const senal: Carga = { version: 0, por_moto: [], totales: null };
    for (const rol of PLAYA)
      this.tiempoReal.emitir('liquidacion.preliminar', senal, { rol, jornadaId });
    if (datos.jornada.snapshot.parametros['dueno.ve_preliminar']) {
      for (const duenoId of new Set(datos.motos.map((m) => m.duenoId))) {
        const propias = new Set(datos.motos.filter((m) => m.duenoId === duenoId).map((m) => m.id));
        this.tiempoReal.emitir(
          'liquidacion.preliminar',
          { version: 0, por_moto: porMoto.filter((m) => propias.has(m.moto_id)), totales: null },
          { duenoId, jornadaId },
        );
      }
    }
  }

  onModuleDestroy(): void {
    for (const t of this.pendientes.values()) clearTimeout(t);
    this.pendientes.clear();
  }
}
