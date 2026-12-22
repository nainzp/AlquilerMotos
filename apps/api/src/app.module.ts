// T047 · Módulo raíz: configuración, registros, límites, base, guardas e interceptores globales.
import { randomUUID } from 'node:crypto';
import { type DynamicModule, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { BdModule } from './bd/bd.module.js';
import { UnidadDeTrabajoInterceptor } from './bd/unidad-trabajo.js';
import { FiltroErrores } from './comun/errores.js';
import { HoraServidorInterceptor } from './comun/hora-servidor.interceptor.js';
import { LimiteIpPrevioGuard, opcionesLimites } from './comun/limites.js';
import { PermisosGuard } from './comun/permisos.guard.js';
import { CONFIG, type Configuracion } from './config.js';
import { ConfigModule } from './config.module.js';
import { InfraModule, type OpcionesInfra } from './infra/infra.module.js';
import { ArchivosModule } from './modulos/archivos/archivos.module.js';
import { AuditoriaModule } from './modulos/auditoria/auditoria.module.js';
import { CatalogosModule } from './modulos/catalogos/catalogos.module.js';
import { ConfiguracionModule } from './modulos/configuracion/configuracion.module.js';
import { EmpresaModule } from './modulos/empresa/empresa.module.js';
import { NotificacionesModule } from './modulos/notificaciones/notificaciones.module.js';
import { AuthModule } from './modulos/auth/auth.module.js';
import { AutenticacionGuard } from './modulos/auth/autenticacion.guard.js';
import { SaludModule } from './modulos/salud/salud.module.js';
import { UsuariosModule } from './modulos/usuarios/usuarios.module.js';
import { JornadasModule } from './modulos/jornadas/jornadas.module.js';
import { PagosModule } from './modulos/pagos/pagos.module.js';
import { ServiciosModule } from './modulos/servicios/servicios.module.js';
import { ContratoModule } from './modulos/contrato/contrato.module.js';
import { GasolinaModule } from './modulos/gasolina/gasolina.module.js';
import { GastosModule } from './modulos/gastos/gastos.module.js';
import { NovedadesModule } from './modulos/novedades/novedades.module.js';
import { DronModule } from './modulos/dron/dron.module.js';
import { LiquidacionModule } from './modulos/liquidacion/liquidacion.module.js';
import { CierreModule } from './modulos/cierre/cierre.module.js';
import { SyncModule } from './modulos/sync/sync.module.js';
import { ReportesModule } from './modulos/reportes/reportes.module.js';
import { TableroModule } from './modulos/tablero/tablero.module.js';
import { DuenoModule } from './modulos/dueno/dueno.module.js';
import { PlanificadorModule } from './planificador/planificador.module.js';
import { TiempoRealModule } from './tiempo-real/tiempo-real.module.js';
import { TrabajosModule } from './trabajos/trabajos.module.js';

/** Nada de contraseñas, tokens ni *cookies* en los registros (R-18). */
export const RUTAS_CENSURADAS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-dispositivo-secreto"]',
  'res.headers["set-cookie"]',
];

const PATRON_REQUEST_ID = /^[A-Za-z0-9._-]{1,64}$/;

@Module({})
export class AppModule {
  static con(config: Configuracion, opciones: OpcionesInfra = {}): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ConfigModule.con(config),
        LoggerModule.forRootAsync({
          inject: [CONFIG],
          useFactory: (c: Configuracion) => ({
            pinoHttp: {
              level: c.LOG_NIVEL,
              redact: { paths: RUTAS_CENSURADAS, remove: true },
              genReqId: (req, res) => {
                const recibido = req.headers['x-request-id'];
                const id =
                  typeof recibido === 'string' && PATRON_REQUEST_ID.test(recibido)
                    ? recibido
                    : randomUUID();
                res.setHeader('X-Request-Id', id);
                return id;
              },
            },
          }),
        }),
        ThrottlerModule.forRootAsync({ inject: [CONFIG], useFactory: opcionesLimites }),
        BdModule,
        InfraModule.con(opciones),
        TrabajosModule,
        TiempoRealModule,
        AuthModule,
        SaludModule,
        ArchivosModule,
        ConfiguracionModule,
        EmpresaModule,
        NotificacionesModule,
        CatalogosModule,
        UsuariosModule,
        AuditoriaModule,
        JornadasModule,
        ServiciosModule,
        ContratoModule,
        PagosModule,
        GasolinaModule,
        GastosModule,
        NovedadesModule,
        DronModule,
        LiquidacionModule,
        CierreModule,
        ReportesModule,
        SyncModule,
        TableroModule,
        DuenoModule,
        PlanificadorModule,
      ],
      providers: [
        { provide: APP_FILTER, useClass: FiltroErrores },
        // Orden: límite IP previo (frena 401 masivos) → autenticación → límites (frena 403 masivos) → permisos.
        { provide: APP_GUARD, useClass: LimiteIpPrevioGuard },
        { provide: APP_GUARD, useClass: AutenticacionGuard },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: PermisosGuard },
        { provide: APP_INTERCEPTOR, useClass: HoraServidorInterceptor },
        { provide: APP_INTERCEPTOR, useClass: UnidadDeTrabajoInterceptor },
      ],
    };
  }
}
