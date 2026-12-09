// T074 · Endpoints de usuarios (contracts/api-rest.md §3, M02: solo el administrador).
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, Req } from '@nestjs/common';
import {
  ClaveRestablecida,
  ConsultaUsuarios,
  Paginado,
  SinContenido,
  UsuarioCambios,
  UsuarioCreado,
  UsuarioEntrada,
  UsuarioRespuesta,
  Uuid,
} from '@malibu/contratos';
import { Permiso } from '../../comun/permisos.js';
import type { PeticionConSesion } from '../../comun/permisos.guard.js';
import { Respuesta } from '../../comun/respuesta.decorator.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { ValidacionZod } from '../../comun/validacion.pipe.js';
import { UsuariosService } from './usuarios.service.js';

const yo = (req: PeticionConSesion) => req.usuario as UsuarioSesion;
const IdUsuario = new ValidacionZod(Uuid);

@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly usuarios: UsuariosService) {}

  @Get()
  @Permiso('M02', 'L')
  @Respuesta(Paginado(UsuarioRespuesta))
  listar(@Query(new ValidacionZod(ConsultaUsuarios)) c: ConsultaUsuarios) {
    return this.usuarios.listar(c);
  }

  @Get(':id')
  @Permiso('M02', 'L')
  @Respuesta(UsuarioRespuesta)
  obtener(@Param('id', IdUsuario) id: string) {
    return this.usuarios.obtener(id);
  }

  @Post()
  @Permiso('M02', 'C')
  @Respuesta(UsuarioCreado)
  crear(@Body(new ValidacionZod(UsuarioEntrada)) e: UsuarioEntrada, @Req() req: PeticionConSesion) {
    return this.usuarios.crear(yo(req), e);
  }

  @Patch(':id')
  @Permiso('M02', 'A')
  @Respuesta(UsuarioRespuesta)
  actualizar(
    @Param('id', IdUsuario) id: string,
    @Body(new ValidacionZod(UsuarioCambios)) c: UsuarioCambios,
    @Req() req: PeticionConSesion,
  ) {
    return this.usuarios.actualizar(yo(req), id, c);
  }

  @Post(':id/restablecer-clave')
  @HttpCode(200)
  @Permiso('M02', 'A')
  @Respuesta(ClaveRestablecida)
  restablecer(@Param('id', IdUsuario) id: string, @Req() req: PeticionConSesion) {
    return this.usuarios.restablecerClave(yo(req), id);
  }

  @Post(':id/cerrar-sesiones')
  @HttpCode(204)
  @Permiso('M02', 'A')
  @Respuesta(SinContenido)
  async cerrarSesiones(@Param('id', IdUsuario) id: string, @Req() req: PeticionConSesion) {
    await this.usuarios.cerrarSesiones(yo(req), id);
  }

  @Post(':id/desbloquear')
  @HttpCode(204)
  @Permiso('M02', 'A')
  @Respuesta(SinContenido)
  async desbloquear(@Param('id', IdUsuario) id: string, @Req() req: PeticionConSesion) {
    await this.usuarios.desbloquear(yo(req), id);
  }
}
