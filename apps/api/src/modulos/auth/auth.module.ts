import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { ContrasenasService } from './contrasenas.service.js';
import { TokensService } from './tokens.service.js';

@Module({
  controllers: [AuthController],
  providers: [AuthService, ContrasenasService, TokensService],
  exports: [ContrasenasService, TokensService],
})
export class AuthModule {}
