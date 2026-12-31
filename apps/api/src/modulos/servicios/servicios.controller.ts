// T091 a T093 · Endpoints de servicios (contracts/api-rest.md §5): venta y consulta (M07), salida,
// llegada y corrección de horas (M09) y anulación (M07 N, o autorización de un administrador).
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import {
  AmpliacionServicio,
  AnulacionServicio,
  CambioMotoServicio,
  CambioMotoristaServicio,
  ConsultaServicios,
  CorreccionHoras,
  CorreccionMoto,
  DecisionExceso,
  DevolucionCliente,
  ListadoServicios,
  MarcaLlegada,
  MarcaSalida,
  RetiroReserva,
  ServicioCambios,
  ServicioDetalle,
  ServicioEntrada,
  type ServicioEntradaValida,
  ServicioRespuesta,
  Uuid,
} from '@malibu/contratos';
import {
  SinUnidadDeTrabajo,
  UnidadDeTrabajo,
  contextoDePeticion,
} from '../../bd/unidad-trabajo.js';
import { exigirAlcance } from '../../comun/alcance.js';
import { LimiteIngreso } from '../../comun/limites.js';
import { Permiso } from '../../comun/permisos.js';
import type { PeticionConSesion } from '../../comun/permisos.guard.js';
import { Respuesta } from '../../comun/respuesta.decorator.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { ValidacionZod } from '../../comun/validacion.pipe.js';
import { origen } from '../auth/auth.controller.js';
import { type ColumnaExcel, exportarListado } from '../reportes/exportar-listado.js';
import { AnulacionService } from './anulacion.service.js';
import { CambioMotoService } from './cambio-moto.service.js';
import { DevolucionesService } from './devoluciones.service.js';
import { armarServicio, exigirRango, ServiciosLectura } from './lectura.service.js';
import { propiedadEnPlaya } from './reglas.js';
import { ServiciosService } from './servicios.service.js';
import { TiempoService } from './tiempo.service.js';

const yo = (req: PeticionConSesion) => req.usuario as UsuarioSesion;

const ESTADOS: Record<ServicioRespuesta['estado'], string> = {
  vendido: 'Vendido',
  pagado: 'Pagado',
  en_agua: 'En el agua',
  finalizado: 'Finalizado',
  liquidado: 'Liquidado',
  anulado: 'Anulado',
};

/** Columnas de O-04 (SRS 7.4) en la exportación. */
const COLUMNAS: ColumnaExcel<ServicioRespuesta>[] = [
  { titulo: 'Hora de venta', valor: (s) => s.creado_en, tipo: 'instante', ancho: 20 },
  { titulo: 'Cliente', valor: (s) => s.cliente_nombre, ancho: 24 },
  { titulo: 'Moto', valor: (s) => s.moto?.nombre ?? 'En fila', ancho: 18 },
  { titulo: 'Plan', valor: (s) => s.plan.nombre, ancho: 14 },
  { titulo: 'Min. contratados', valor: (s) => s.minutos_contratados, tipo: 'numero' },
  { titulo: 'Menor con motorista', valor: (s) => s.motorista_menor?.nombre, ancho: 24 },
  { titulo: 'Motorista', valor: (s) => s.motorista?.nombre, ancho: 24 },
  { titulo: 'Vendedor', valor: (s) => s.vendedor?.nombre, ancho: 24 },
  { titulo: 'Salida', valor: (s) => s.salida_en, tipo: 'instante', ancho: 20 },
  { titulo: 'Llegada', valor: (s) => s.llegada_en, tipo: 'instante', ancho: 20 },
  { titulo: 'Min. reales', valor: (s) => s.minutos_reales, tipo: 'numero' },
  { titulo: 'Exceso (min)', valor: (s) => s.minutos_exceso, tipo: 'numero' },
  { titulo: 'Exceso sin cobrar (min)', valor: (s) => s.minutos_exonerados, tipo: 'numero' },
  { titulo: 'Por qué no se cobró', valor: (s) => s.exoneracion_motivo, ancho: 36 },
  {
    titulo: 'Cambio de moto',
    valor: (s) =>
      s.cambios_moto
        .map((c) => `${c.anterior.nombre} → ${c.nueva.nombre} (${c.motivo})`)
        .join('; '),
    ancho: 36,
  },
  { titulo: 'Valor total', valor: (s) => s.valor_total, tipo: 'monto' },
  { titulo: 'Dron', valor: (s) => s.dron?.valor, tipo: 'monto' },
  { titulo: 'Pagado', valor: (s) => s.pagado, tipo: 'monto' },
  { titulo: 'Saldo', valor: (s) => s.saldo, tipo: 'monto' },
  { titulo: 'Estado', valor: (s) => ESTADOS[s.estado] },
  { titulo: 'Novedad', valor: (s) => s.con_novedad },
];

@Controller('servicios')
export class ServiciosController {
  constructor(
    private readonly servicios: ServiciosService,
    private readonly tiempo: TiempoService,
    private readonly anulacion: AnulacionService,
    private readonly devoluciones: DevolucionesService,
    private readonly cambioMoto: CambioMotoService,
    private readonly lectura: ServiciosLectura,
    private readonly unidad: UnidadDeTrabajo,
  ) {}

  @Post()
  @Permiso('M07', 'C')
  @Respuesta(ServicioRespuesta)
  async crear(
    @Body(new ValidacionZod(ServicioEntrada)) e: ServicioEntradaValida,
    @Req() req: PeticionConSesion,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ServicioRespuesta> {
    const { servicio, creado } = await this.servicios.crear(
      yo(req),
      e,
      req.header('x-dispositivo-id') ?? null,
    );
    if (!creado) res.status(200);
    return servicio;
  }

  @Get()
  @Permiso('M07', 'L')
  @Respuesta(ListadoServicios)
  async listar(
    @Query(new ValidacionZod(ConsultaServicios)) c: ConsultaServicios,
    @Req() req: PeticionConSesion,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ListadoServicios | StreamableFile> {
    exigirRango(c);
    if (c.formato === 'xlsx') {
      return exportarListado({
        bd: this.unidad.bd,
        usuario: yo(req),
        modulo: 'M07',
        listado: 'servicios',
        filtros: ServiciosLectura.filtros(c) as Record<string, unknown>,
        columnas: COLUMNAS,
        filas: async () =>
          (await this.lectura.filas(yo(req), req.alcance, ServiciosLectura.filtros(c))).map(
            armarServicio,
          ),
        res,
      });
    }
    return this.lectura.listar(yo(req), req.alcance, c);
  }

  @Get(':id')
  @Permiso('M07', 'L')
  @Respuesta(ServicioDetalle)
  async obtener(@Param('id', new ValidacionZod(Uuid)) id: string, @Req() req: PeticionConSesion) {
    const f = await this.lectura.fila(id);
    exigirAlcance(yo(req), req.alcance, await propiedadEnPlaya(this.unidad.bd, yo(req), f));
    return this.lectura.detalle(f);
  }

  @Patch(':id')
  @Permiso('M07', 'A')
  @Respuesta(ServicioRespuesta)
  actualizar(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(ServicioCambios)) c: ServicioCambios,
    @Req() req: PeticionConSesion,
  ) {
    return this.servicios.actualizar(yo(req), req.alcance, id, c);
  }

  /** Más minutos antes de devolver la moto: es una venta adicional, por eso pide registrar ventas. */
  @Post(':id/ampliacion')
  @HttpCode(200)
  @Permiso('M07', 'C')
  @Respuesta(ServicioRespuesta)
  ampliar(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(AmpliacionServicio)) a: AmpliacionServicio,
    @Req() req: PeticionConSesion,
  ) {
    return this.servicios.ampliar(yo(req), req.alcance, id, a);
  }

  @Post(':id/salida')
  @HttpCode(200)
  @Permiso('M09', 'C')
  @Respuesta(ServicioRespuesta)
  salida(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(MarcaSalida)) m: MarcaSalida,
    @Req() req: PeticionConSesion,
  ) {
    return this.tiempo.salida(yo(req), req.alcance, id, m);
  }

  @Post(':id/llegada')
  @HttpCode(200)
  @Permiso('M09', 'C')
  @Respuesta(ServicioRespuesta)
  llegada(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(MarcaLlegada)) m: MarcaLlegada,
    @Req() req: PeticionConSesion,
  ) {
    return this.tiempo.llegada(yo(req), req.alcance, id, m);
  }

  @Patch(':id/horas')
  @Permiso('M09', 'A')
  @Respuesta(ServicioRespuesta)
  corregir(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(CorreccionHoras)) c: CorreccionHoras,
    @Req() req: PeticionConSesion,
  ) {
    return this.tiempo.corregir(yo(req), id, c);
  }

  /**
   * Cambiar la moto en el agua (RF-072): quien marca salidas y llegadas, y el administrador, que en M09 solo
   * tiene A. El servicio niega a los demás.
   */
  @Post(':id/cambio-moto')
  @HttpCode(200)
  @Permiso('M09', 'L')
  @Respuesta(ServicioRespuesta)
  cambiarMoto(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(CambioMotoServicio)) c: CambioMotoServicio,
    @Req() req: PeticionConSesion,
  ) {
    return this.cambioMoto.cambiar(yo(req), id, c, req.header('x-dispositivo-id') ?? null);
  }

  /** No cobrar el exceso, o volver a cobrarlo (RF-073): JP y ADM, como la corrección de horas. */
  @Patch(':id/exceso')
  @Permiso('M09', 'A')
  @Respuesta(ServicioRespuesta)
  decidirExceso(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(DecisionExceso)) d: DecisionExceso,
    @Req() req: PeticionConSesion,
  ) {
    return this.tiempo.decidirExceso(yo(req), id, d);
  }

  /** La moto quedó mal marcada y el alquiler ya terminó (RF-075): JP y ADM, como la corrección de horas. */
  @Patch(':id/moto')
  @Permiso('M09', 'A')
  @Respuesta(ServicioRespuesta)
  corregirMoto(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(CorreccionMoto)) c: CorreccionMoto,
    @Req() req: PeticionConSesion,
  ) {
    return this.cambioMoto.corregir(yo(req), id, c);
  }

  /** Definir o corregir quién atendió el alquiler: JP y ADM, como la corrección de horas. */
  @Patch(':id/motorista')
  @Permiso('M09', 'A')
  @Respuesta(ServicioRespuesta)
  cambiarMotorista(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(CambioMotoristaServicio)) c: CambioMotoristaServicio,
    @Req() req: PeticionConSesion,
  ) {
    return this.tiempo.cambiarMotorista(yo(req), id, c);
  }

  /** Quien vende retira de la fila una reserva sin pagos (27-dic-2026). */
  @Post(':id/retirar')
  @HttpCode(200)
  @Permiso('M07', 'C')
  @Respuesta(ServicioRespuesta)
  retirar(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(RetiroReserva)) r: RetiroReserva,
    @Req() req: PeticionConSesion,
  ) {
    return this.anulacion.retirarReserva(yo(req), req.alcance ?? null, id, r);
  }

  /** Devolver al cliente lo que pagó de más (RF-074): ADM, o quien cobra con la autorización de un administrador. */
  @Post(':id/devolucion')
  @HttpCode(200)
  @Permiso('M08', 'L')
  @LimiteIngreso()
  @SinUnidadDeTrabajo()
  @Respuesta(ServicioRespuesta)
  devolver(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(DevolucionCliente)) d: DevolucionCliente,
    @Req() req: PeticionConSesion,
  ) {
    return this.devoluciones.registrar(
      yo(req),
      id,
      d,
      origen(req),
      req.header('x-dispositivo-id') ?? null,
      contextoDePeticion(req),
    );
  }

  /** ADM, o quien vende con la autorización de un administrador (RF-014). */
  @Post(':id/anular')
  @HttpCode(200)
  @Permiso('M07', 'L')
  @LimiteIngreso()
  @SinUnidadDeTrabajo()
  @Respuesta(ServicioRespuesta)
  anular(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(AnulacionServicio)) a: AnulacionServicio,
    @Req() req: PeticionConSesion,
  ) {
    return this.anulacion.anularServicio(yo(req), id, a, origen(req), contextoDePeticion(req));
  }
}
