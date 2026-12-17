import { Module } from '@nestjs/common';
import { DuenoController } from './dueno.controller.js';
import { DuenoService } from './dueno.service.js';

@Module({ controllers: [DuenoController], providers: [DuenoService] })
export class DuenoModule {}
