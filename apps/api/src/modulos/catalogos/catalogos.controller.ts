// T068 a T071 · Endpoints de catálogos (contracts/api-rest.md §3): dueños (M04), flota (M03), personal
// (M05) y catálogos simples (M01). Los listados aceptan `?formato=xlsx`, que exige el permiso E.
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
  ConsultaCatalogo,
  ConsultaCatalogoSimple,
  ConsultaEmpleados,
  ConsultaMotos,
  DuenoCambios,
  DuenoEntrada,
  DuenoRespuesta,
  EmpleadoCambios,
  EmpleadoEntrada,
  EmpleadoRespuesta,
  IdCatalogo,
  MedioPagoCambios,
  MedioPagoEntrada,
  MedioPagoRespuesta,
  MotivoCambioMotoCambios,
  MotivoCambioMotoEntrada,
  MotivoCambioMotoRespuesta,
  MotoCambios,
  MotoEntrada,
  MotoRespuesta,
  Paginado,
  TipoGastoCambios,
  TipoGastoEntrada,
  TipoGastoRespuesta,
  TipoNovedadCambios,
  TipoNovedadEntrada,
  TipoNovedadRespuesta,
  Uuid,
} from '@malibu/contratos';
import { z } from 'zod';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { Permiso } from '../../comun/permisos.js';
import type { PeticionConSesion } from '../../comun/permisos.guard.js';
import { Respuesta } from '../../comun/respuesta.decorator.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { ValidacionZod } from '../../comun/validacion.pipe.js';
import { type ColumnaExcel, exportarListado } from '../reportes/exportar-listado.js';
import { CatalogosSimplesService, type TablaCatalogo } from './catalogos-simples.service.js';
import { DuenosService } from './duenos.service.js';
import { EmpleadosService } from './empleados.service.js';
import { MotosService } from './motos.service.js';

const yo = (req: PeticionConSesion) => req.usuario as UsuarioSesion;
const ESTADO = (activo: boolean) => (activo ? 'Activo' : 'Inactivo');

const COLUMNAS_DUENOS: ColumnaExcel<DuenoRespuesta>[] = [
  { titulo: 'Nombre', valor: (d) => d.nombre_completo, ancho: 30 },
  { titulo: 'Tipo doc.', valor: (d) => d.tipo_documento },
  { titulo: 'Documento', valor: (d) => d.numero_documento, ancho: 16 },
  { titulo: 'Teléfono', valor: (d) => d.telefono },
  { titulo: 'Correo', valor: (d) => d.email, ancho: 26 },
  { titulo: 'Motos', valor: (d) => d.motos.map((m) => m.nombre).join(', '), ancho: 30 },
  { titulo: 'Banco', valor: (d) => d.banco },
  { titulo: 'Tipo de cuenta', valor: (d) => d.tipo_cuenta },
  { titulo: 'Cuenta', valor: (d) => d.numero_cuenta, ancho: 16 },
  { titulo: 'Usuario de consulta', valor: (d) => d.usuario, ancho: 18 },
  { titulo: 'Estado', valor: (d) => ESTADO(d.activo) },
];

const COLUMNAS_MOTOS: ColumnaExcel<MotoRespuesta>[] = [
  { titulo: 'Código', valor: (m) => m.codigo },
  { titulo: 'Nombre', valor: (m) => m.nombre, ancho: 20 },
  { titulo: 'Dueño', valor: (m) => m.dueno, ancho: 28 },
  { titulo: 'Matrícula', valor: (m) => m.matricula },
  { titulo: 'Marca', valor: (m) => m.marca },
  { titulo: 'Modelo', valor: (m) => m.modelo },
  { titulo: 'Año', valor: (m) => m.anio, tipo: 'numero' },
  { titulo: 'Tanque (gal)', valor: (m) => m.capacidad_tanque_gal, tipo: 'decimal' },
  { titulo: 'Horómetro', valor: (m) => m.horometro, tipo: 'decimal' },
  { titulo: '% empresa propio', valor: (m) => m.porcentaje_empresa, tipo: 'decimal', ancho: 16 },
  { titulo: 'Estado', valor: (m) => ESTADO(m.activo) },
];

const COLUMNAS_EMPLEADOS: ColumnaExcel<EmpleadoRespuesta>[] = [
  { titulo: 'Nombre', valor: (e) => e.nombre_completo, ancho: 30 },
  { titulo: 'Tipo doc.', valor: (e) => e.tipo_documento },
  { titulo: 'Documento', valor: (e) => e.numero_documento, ancho: 16 },
  { titulo: 'Cargo', valor: (e) => e.cargo },
  { titulo: 'Teléfono', valor: (e) => e.telefono },
  { titulo: 'Banco', valor: (e) => e.banco },
  { titulo: 'Cuenta', valor: (e) => e.numero_cuenta, ancho: 16 },
  { titulo: 'Usuario', valor: (e) => e.usuario },
  { titulo: 'Estado', valor: (e) => ESTADO(e.activo) },
];

@Controller('duenos')
export class DuenosController {
  constructor(
    private readonly duenos: DuenosService,
    private readonly unidad: UnidadDeTrabajo,
  ) {}

  @Get()
  @Permiso('M04', 'L')
  @Respuesta(Paginado(DuenoRespuesta))
  async listar(
    @Query(new ValidacionZod(ConsultaCatalogo)) c: ConsultaCatalogo,
    @Req() req: PeticionConSesion,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Paginado<DuenoRespuesta> | StreamableFile> {
    if (c.formato === 'xlsx') {
      return exportarListado({
        bd: this.unidad.bd,
        usuario: yo(req),
        modulo: 'M04',
        listado: 'duenos',
        filtros: { busqueda: c.busqueda, estado: c.estado },
        columnas: COLUMNAS_DUENOS,
        filas: () => this.duenos.todos(yo(req), req.alcance, c),
        res,
      });
    }
    return this.duenos.listar(yo(req), req.alcance, c);
  }

  @Get(':id')
  @Permiso('M04', 'L')
  @Respuesta(DuenoRespuesta)
  obtener(@Param('id', new ValidacionZod(Uuid)) id: string, @Req() req: PeticionConSesion) {
    return this.duenos.obtener(yo(req), req.alcance, id);
  }

  @Post()
  @Permiso('M04', 'C')
  @Respuesta(DuenoRespuesta)
  crear(@Body(new ValidacionZod(DuenoEntrada)) e: DuenoEntrada, @Req() req: PeticionConSesion) {
    return this.duenos.crear(yo(req), e);
  }

  @Patch(':id')
  @Permiso('M04', 'A')
  @Respuesta(DuenoRespuesta)
  actualizar(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(DuenoCambios)) c: DuenoCambios,
    @Req() req: PeticionConSesion,
  ) {
    return this.duenos.actualizar(yo(req), id, c);
  }

  @Post(':id/inactivar')
  @HttpCode(200)
  @Permiso('M04', 'A')
  @Respuesta(DuenoRespuesta)
  inactivar(@Param('id', new ValidacionZod(Uuid)) id: string, @Req() req: PeticionConSesion) {
    return this.duenos.inactivar(yo(req), id);
  }
}

@Controller('motos')
export class MotosController {
  constructor(
    private readonly motos: MotosService,
    private readonly unidad: UnidadDeTrabajo,
  ) {}

  @Get()
  @Permiso('M03', 'L')
  @Respuesta(Paginado(MotoRespuesta))
  async listar(
    @Query(new ValidacionZod(ConsultaMotos)) c: ConsultaMotos,
    @Req() req: PeticionConSesion,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Paginado<MotoRespuesta> | StreamableFile> {
    if (c.formato === 'xlsx') {
      return exportarListado({
        bd: this.unidad.bd,
        usuario: yo(req),
        modulo: 'M03',
        listado: 'motos',
        filtros: { busqueda: c.busqueda, estado: c.estado, dueno_id: c.dueno_id },
        columnas: COLUMNAS_MOTOS,
        filas: () => this.motos.todas(yo(req), req.alcance, c),
        res,
      });
    }
    return this.motos.listar(yo(req), req.alcance, c);
  }

  @Get(':id')
  @Permiso('M03', 'L')
  @Respuesta(MotoRespuesta)
  obtener(@Param('id', new ValidacionZod(Uuid)) id: string, @Req() req: PeticionConSesion) {
    return this.motos.obtener(yo(req), req.alcance, id);
  }

  @Post()
  @Permiso('M03', 'C')
  @Respuesta(MotoRespuesta)
  crear(@Body(new ValidacionZod(MotoEntrada)) e: MotoEntrada, @Req() req: PeticionConSesion) {
    return this.motos.crear(yo(req), e);
  }

  @Patch(':id')
  @Permiso('M03', 'A')
  @Respuesta(MotoRespuesta)
  actualizar(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(MotoCambios)) c: MotoCambios,
    @Req() req: PeticionConSesion,
  ) {
    return this.motos.actualizar(yo(req), id, c);
  }

  @Post(':id/inactivar')
  @HttpCode(200)
  @Permiso('M03', 'A')
  @Respuesta(MotoRespuesta)
  inactivar(@Param('id', new ValidacionZod(Uuid)) id: string, @Req() req: PeticionConSesion) {
    return this.motos.inactivar(yo(req), id);
  }
}

@Controller('empleados')
export class EmpleadosController {
  constructor(
    private readonly empleados: EmpleadosService,
    private readonly unidad: UnidadDeTrabajo,
  ) {}

  @Get()
  @Permiso('M05', 'L')
  @Respuesta(Paginado(EmpleadoRespuesta))
  async listar(
    @Query(new ValidacionZod(ConsultaEmpleados)) c: ConsultaEmpleados,
    @Req() req: PeticionConSesion,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Paginado<EmpleadoRespuesta> | StreamableFile> {
    if (c.formato === 'xlsx') {
      // La matriz 3.3 no da E sobre M05 a ningún rol: responde 403 registrado.
      return exportarListado({
        bd: this.unidad.bd,
        usuario: yo(req),
        modulo: 'M05',
        listado: 'personal',
        filtros: { busqueda: c.busqueda, estado: c.estado, cargo: c.cargo },
        columnas: COLUMNAS_EMPLEADOS,
        filas: () => this.empleados.todos(yo(req), c),
        res,
      });
    }
    return this.empleados.listar(yo(req), c);
  }

  @Get(':id')
  @Permiso('M05', 'L')
  @Respuesta(EmpleadoRespuesta)
  obtener(@Param('id', new ValidacionZod(Uuid)) id: string, @Req() req: PeticionConSesion) {
    return this.empleados.obtener(yo(req), id);
  }

  @Post()
  @Permiso('M05', 'C')
  @Respuesta(EmpleadoRespuesta)
  crear(
    @Body(new ValidacionZod(EmpleadoEntrada)) e: EmpleadoEntrada,
    @Req() req: PeticionConSesion,
  ) {
    return this.empleados.crear(yo(req), e);
  }

  @Patch(':id')
  @Permiso('M05', 'A')
  @Respuesta(EmpleadoRespuesta)
  actualizar(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(EmpleadoCambios)) c: EmpleadoCambios,
    @Req() req: PeticionConSesion,
  ) {
    return this.empleados.actualizar(yo(req), id, c);
  }

  @Post(':id/inactivar')
  @HttpCode(200)
  @Permiso('M05', 'A')
  @Respuesta(EmpleadoRespuesta)
  inactivar(@Param('id', new ValidacionZod(Uuid)) id: string, @Req() req: PeticionConSesion) {
    return this.empleados.inactivar(yo(req), id);
  }
}

/** Controlador de un catálogo simple: GET (M01 L), POST (M01 C) y PATCH (M01 A); no hay DELETE. */
function controladorCatalogo<E extends z.ZodType, C extends z.ZodType, R extends z.ZodType>(
  ruta: string,
  tabla: TablaCatalogo,
  esquemas: { entrada: E; cambios: C; respuesta: R },
) {
  @Controller(ruta)
  class ControladorCatalogo {
    constructor(readonly catalogos: CatalogosSimplesService) {}

    @Get()
    @Permiso('M01', 'L')
    @Respuesta(z.array(esquemas.respuesta))
    listar(@Query(new ValidacionZod(ConsultaCatalogoSimple)) c: ConsultaCatalogoSimple) {
      return this.catalogos.listar<z.infer<R>>(tabla, c);
    }

    @Post()
    @Permiso('M01', 'C')
    @Respuesta(esquemas.respuesta)
    crear(@Body(new ValidacionZod(esquemas.entrada)) e: z.infer<E>) {
      return this.catalogos.crear<z.infer<R>>(tabla, e as Record<string, unknown>);
    }

    @Patch(':id')
    @Permiso('M01', 'A')
    @Respuesta(esquemas.respuesta)
    actualizar(
      @Param('id', new ValidacionZod(IdCatalogo)) id: number,
      @Body(new ValidacionZod(esquemas.cambios)) c: z.infer<C>,
    ) {
      return this.catalogos.actualizar<z.infer<R>>(tabla, id, c as Record<string, unknown>);
    }
  }
  return ControladorCatalogo;
}

export const MediosPagoController = controladorCatalogo('medios-pago', 'medio_pago', {
  entrada: MedioPagoEntrada,
  cambios: MedioPagoCambios,
  respuesta: MedioPagoRespuesta,
});
export const TiposGastoController = controladorCatalogo('tipos-gasto', 'tipo_gasto', {
  entrada: TipoGastoEntrada,
  cambios: TipoGastoCambios,
  respuesta: TipoGastoRespuesta,
});
export const TiposNovedadController = controladorCatalogo('tipos-novedad', 'tipo_novedad', {
  entrada: TipoNovedadEntrada,
  cambios: TipoNovedadCambios,
  respuesta: TipoNovedadRespuesta,
});
export const MotivosCambioMotoController = controladorCatalogo(
  'motivos-cambio-moto',
  'motivo_cambio_moto',
  {
    entrada: MotivoCambioMotoEntrada,
    cambios: MotivoCambioMotoCambios,
    respuesta: MotivoCambioMotoRespuesta,
  },
);
