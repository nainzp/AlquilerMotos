// Contrato de alquiler. Consultarlo pide registrar ventas (M07 C), no solo verlas: trae documentos, celulares y
// firmas, que el motorista y el dueño no necesitan. El vendedor ve solo los suyos. El texto lo cambia el
// administrador (M01 A) y lo leen la secretaria y el jefe de playa (M01 L).
import { Body, Controller, Get, Param, Put, Req, StreamableFile } from '@nestjs/common';
import {
  ArchivoPdf,
  CambioAcompanantes,
  ContratoRespuesta,
  PlantillaContrato,
  PlantillaEntrada,
  Uuid,
} from '@malibu/contratos';
import { Permiso } from '../../comun/permisos.js';
import type { PeticionConSesion } from '../../comun/permisos.guard.js';
import { Respuesta } from '../../comun/respuesta.decorator.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { ValidacionZod } from '../../comun/validacion.pipe.js';
import { ContratoService } from './contrato.service.js';

const yo = (req: PeticionConSesion) => req.usuario as UsuarioSesion;

@Controller()
export class ContratoController {
  constructor(private readonly contratos: ContratoService) {}

  @Get('servicios/:id/contrato')
  @Permiso('M07', 'C')
  @Respuesta(ContratoRespuesta)
  obtener(@Param('id', new ValidacionZod(Uuid)) id: string, @Req() req: PeticionConSesion) {
    return this.contratos.obtener(yo(req), req.alcance, id);
  }

  /** Agregar o corregir acompañantes antes de registrar la llegada. */
  @Put('servicios/:id/contrato/acompanantes')
  @Permiso('M07', 'C')
  @Respuesta(ContratoRespuesta)
  cambiarAcompanantes(
    @Param('id', new ValidacionZod(Uuid)) id: string,
    @Body(new ValidacionZod(CambioAcompanantes)) c: CambioAcompanantes,
    @Req() req: PeticionConSesion,
  ) {
    return this.contratos.cambiarAcompanantes(yo(req), req.alcance, id, c);
  }

  @Get('servicios/:id/contrato.pdf')
  @Permiso('M07', 'C')
  @Respuesta(ArchivoPdf)
  async pdf(@Param('id', new ValidacionZod(Uuid)) id: string, @Req() req: PeticionConSesion) {
    const { bytes, nombre } = await this.contratos.pdf(yo(req), req.alcance, id);
    return new StreamableFile(bytes, {
      type: 'application/pdf',
      disposition: `attachment; filename="${nombre}"`,
      length: bytes.byteLength,
    });
  }

  @Get('contrato/plantilla')
  @Permiso('M01', 'L')
  @Respuesta(PlantillaContrato)
  plantilla() {
    return this.contratos.plantilla();
  }

  @Put('contrato/plantilla')
  @Permiso('M01', 'A')
  @Respuesta(PlantillaContrato)
  cambiarPlantilla(
    @Body(new ValidacionZod(PlantillaEntrada)) e: PlantillaEntrada,
    @Req() req: PeticionConSesion,
  ) {
    return this.contratos.cambiarPlantilla(yo(req), e);
  }
}
