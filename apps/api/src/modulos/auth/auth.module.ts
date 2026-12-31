import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { AutorizacionService } from './autorizacion.service.js';
import { ContrasenasService } from './contrasenas.service.js';
import { PinController } from './pin.controller.js';
import { PinService } from './pin.service.js';
import { TokensService } from './tokens.service.js';

@Module({
  controllers: [AuthController, PinController],
  providers: [AuthService, AutorizacionService, ContrasenasService, TokensService, PinService],
  exports: [AuthService, AutorizacionService, ContrasenasService, TokensService, PinService],
})
export class AuthModule {}
