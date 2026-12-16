---

description: "Lista de tareas del Sistema de gestión de alquiler de motos acuáticas (Malibú Sky)"
---

# Tareas: Sistema web de gestión de alquiler de motos acuáticas (Malibú Sky)

**Entrada**: documentos de diseño de `specs/001-gestion-alquiler-motos/` ([plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)) y el SRS v1.3 (`docs/SRS_Sistema_Alquiler_Motos_Acuaticas.md`), que es la fuente de verdad de reglas, validaciones y textos.

**Prerrequisitos**: plan.md y spec.md (obligatorios); research.md, data-model.md y contracts/ (usados).

**Pruebas**: **incluidas y obligatorias**. La constitución v1.0.0 exige 100 % de ramas en el motor y que todo cambio de regla empiece por su prueba (principio IV), y define compuertas de cambio, de entrega semanal y de producción. Las pruebas de cada historia se escriben primero y deben fallar antes de implementar.

**Organización**: una fase por historia de usuario de spec.md, en su orden de prioridad, para implementar y probar cada una por separado.

## Formato: `[ID] [P?] [Historia] Descripción`

- **[P]**: se puede hacer en paralelo (archivos distintos, sin dependencias pendientes).
- **[USn]**: historia de usuario de spec.md a la que pertenece la tarea.
- Cada tarea nombra su archivo o carpeta exacta.

## Convenciones de rutas (plan.md, «Estructura del proyecto»)

- API: `apps/api/src/`, pruebas en `apps/api/test/`. PWA: `apps/web/src/`. Motor: `packages/dominio/src/`, pruebas en `packages/dominio/test/`. Esquemas: `packages/contratos/src/`. Base: `db/migraciones/`, `db/semillas/`, `db/test/`. Extremo a extremo: `e2e/`. Carga: `carga/`. Infraestructura: `infra/`.
- Nombres de paquete: `@malibu/api`, `@malibu/web`, `@malibu/dominio`, `@malibu/contratos`, `@malibu/db`.
- Reglas transversales para **todas** las tareas: montos como texto decimal en JSON y `Decimal` en código, nunca `number` (R-05); errores con el formato `{codigo, mensaje, detalles}` de [contracts/api-rest.md](contracts/api-rest.md) §1; textos de interfaz en español de Colombia; cada endpoint declara su permiso de la matriz 3.3 del SRS v1.3; las escrituras van dentro de la unidad de trabajo que fija el contexto de auditoría (R-10).

---

## Fase 1: Preparación (infraestructura compartida)

**Propósito**: crear el monorepo, las herramientas y los esqueletos de cada paquete.

- [X] T001 Crear el monorepo en la raíz: `package.json` (privado, `"packageManager": "pnpm@11.24.0"`, `"engines": {"node": ">=22.12"}` (hecho: pnpm 11 y Node 22.12, que trae `require` de módulos ESM), scripts `dev`, `verificar` = lint + tipos + `vitest run` en todos los paquetes, `db:migrar`, `db:semillas`, `e2e`, `carga`, `lighthouse`), `pnpm-workspace.yaml` (`apps/*`, `packages/*`, `db`, `e2e`, `carga`), `.nvmrc` con `22` y `.npmrc`
- [X] T002 [P] Crear `tsconfig.base.json` en la raíz con `strict: true`, `noUncheckedIndexedAccess: true`, `target: ES2022`, `moduleResolution: bundler` y alias `@malibu/dominio` y `@malibu/contratos`
- [X] T003 [P] Configurar ESLint (configuración plana con `typescript-eslint`) y Prettier en `eslint.config.js`, `.prettierrc` y `.editorconfig` de la raíz; regla que prohíbe `parseFloat` y `Number(` sobre montos en `packages/dominio` mediante `no-restricted-syntax`
- [X] T004 [P] Configurar Vitest para el monorepo en el `vitest.config.ts` de la raíz (`test.projects`; Vitest 4 y posteriores ya no leen `vitest.workspace.ts`) con cobertura `v8`
- [X] T005 Crear `packages/dominio/` (`package.json` como `@malibu/dominio` con `decimal.js` y `@noble/hashes`, `tsconfig.json`, `vitest.config.ts` con umbral de cobertura `branches: 100, functions: 100, lines: 100, statements: 100`, `src/index.ts`) sin dependencias de Node ni del navegador
- [X] T006 [P] Crear `packages/contratos/` (`package.json` como `@malibu/contratos` con `zod`, `tsconfig.json`, `src/index.ts`)
- [X] T007 Crear `apps/api/` con NestJS (`package.json` como `@malibu/api`, `nest-cli.json`, `src/main.ts`, `src/app.module.ts`, `vitest.config.ts` con `unplugin-swc` para decoradores y umbral de cobertura `lines: 70, statements: 70`, RNF-18) y dependencias de research R-04, R-08, R-12, R-13, R-16, R-17 y R-21: `kysely`, `pg`, `kysely-codegen`, `argon2`, `jose`, `cookie-parser`, `@nestjs/websockets`, `@nestjs/platform-socket.io`, `@nestjs/schedule`, `@nestjs/throttler`, `helmet`, `nestjs-pino`, `pg-boss`, `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`, `file-type`, `exceljs`, `playwright-core`, `prom-client`, `decimal.js`, `@date-fns/tz`, `supertest`, `@testcontainers/postgresql`
- [X] T008 Crear `apps/web/` con Vite + React 18 + TypeScript (`package.json` como `@malibu/web`, `vite.config.ts` con `vite-plugin-pwa` en modo `injectManifest`, `index.html`, `src/main.tsx`) y dependencias de R-14 y R-18: `react-router-dom@6`, `@tanstack/react-query`, `dexie`, `socket.io-client`, `tailwindcss@3`, `@tailwindcss/forms`, `@fontsource-variable/inter`, `material-symbols`, `recharts`, `uuid`, `@date-fns/tz`, `decimal.js`
- [X] T009 [P] Crear `infra/docker-compose.yml` de desarrollo según plan.md (servicios `postgres:16` con volumen, `minio` con *bucket* privado `malibu-archivos` (reemplazado por `seaweedfs` el 7-dic-2026: la imagen de MinIO dejó de publicarse), `dbmate` para migraciones, y los servicios `api` y `caddy` como perfil opcional `completo` para probar con proxy; en el día a día `pnpm dev` corre la API y la web fuera de Docker) e `infra/.env.ejemplo` con todas las variables: `DATABASE_URL` (rol `app_runtime`), `DATABASE_URL_MIGRACIONES` (propietario), `DATABASE_URL_REPORTES` (`app_reportes`), `JWT_CLAVE`, `JWT_KID`, `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESO`, `S3_SECRETO`, `ORIGEN_APP`, `TZ_NEGOCIO=America/Bogota`
- [X] T010 [P] Crear `db/` como `@malibu/db` (`package.json` con scripts `migrar` y `semillas` que ejecutan `dbmate` con `--migrations-dir db/migraciones`, `vitest.config.ts` para pruebas con Testcontainers en `db/test/`, ayudante `db/test/contenedor.ts` que levanta PostgreSQL 16 y aplica todas las migraciones)
- [X] T011 [P] Crear `e2e/` con Playwright (`playwright.config.ts` con proyectos Chromium escritorio, Firefox escritorio, Chromium «Pixel 7» y WebKit «iPhone 13» (RNF-11), `baseURL` desde variable, arranque de `pnpm dev`) y `carga/` con un escenario k6 vacío `carga/escenarios.js`
- [X] T012 [P] Ampliar `.gitignore` de la raíz (ya ignora `node_modules/`, `dist/`, `.env` y `.env.*`) con `coverage/`, `playwright-report/`, `test-results/` y `db/semillas/dev/credenciales.local.txt`; agregar la excepción `!.env.ejemplo` después de `.env.*`, para que `infra/.env.ejemplo` (T009) sí se versione, y comprobarlo con `git check-ignore infra/.env.ejemplo`, que no debe devolver nada y sale con código 1 (con `-v` sí imprime la regla de negación); no ignorar `apps/api/src/bd/tipos.ts` (los tipos generados por `kysely-codegen` se versionan)
- [X] T013 Crear la compuerta de cambio local (constitución, «Compuerta de cambio»): `.githooks/pre-commit` que ejecuta `pnpm verificar` y aborta el commit si falla, y el script `prepare` en el `package.json` de la raíz que ejecuta `git config core.hooksPath .githooks`; documentar en `README.md` de la raíz que cada commit tarda lo que tardan las pruebas de base de datos

---

## Fase 2: Base (prerrequisitos que bloquean todas las historias)

**Propósito**: base de datos completa, motor decimal, núcleo de la API (unidad de trabajo, errores, permisos, autenticación, archivos, tiempo real, trabajos) y núcleo de la PWA (sistema de diseño, sesión, *layouts*).

**⚠️ CRÍTICO**: ninguna historia empieza antes de terminar esta fase.

### Base de datos (SRS 6.3 a 6.5 con los ajustes D-1, D-3 y D-9)

- [X] T014 Crear `db/migraciones/20261207000100_esquema_base.sql`: extensiones `citext` y `btree_gist`; esquemas `alquiler` y `auditoria`; dominios `monto AS NUMERIC(14,2) CHECK (VALUE >= 0)`, `monto_signo AS NUMERIC(14,2)`, `porcentaje AS NUMERIC(5,2) CHECK (VALUE >= 0 AND VALUE <= 100)`, `telefono AS VARCHAR(10) CHECK (VALUE ~ '^[0-9]{7,10}$')`; los doce tipos enumerados de SRS 6.3 tal cual y el nuevo `origen_hora AS ENUM ('servidor','dispositivo','revision')` (D-9)
- [X] T015 Crear `db/migraciones/20261207000200_personas_catalogos.sql` con `usuario`, `dueno`, `empleado`, `moto`, `medio_pago`, `tipo_gasto`, `tipo_novedad`, `parametro`, `plan_tarifa` y `tramo_pago_planillera` copiados de SRS 6.3, conservando literalmente: `usuario ~ '^[A-Za-z0-9._]{3,40}$'`; `tipo_documento IN ('CC','CE','NIT','PP')` en dueño y `('CC','CE','PP','PPT')` en empleado; `UNIQUE (tipo_documento, numero_documento)`; `CHECK (banco IS NULL OR numero_cuenta IS NOT NULL)`; `ck_moto_nombre_canonico CHECK (nombre::text = upper(regexp_replace(btrim(nombre::text), '\s+', ' ', 'g')))`; `codigo ~ '^[A-Z0-9]{2,10}$'`; `capacidad_tanque_gal > 0`; `anio BETWEEN 1990 AND 2100`; `clave ~ '^[a-z_]+\.[a-z_]+$'`; las exclusiones `ex_parametro_solape`, `ex_plan_solape ... WHERE (activo)` y `ex_tramo_solape`; `minutos BETWEEN 1 AND 480` (hecho: la clave de parámetro admite dígitos después del punto (D-12))
- [X] T016 Crear `db/migraciones/20261207000300_jornada_operacion.sql` con `dispositivo`, `archivo`, `jornada`, `jornada_moto`, `servicio`, `registro_dron`, `pago`, `tanqueo`, `compra_gasolina`, `gasto`, `novedad` y `novedad_archivo` de SRS 6.3, más: `jornada.version INTEGER NOT NULL DEFAULT 1` (D-1); `servicio.salida_origen origen_hora` y `servicio.llegada_origen origen_hora`, nulos (D-9). Conservar literalmente, entre otros: `archivo.tamano_bytes > 0 AND tamano_bytes <= 10485760`, `mime IN ('image/jpeg','image/png','image/webp','application/pdf')`; `jornada.fecha UNIQUE`, `ck_jornada_cierre CHECK ((estado = 'cerrada') = (cerrada_en IS NOT NULL))`; `gasolina_inicial_pct BETWEEN 0 AND 100`; `ck_jornada_moto_obs`; en servicio `minutos_adicionales BETWEEN 0 AND 480`, `personas BETWEEN 1 AND 3`, `valor_total GENERATED ALWAYS AS (valor_plan + valor_adicional + valor_exceso + valor_ajuste) STORED`, `ck_servicio_total_no_negativo`, `ck_servicio_adicional`, `ck_servicio_exceso CHECK (valor_exceso = minutos_exceso * valor_minuto)`, `ck_servicio_llegada`, `ck_servicio_salida_estado`, `ck_servicio_llegada_estado`, `ck_servicio_anulado` con `length(coalesce(anulado_motivo,'')) >= 15`; en pago `ck_pago_origen CHECK (num_nonnulls(servicio_id, registro_dron_id) = 1)`, `ck_pago_concepto`, `valor > 0`, `length(referencia) >= 4`; columnas generadas de `registro_dron` y `tanqueo.valor GENERATED ALWAYS AS (round(galones * precio_galon, 0)) STORED`; `novedad.descripcion` `length(descripcion) BETWEEN 10 AND 1000` (hecho: `archivo.confirmado_en` se agregó en la migración 0800 (D-14))
- [X] T017 Crear `db/migraciones/20261207000400_caja_liquidacion_soporte.sql` con `cierre_caja`, `cierre_caja_medio`, `firma_jornada`, `liquidacion_moto`, `liquidacion_beneficiario`, `jornada_motorista`, `jornada_reapertura`, `operacion_sync`, `sesion`, `notificacion`, `auditoria.registro` y `auditoria.evento_seguridad` de SRS 6.3, conservando literalmente las restricciones `ck_liq_neto`, `ck_liq_base`, `ck_liq_dueno`, `ck_liq_motorista`, `ck_liq_identidad CHECK (valor_venta = ingreso_empresa + gasolina + otros_playa + planillera + almuerzo + motorista + ingreso_dueno)`, `uq_liq_moto_version`, `ck_benef_dueno`, `ck_benef_empleado`, `ck_benef_fondo`, `ck_benef_dron`, `ck_benef_transfer`, `ck_benef_retenido`, `ck_jm_firma`, `ahorro_voluntario = round(ahorro_voluntario, 0)`, `jornada_reapertura.motivo length(motivo) >= 30`, `hash ~ '^[0-9a-f]{64}$'` y `ck_firma_invalidada CHECK (vigente = (invalidada_en IS NULL))`
- [X] T018 Crear `db/migraciones/20261207000500_triggers.sql` con las funciones de SRS 6.4 (`auditoria.fn_auditar`, `fn_bloquear_jornada_cerrada`, `fn_liquidacion_inmutable`, `fn_validar_gasto`, `fn_validar_tanqueo`, `fn_tocar_actualizado`) y su asignación; agregar `firma_jornada` a la lista del bloqueo y un trigger nuevo `trg_novedad_archivo_bloqueo` que lea `jornada_id` desde `novedad` y aplique la misma regla (D-3); agregar `jornada` a la lista de auditoría (ya está) y verificar que `tanqueo` lanza P0005 y `gasto` P0004
- [X] T019 Crear `db/migraciones/20261207000600_indices_vistas_roles.sql` con los índices de SRS 6.5 (incluidos `ux_servicio_moto_en_agua ... WHERE estado = 'en_agua'` y `ux_pago_referencia ... WHERE referencia IS NOT NULL AND NOT anulado`), las vistas `v_ventas_moto_jornada`, `v_esperado_caja`, `v_fondo_mantenimiento`, `v_diferencia_gasolina`, y los roles `app_runtime` y `app_reportes` con sus `GRANT` y el `REVOKE UPDATE, DELETE, TRUNCATE` sobre `auditoria` (las contraseñas de los roles se fijan fuera del archivo, desde variables)
- [X] T020 Crear `db/semillas/01_catalogos.sql` con los datos iniciales de SRS 6.5: 6 medios de pago, 4 tipos de gasto, 6 tipos de novedad, planes `15 minutos` ($120.000) y `60 minutos` ($400.000), tramos `1–180 → 35000` y `181–240 → 50000`, y los 18 parámetros con `vigente_desde` 2026-12-07 (hoy 19: P-L agregó `motorista.retiene_ahorro` y P-I dejó `tarifa.repite_bloque_60` en `true`, SRS v1.4)
- [X] T021 Crear `db/semillas/dev/sembrar-dev.ts` (genera hashes Argon2id) y `db/semillas/dev/LEEME.md` con: las cinco motos ESCORPION II, MELISSA I, MISS NATALY II, DEREK y CELI (tanque 18,5 galones en DEREK, códigos `ESC2`, `MEL1`, `MNA2`, `DER`, `CEL`) con dueños ficticios, dos motoristas, una planillera, un jefe de playa, un vendedor y un usuario por rol; `sembrar-dev.ts` genera al azar la contraseña de cada usuario de prueba y la escribe en `db/semillas/dev/credenciales.local.txt` (ignorado por git, T012); `LEEME.md` solo explica dónde encontrarlas; ninguna contraseña queda en el repositorio (principio VI; solo desarrollo, nunca en producción)
- [X] T022 [P] Escribir `db/test/restricciones.test.ts`: nombre de moto no canónico rechazado; documento de dueño duplicado; vigencias de parámetro solapadas rechazadas; dos servicios `en_agua` en la misma moto rechazados (CP-10); `valor_exceso` incoherente rechazado; `liquidacion_moto` que no cumple la identidad rechazada
- [X] T023 [P] Escribir `db/test/triggers.test.ts`: con jornada `cerrada`, `UPDATE` de un pago con el rol `app_runtime` lanza P0001 (CP-11); `DELETE` de un servicio lanza P0002; una firma nueva en jornada cerrada lanza P0001 (D-3); `liquidacion_moto` no se modifica (P0003) pero sí su `vigente`; en `liquidacion_beneficiario` solo cambian los datos de transferencia; toda escritura deja una fila en `auditoria.registro` con `usuario_id` tomado de `app.usuario_id`; `app_runtime` no puede `UPDATE` ni `DELETE` en `auditoria.registro` (CP-15)

### Motor y contratos comunes

- [X] T024 [P] Crear `packages/dominio/src/decimal.ts`: instancia de `Decimal` con `rounding: Decimal.ROUND_HALF_UP` y precisión suficiente, funciones `R(x)` (redondeo a peso entero con mitades alejándose de cero), `porcentaje(base, pct)`, `aMonto(texto)` y `aTexto(decimal)` con dos decimales; prueba en `packages/dominio/test/decimal.test.ts` con `R(0.5) = 1`, `R(-0.5) = -1`, `R(1234.49) = 1234`
- [X] T025 [P] Crear `packages/dominio/src/hash.ts`: serialización JSON canónica RFC 8785 (claves ordenadas, montos como texto) y SHA-256 en hexadecimal con `@noble/hashes` (D-5); prueba de determinismo en `packages/dominio/test/hash.test.ts`
- [X] T026 [P] Crear `packages/contratos/src/comunes.ts`: esquemas Zod `Monto` (texto `^-?\d+(\.\d{1,2})?$`), `Galones`, `Pct`, `Uuid`, `FechaLocal` (`aaaa-mm-dd`), `Instante` (ISO 8601 con zona), `ErrorApi`, `Paginado<T>` y los enumerados del SRS (roles, estados de jornada, servicio, moto en jornada, novedad, firma, transferencia, beneficiario, sync, origen de hora)
- [X] T027 [P] Crear `packages/contratos/src/snapshot.ts` con el esquema del snapshot de parámetros de [data-model.md](data-model.md) §6 (las 18 claves, hoy 19 con `motorista.retiene_ahorro` de P-L, planes, tramos y porcentaje propio por moto)

### Motor de cálculo completo (`packages/dominio`)

Todo el motor de tarifas y liquidación (RN-01 a RN-24) se construye y se prueba aquí, en la semana 1 (plan.md, «Secuencia de entrega»), porque la liquidación de la jornada necesita la diferencia de gasolina y el dron. No tiene E/S y no depende de la API ni de la base (principio IV). Pruebas primero: deben fallar antes de implementar.

- [X] T028 [P] Escribir `packages/dominio/test/tarifas.test.ts` con los vectores de [contracts/motor-liquidacion.md](contracts/motor-liquidacion.md) §4: CP-23 completo (incluido $800.000 con `repiteBloque60 = true` y `sugerirBloque60` en 55 min), CP-04 (llegada a 15:00, 15:01, 19:10 y 14:59) y RF-011 (90 min que regresan a los 92 min 30 s → exceso 3, total $664.000)
- [X] T029 [P] Escribir `packages/dominio/test/gasolina-dron.test.ts`: `diferenciaGasolina` con 28 galones ($490.000 a precio fijo) y PR $16.500 → costo real $462.000 y diferencia $28.000; con PR $18.000 y 10 galones → −$5.000 (RN-12); `liquidarDron` con $300.000 al 20 % → $60.000 y $240.000 (CP-20)
- [X] T030 [P] Escribir `packages/dominio/test/planillera.test.ts`: CP-03 (0, 1, 180, 181, 240, 241, 300, 301 → $0, $35.000, $35.000, $50.000, $50.000, $65.000, $65.000, $80.000) y CP-03b con `redondeoHora = 'abajo'` (241, 300, 301 → $50.000, $65.000, $65.000)
- [X] T031 [P] Escribir `packages/dominio/test/liquidacion-moto.test.ts`: CP-01, CP-02 (por moto) y CP-05 (base −$46.500, motorista $0, dueño retenido) con la identidad RN-09 verdadera en todos; porcentaje propio de 25 % en una moto (RF-002); reparto entre dos motoristas con residuo de $1 asignado al de mayor venta y suma igual al motorista de la moto (RN-11)
- [X] T032 [P] Escribir `packages/dominio/test/liquidacion-jornada.test.ts`: ejemplo 3 (ejemplo 2 más dron de $300.000) con las ocho líneas de beneficiario y suma $972.000, y las comprobaciones de RN-23; CP-25 (ahorro de $10.000 en «Ahorro empleados» sin línea propia y motorista en $60.768); resumen final RN-15 y su control de caja; mismo `hashCalculo` para la misma entrada
- [X] T033 [P] Escribir `packages/dominio/test/delta.test.ts`: CP-18 (tanqueo de 6 a 5 galones con PR $16.500 → motorista neto +$3.150, fondo +$350, dueño +$14.000, costos de operación −$16.500, diferencia de gasolina −$1.000; suma $0)
- [X] T034 Implementar `packages/dominio/src/tarifas.ts`: `valorContratado` (RN-01, con `repiteBloque60` y `sugerirBloque60` cuando el bloque de 15 deja entre 51 y 59 min), `calcularExceso` (RN-02: `minutos_reales = ⌈segundos / 60⌉`, `minutos_exceso = max(0, reales − contratados − tolerancia)`, valor = minutos × VM), `valorTotal` (nunca < 0) y `saldo` (RN-03, RN-04)
- [X] T035 Implementar `packages/dominio/src/gasolina.ts` (`diferenciaGasolina` con `COSTO_REAL_GAS = R(GAL × PR)` y `DIF = Σ G(m) − COSTO_REAL_GAS`; `precioRealSugerido` = Σ valor ÷ Σ galones de las compras o la última compra, S-11) y `packages/dominio/src/dron.ts` (`liquidarDron`, RN-10)
- [X] T036 Implementar `packages/dominio/src/planillera.ts`: `pagoPlanillera` por tramos y hora adicional con `planillera.redondeo_hora`, aplicado a los minutos de cada moto en el día (RF-034, RN-07, P-J)
- [X] T037 Implementar `packages/dominio/src/liquidacion-moto.ts`: RN-05 a RN-09 y RN-22 en el orden de las fórmulas (`EMPRESA = R(V × pE / 100)`, `NETO = V − EMPRESA`, `G = R(GALONES × PF)`, `BASE = NETO − G − O − PL − A`, `MOTORISTA = R(max(BASE, 0) × pM / 100)`, `MANTENIM. = R(MOTORISTA × pK / 100)`, `DUENO = BASE − MOTORISTA`), `verificarIdentidad` y `dueno_retenido` cuando `BASE < 0`
- [X] T038 Implementar `packages/dominio/src/reparto-motoristas.ts`: `MOTORISTA_k = R(MOTORISTA × V_k / V)`, residuo al de mayor `V_k`, `MANTENIM._k` y `MOTOR_NETO_k` por motorista (RN-11)
- [X] T039 Implementar `packages/dominio/src/liquidacion-jornada.ts`: `liquidarJornada` (por moto, tabla de motoristas con comisión, mantenimiento, neto y ahorro, líneas de beneficiario de RN-23 con el ahorro sin línea, resumen final RN-15 y `hashCalculo` con T025) y exportar todo desde `packages/dominio/src/index.ts`
- [X] T040 Implementar `packages/dominio/src/delta.ts`: `deltaBeneficiarios(anterior, nueva)` por tipo y beneficiario (RN-19)

### Núcleo de la API

- [X] T041 Crear `apps/api/src/bd/conexion.ts` (Kysely con `pg`, `NUMERIC` devuelto como texto, *pool* con `DATABASE_URL`) y el script `bd:tipos` que genera `apps/api/src/bd/tipos.ts` con `kysely-codegen` desde la base migrada
- [X] T042 Crear `apps/api/src/bd/unidad-trabajo.ts`: interceptor que abre una transacción por petición de escritura, ejecuta primero `set_config('app.usuario_id'|'app.dispositivo_id'|'app.ip'|'app.motivo', ..., true)`, expone la transacción a los servicios y guarda una lista de eventos de tiempo real a emitir solo después del `COMMIT` (R-10, R-12); ayudante `conReintentoSerializable(fn, 3)` para `40001`
- [X] T043 [P] Crear `apps/api/src/comun/errores.ts`: filtro global que produce `{codigo, mensaje, detalles}` y traduce P0001 → 409 `JORNADA_CERRADA`, P0002 → 409 `BORRADO_NO_PERMITIDO`, P0003 → 409 `LIQUIDACION_INMUTABLE`, P0004 → 422 `GASTO_REQUIERE_MOTO`, P0005 → 422 `CAPACIDAD_TANQUE`, `23505` → 409 según la restricción (por ejemplo `ux_pago_referencia` → `REFERENCIA_DUPLICADA`), `23P01` → 422 `VIGENCIA_SOLAPADA`; nunca devuelve trazas
- [X] T044 [P] Crear `apps/api/src/comun/validacion.pipe.ts` (Zod de `@malibu/contratos`), `apps/api/src/comun/hora-servidor.interceptor.ts` que agrega `X-Servidor-En` a toda respuesta (R-15) y el decorador `apps/api/src/comun/respuesta.decorator.ts` `@Respuesta(Esquema)` con el que cada endpoint declara el esquema Zod de `@malibu/contratos` de su respuesta
- [X] T045 Crear `apps/api/src/comun/permisos.ts` con la matriz 3.3 del **SRS v1.3** como datos (módulos M01 a M19 × 7 roles × letras C, L, A, N, P, E y alcance «(p)»; SEC sin N en M08 por D-10), el decorador `@Permiso(modulo, accion)`, el *guard* `apps/api/src/comun/permisos.guard.ts` (403 `SIN_PERMISO` y registro en `auditoria.evento_seguridad` tipo `acceso_denegado`), `apps/api/src/comun/alcance.ts` con filtros obligatorios por `usuario_id`, `empleado_id` o `dueno_id` (R-09) y `apps/api/src/comun/enmascarar.ts` con `enmascararCuenta(numero, rol)`, que devuelve `••••` y los últimos 4 dígitos salvo a ADM y SEC (principio VI)
- [X] T046 Crear `apps/api/src/modulos/auth/`: `contrasenas.service.ts` (Argon2id m = 19 MiB, t = 2, p = 1; rechazo de contraseñas de menos de 10 caracteres o presentes en `contrasenas-comunes.txt` con las 10.000 más comunes), `tokens.service.ts` (JWT de 15 min con `jose` y `kid`; token de renovación opaco de 32 bytes guardado como SHA-256 en `sesion`, rotativo, con familia que se revoca entera si se reutiliza uno rotado; vida de 12 h playa, 8 h oficina, 30 días dueños), `auth.controller.ts` con `POST /auth/ingresar`, `/renovar`, `/salir`, `/cambiar-clave` y `GET /auth/yo`; bloqueo de 15 min tras 5 fallos en 15 min con mensaje genérico «Usuario o contraseña incorrectos» y «Cuenta bloqueada temporalmente»; *cookie* `HttpOnly; Secure; SameSite=Strict`; eventos `login_ok`, `login_fallido` y `bloqueo` en `auditoria.evento_seguridad` (RF-058) (hecho: familias de sesión en la migración 0700 (D-13); `contrasenas-comunes.txt` trae las 10.000 de SecLists (`10k-most-common.txt`, descargada el 7-dic-2026, con su SHA-256 en la cabecera) más un bloque local con patrones en español, el negocio, los roles y la flota)
- [X] T047 Configurar `apps/api/src/main.ts` y `apps/api/src/app.module.ts`: prefijo `/api/v1`, `helmet`, `cookie-parser`, CORS limitado a `ORIGEN_APP`, `@nestjs/throttler` (10/min por IP en `/auth/ingresar`, 300/min por usuario en el resto), `nestjs-pino` con identificador de petición y sin contraseñas ni tokens, y `apps/api/src/modulos/salud/salud.controller.ts` con `GET /salud` → `{"estado":"ok"}` y verificación de la base (hecho: los límites son configurables con `LIMITE_INGRESO_MIN` y `LIMITE_API_MIN`)
- [X] T048 [P] Crear `apps/api/src/modulos/archivos/`: `POST /archivos/solicitud` (`{tipo, mime, tamano_bytes, sha256}` → URL `PUT` firmada de 10 min a `{anio}/{mes}/{jornada}/{tipo}/{uuid}.{ext}`), `POST /archivos/{id}/confirmar` (verifica existencia, tamaño, hash y *magic bytes* con `file-type`; si no coincide borra el objeto y rechaza) y `GET /archivos/{id}/url` (URL `GET` de 10 min solo si el usuario tiene acceso al registro dueño), según SRS 9.1 (hecho: la solicitud acepta además `jornada_id` y `nombre_original`, la respuesta trae las `cabeceras` firmadas y solo quien subió el archivo lo confirma; prueba contra SeaweedFS real en `apps/api/test/integracion/almacen-s3.test.ts`)
- [X] T049 [P] Crear `apps/api/src/tiempo-real/tiempo-real.gateway.ts`: Socket.IO con autenticación por token en el *handshake*, desconexión con `motivo: "token_vencido"`, salas `jornada:{id}`, `usuario:{id}`, `rol:{rol}` y `dueno:{id}` asignadas por el servidor, y `emitir(evento, carga)` que agrega `evento_id`, `emitido_en` y `jornada_id` ([contracts/eventos-tiempo-real.md](contracts/eventos-tiempo-real.md)) (hecho: el evento es `desconexion` con `motivo` `token_vencido` o `no_autenticado`)
- [X] T050 [P] Crear `apps/api/src/trabajos/trabajos.module.ts` con `pg-boss` sobre la misma base (esquema `pgboss`) y un registro de manejadores (hecho: la migración 0900 crea el esquema `pgboss`; con `TRABAJOS_DESACTIVADOS=true` los trabajos corren en línea)
- [X] T051 Crear `apps/api/src/modulos/configuracion/snapshot.service.ts`: arma el snapshot vigente para una fecha local (parámetros, planes activos, tramos y porcentaje propio de cada moto activa) validado con el esquema de T027 (RN-21)
- [X] T052 [P] Crear `apps/api/src/modulos/notificaciones/notificaciones.service.ts` con `crear({usuario_id | rol_destino, tipo, titulo, cuerpo, enlace, datos})` que inserta en `notificacion` y emite `notificacion.nueva` después del `COMMIT`
- [X] T053 [P] Crear `apps/api/test/contrato/endpoints.test.ts`: recorre los endpoints registrados (igual que la prueba de permisos de la historia 1), llama a cada uno con un rol permitido y valida la respuesta contra el esquema declarado con `@Respuesta` (T044); falla si un endpoint no declara esquema; se vuelve a ejecutar al cerrar cada historia (plan.md, `apps/api/test/contrato/`)

### Núcleo de la PWA

- [X] T054 [P] Configurar el sistema de diseño en `apps/web/tailwind.config.ts` y `apps/web/src/comun/estilos.css`: tokens de SRS 7.1 (`fondo #F8FAFC`, `primario #0071BB` con *hover* `#005B96`, `cian #00B7D9`, `cielo #9FD7E5`, `exito #69B75E` con texto `emerald-700`, `alerta #FEC800`/`#A28034` con texto `amber-700`, `peligro #F7003C` con texto `rose-600`/`rose-700`), Inter variable y Material Symbols autoalojadas, clase `.alto-contraste` en `<html>` con contraste ≥ 7:1 y bordes de 2 px (hecho: Material Symbols pesa unos 4 MB, así que el límite de precarga del *service worker* subió a 5 MiB; falta generar el subconjunto de iconos)
- [X] T055 [P] Crear los componentes base en `apps/web/src/comun/componentes/` según SRS 7.1: `Boton` (primario, secundario, peligro), `Insignia` de estado con punto e icono (nunca solo color), `TarjetaKpi`, `ModalConfirmacion` con campo de motivo, `Toast`, `Tabla` con paginación completa y tamaños 10/25/50, `BarraFiltros` con *chips*, `EstadoVacio`, `Esqueleto`, `IndicadorConexion`, `HojaInferior` con botones de 48 px
- [X] T056 [P] Crear `apps/web/src/comun/formato.ts`: `formatearMonto` → `$1.250.000` (sin decimales, punto de miles, sin espacio), `formatearFecha` → `dd/mm/aaaa`, `formatearHora` → `HH:mm` en `America/Bogota`, `formatearCronometro` → `mm:ss` hasta 59:59 y `h:mm:ss` desde una hora; pruebas en `apps/web/test/formato.test.ts`
- [X] T057 Crear `apps/web/src/comun/api/cliente.ts` (envoltura de `fetch` con token, renovación automática ante 401, errores tipados, lectura de `X-Servidor-En`) y `apps/web/src/offline/reloj.ts` (desfase = `servidor_en − (enviado + recibido) / 2`, guardado en `localStorage`, `ahoraCorregido()`) según R-15
- [X] T058 Crear la sesión y el enrutamiento: `apps/web/src/comun/sesion/ContextoSesion.tsx`, `apps/web/src/comun/sesion/PantallaIngreso.tsx` (O-01 / M-01: usuario, contraseña, «Mostrar contraseña», mensajes genéricos), `apps/web/src/rutas.tsx` con división de código por `/playa/*`, `/admin/*` y `/dueno/*` y redirección según el rol (hecho: el jefe de playa entra a playa y a oficina (solo navegación; los permisos los da la matriz))
- [X] T059 [P] Crear `apps/web/src/oficina/LayoutOficina.tsx`: *sidebar* fijo de 260 px con marca «Malibú Sky / Gestión de alquileres», grupos PRINCIPAL, OPERACIÓN, CAJA Y CIERRE, CATÁLOGOS, REPORTES y ADMINISTRACIÓN filtrados por la matriz de permisos, encabezado de `h-14` con *breadcrumb*, *pill* de jornada, campana y perfil (SRS 7.2); entre 640 y 1023 px, *sidebar* colapsable y tarjetas en 2 columnas, sin desplazamiento horizontal salvo tablas anchas en contenedor desplazable (RNF-12)
- [X] T060 [P] Crear `apps/web/src/playa/LayoutPlaya.tsx`: barra inferior de 4 pestañas (Playa, Servicios, Registrar, Mi día) y «Más», encabezado compacto con indicador de conexión, pendientes y campana (SRS 7.3), pensado para < 640 px y con tarjetas en 2 columnas entre 640 y 1023 px (RNF-12); y `apps/web/src/dueno/LayoutDueno.tsx`
- [X] T061 [P] Crear `apps/web/src/comun/tiempo-real.ts`: cliente Socket.IO con token, reconexión con renovación de token y, al conectar, invalidación de las consultas de TanStack Query de la jornada (pide `GET /jornadas/actual/estado`); descarta eventos con `version` menor o igual a la conocida

**Punto de control**: base lista; las historias pueden empezar.

---

## Fase 3: Historia 1 · Catálogos, configuración y acceso (P1) 🎯 Primera entrega (S1)

**Objetivo**: cargar flota, dueños, personal, usuarios, tarifas, parámetros y tramos; cada rol entra y ve solo lo que le corresponde; todo cambio queda auditado.

**Prueba independiente**: con las semillas cargadas, crear un usuario por rol desde O-17 y verificar CP-16, CP-21 y los criterios de RF-001, RF-002, RF-004, RF-053 a RF-055 y RF-057.

### Pruebas de la historia 1 (escribir primero; deben fallar)

- [X] T062 [P] [US1] Escribir `apps/api/test/integracion/permisos.test.ts`: prueba generada recorriendo `apps/api/src/comun/permisos.ts` que, para cada endpoint registrado y cada rol, verifica permitido o 403 y la fila en eventos de seguridad, incluidos accesos «(p)» a recursos ajenos (CP-16); se vuelve a ejecutar al cerrar cada historia
- [X] T063 [P] [US1] Escribir `apps/api/test/integracion/auth.test.ts`: 6 intentos fallidos → «Cuenta bloqueada temporalmente» sin revelar si el usuario existe; reutilizar un token de renovación rotado revoca la familia y obliga a ingresar (CP-21); restablecer la contraseña revoca los tokens anteriores (RF-061, 401)
- [X] T064 [P] [US1] Escribir `apps/api/test/integracion/catalogos.test.ts` con los criterios de aceptación de RF-001 («Ya existe un dueño con ese documento»; no se inactiva un dueño con dos motos activas y se listan), RF-002 («Miss  Nataly II» rechazada por duplicada), RF-003 (no fuera de servicio con la moto en el agua), RF-004 (cargo «motorista» con usuario «vendedor» rechazado) y RF-005 (dueño ve solo su moto; otra por API → 403)
- [X] T065 [P] [US1] Escribir `apps/api/test/integracion/configuracion.test.ts`: plan de 60 min cambiado a $420.000 desde el 1 de enero conserva $400.000 en diciembre (RF-053); vigencia de 25 % que empieza hoy con jornada abierta rechazada (RF-054); tramos 1–180 y 200–240 rechazados por el hueco (RF-055); medio «Davivienda» inactivado sigue en reportes históricos (RF-056); el único administrador no se inactiva a sí mismo (RF-057)

### Implementación de la historia 1

- [X] T066 [P] [US1] Crear `packages/contratos/src/catalogos.ts` con los esquemas de dueño (nombre 3 a 120 caracteres; `tipo_documento` en {CC, CE, NIT, PP}; teléfono de 10 dígitos que empieza por 3 o fijo de 7 a 10; correo opcional; `tipo_cuenta` en {ahorros, corriente, billetera}; si hay banco, número de cuenta obligatorio), moto (código de 2 a 10 alfanuméricos; capacidad > 0; horómetro ≥ 0; año entre 1990 y el año actual + 1; porcentaje propio 0 a 100 o vacío), empleado (cargo en {jefe_playa, planillero, motorista, vendedor}) y catálogos de medios, tipos de gasto y tipos de novedad
- [X] T067 [P] [US1] Crear `packages/contratos/src/configuracion.ts` (plan: minutos 1 a 480, valor > 0; parámetro: clave, valor, `vigente_desde`; juego de tramos) y `packages/contratos/src/usuarios.ts` (usuario 3 a 40 caracteres `[A-Za-z0-9._]`, rol, vínculo con empleado o dueño; PIN de 6 dígitos)
- [X] T068 [US1] Implementar `apps/api/src/modulos/catalogos/duenos.controller.ts` y `duenos.service.ts`: `GET/POST /duenos`, `PATCH /duenos/{id}`, `POST /duenos/{id}/inactivar` (bloqueado con motos activas, devolviendo la lista), el número de cuenta sale de la API con `enmascararCuenta` (T045) (RF-001)
- [X] T069 [US1] Implementar `apps/api/src/modulos/catalogos/motos.controller.ts` y `motos.service.ts`: normalización del nombre a mayúsculas y espacios simples antes de guardar, `GET/POST /motos`, `PATCH /motos/{id}`, `POST /motos/{id}/inactivar`, alcance (p) para DUE (RF-002, RF-003, RF-005)
- [X] T070 [US1] Implementar `apps/api/src/modulos/catalogos/empleados.controller.ts` y `empleados.service.ts`: documento único, vínculo con usuario cuyo rol coincide con el cargo, no se inactiva si está asignado a una jornada abierta; el número de cuenta sale de la API con `enmascararCuenta` (T045) (RF-004)
- [X] T071 [P] [US1] Implementar `apps/api/src/modulos/catalogos/catalogos-simples.controller.ts` para `/medios-pago`, `/tipos-gasto` y `/tipos-novedad` (solo inactivación si hay movimientos) (RF-056)
- [X] T072 [P] [US1] Implementar `apps/api/src/modulos/reportes/exportar-listado.ts` con ExcelJS (cabecera congelada, montos `"$"#,##0`, celdas numéricas) y el soporte de `?formato=xlsx` que respeta los filtros, más el evento de seguridad `exportacion` (RF-005)
- [X] T073 [US1] Implementar `apps/api/src/modulos/configuracion/planes.controller.ts`, `parametros.controller.ts` y `tramos.controller.ts` con sus servicios: un cambio de valor crea una vigencia nueva y cierra la anterior; ninguna vigencia empieza en una fecha con jornada abierta; tramos contiguos desde 1 sin huecos ni solapes; historial de parámetros (RF-053 a RF-055, RN-21)
- [X] T074 [US1] Implementar `apps/api/src/modulos/usuarios/usuarios.controller.ts` y `usuarios.service.ts`: alta con contraseña temporal de un solo uso y `debe_cambiar_clave`, edición, inactivación (al menos un ADM activo), `POST /usuarios/{id}/restablecer-clave` (revoca todas sus sesiones), `/cerrar-sesiones`, `/desbloquear`; rol DUE exige vínculo con dueño; evento `cambio_rol` (RF-057, RF-061)
- [X] T075 [US1] Implementar el PIN de playa en `apps/api/src/modulos/auth/pin.controller.ts`: `PUT /auth/pin` (6 dígitos, rechaza secuencias triviales como 123456 y 000000, guardado con Argon2id) y `POST /auth/pin/desbloquear` (token de acceso del usuario del PIN en el mismo dispositivo, auditado; tras 5 errores exige contraseña) (RF-059)
- [X] T076 [US1] Implementar `apps/api/src/modulos/auditoria/auditoria.controller.ts`: `GET /auditoria` y `GET /auditoria/eventos-seguridad` con filtros por rango, usuario, tabla, acción e identificador, paginación y `?formato=xlsx` (RF-060)
- [X] T077 [P] [US1] Crear la pantalla O-12 Flota en `apps/web/src/oficina/catalogos/Flota.tsx` (KPIs motos activas, en el agua, en mantenimiento; tabla Código, Nombre, Dueño, Matrícula, Tanque, Horómetro, % empresa propio, Estado, Acciones; formulario en panel lateral)
- [X] T078 [P] [US1] Crear la pantalla O-13 Dueños en `apps/web/src/oficina/catalogos/Duenos.tsx` (Nombre, Documento, Teléfono, Motos, Banco/cuenta tal como la entrega la API, enmascarada salvo a ADM y SEC, Usuario de consulta, Estado, Acciones)
- [X] T079 [P] [US1] Crear la pantalla O-14 Personal en `apps/web/src/oficina/catalogos/Personal.tsx` (Nombre, Documento, Cargo, Teléfono, Cuenta tal como la entrega la API, enmascarada salvo a ADM y SEC, Usuario, Estado, Acciones)
- [X] T080 [P] [US1] Crear la pantalla O-16 Tarifas y parámetros en `apps/web/src/oficina/configuracion/TarifasParametros.tsx` con pestañas Planes, Porcentajes y reglas (con historial), Pago de planillera y Catálogos; todo cambio pide fecha de vigencia y confirmación
- [X] T081 [P] [US1] Crear la pantalla O-17 Usuarios en `apps/web/src/oficina/administracion/Usuarios.tsx` (Usuario, Nombre, Rol, Vínculo, Último acceso, Estado; acciones editar, restablecer, cerrar sesiones, inactivar o desbloquear; muestra la contraseña temporal una sola vez)
- [X] T082 [P] [US1] Crear la pantalla O-18 Auditoría en `apps/web/src/oficina/administracion/Auditoria.tsx` (filtros, columnas de SRS 7.4, modal con la diferencia antes y después resaltada, pestaña de eventos de seguridad, exportar)
- [X] T083 [US1] Crear en la playa el bloqueo por inactividad de 5 min y el desbloqueo con PIN y «Cambiar de usuario» en `apps/web/src/playa/sesion/BloqueoPin.tsx` (teclado numérico grande), y la pantalla M-12 Más en `apps/web/src/playa/Mas.tsx` (alto contraste recordado por dispositivo, silenciar sonido en este dispositivo, cambiar PIN, versión, cerrar sesión)

**Punto de control**: la historia 1 funciona y se prueba sola (T062 a T065 en verde).

---

## Fase 4: Historia 2 · Operación de playa: abrir, vender, cobrar y controlar el tiempo (P1) (S2)

**Objetivo**: abrir la jornada, vender servicios por bloque más minutos adicionales, cobrar en uno o varios medios, marcar salida con cronómetro y alertas, y llegada con cálculo y cobro del exceso.

**Prueba independiente**: flujo A en un celular (V-4 de [quickstart.md](quickstart.md)) y CP-04, CP-08, CP-09, CP-10 y CP-23.

### Pruebas de la historia 2 (escribir primero; deben fallar)

- [X] T084 [P] [US2] Escribir `apps/api/test/integracion/jornadas.test.ts`: apertura completa deja motos «disponible»; segundo intento lleva a la existente; apertura con la anterior sin cerrar solo con motivo de ADM; el snapshot conserva el porcentaje anterior si el cambio rige desde mañana (RF-006); reasignación de motorista conserva el motorista de los servicios ya creados (RF-007)
- [X] T085 [P] [US2] Escribir `apps/api/test/integracion/servicios.test.ts` con los criterios de RF-010 (venta de 60 min y de 90 min = $640.000; moto en mantenimiento no seleccionable), RF-012 y CP-08 (pago mixto $250.000 + $150.000 «M123456»; referencia repetida → `REFERENCIA_DUPLICADA`; cambio de $100.000 en efectivo), RF-014 (anulación con motivo y cascada; planillero sin autorización → `AUTORIZACION_REQUERIDA`), RF-016 (cambio a plan mayor vuelve a «vendido» con saldo $280.000), RF-017 (saldo pendiente → `SALDO_PENDIENTE` «Saldo pendiente: $80.000»), RF-020 (llegada a 10:58:40 → 59 min y exceso 0; a 11:02:05 → 63 min, exceso 3, saldo $24.000) y RF-022 (corrección con motivo recalcula y queda en auditoría)
- [X] T086 [P] [US2] Escribir `apps/api/test/integracion/concurrencia.test.ts`: dos salidas simultáneas de la misma moto → una aplicada y otra 409 (CP-10); actualización con `version` vieja → 409 `VERSION_DESACTUALIZADA` (RNF-06)
- [X] T087 [P] [US2] Escribir `e2e/flujo-a.spec.ts` (V-4) con dos contextos de navegador: venta de 60 min, cobro mixto, salida, alerta ámbar a los 57 min con reloj simulado, llegada con 3 min de exceso, cobro del saldo; la tarjeta cambia en el segundo navegador en ≤ 2 s; cuenta los toques desde M-02 hasta «Confirmar cobro» en efectivo, que deben ser ≤ 6, y marcar salida o llegada debe tomar 1 toque más la confirmación (RNF-08, SC-006); y `e2e/alertas.spec.ts` (CP-09: 11:59 normal, 12:00 ámbar con vibración, 15:00 carmesí y notificación al JP, 16:00 segundo sonido)

### Implementación de la historia 2

- [X] T088 [P] [US2] Crear `packages/contratos/src/jornadas.ts` (apertura con motos, gasolina inicial entera 0 a 100, motorista por moto y planillera; estado completo de la jornada) y `packages/contratos/src/servicios.ts` (crear con `minutos_adicionales` 0 a 480, `personas` 1 a 3, teléfono de 10 dígitos opcional; salida, llegada con `hora_origen`, corrección con motivo ≥ 15, anulación con motivo de 15 a 500 y `autorizacion` opcional)
- [X] T089 [P] [US2] Crear `packages/contratos/src/pagos.ts`: pago con `concepto` en {plan, exceso, ajuste, dron}, valor > 0, referencia de 4 a 60 caracteres obligatoria si el medio la exige, `recibido` opcional para efectivo
- [X] T090 [US2] Implementar `apps/api/src/modulos/jornadas/jornadas.controller.ts` y `jornadas.service.ts`: `POST /jornadas` (una por fecha local; anterior cerrada o apertura forzada de ADM con motivo y alerta; al menos una moto; cada moto con motorista; congela el snapshot de T051), `GET /jornadas/actual`, `GET /jornadas/actual/estado`, `GET /jornadas`, `PATCH /jornadas/{id}/motos/{moto_id}` (no desde `en_agua`; observación obligatoria en mantenimiento o fuera de servicio) y `PATCH /jornadas/{id}/planillera`; eventos `jornada.estado` y `moto.estado` (RF-006, RF-007, RF-003)
- [X] T091 [US2] Implementar en `apps/api/src/modulos/servicios/servicios.service.ts` y `servicios.controller.ts` la venta y las consultas: `POST /servicios` (moto disponible, plan vigente del snapshot, copia `valor_plan` y `valor_minuto`, calcula con T034; vendedor = el usuario si su rol es VEN), `GET /servicios` con filtros y rangos (≤ 31 días en pantalla, ≤ 366 al exportar) y alcance (p), `GET /servicios/{id}` con línea de tiempo, pagos, novedades y auditoría, y `PATCH /servicios/{id}` antes de la salida (RF-010, RF-011, RF-015, RF-016)
- [X] T092 [US2] Implementar salida, llegada y correcciones en `apps/api/src/modulos/servicios/tiempo.service.ts`: `POST /servicios/{id}/salida` (saldo 0 o excepción de JP/ADM con motivo si `salida.permite_sin_pago`; hora del servidor o la corregida del dispositivo con `salida_origen`; moto a `en_agua`), `POST /servicios/{id}/llegada` (exceso con T034, confirmación si dura más de 4 h, moto a `disponible`, `llegada_origen`) y `PATCH /servicios/{id}/horas` (JP y ADM, motivo ≥ 15 en `app.motivo`, dentro de la fecha de la jornada y no futura) (RF-017, RF-020, RF-022, D-7, D-9)
- [X] T093 [US2] Implementar `POST /servicios/{id}/anular` en `apps/api/src/modulos/servicios/anulacion.service.ts`: ADM o `autorizacion` de un ADM activo verificada con su contraseña en la misma transacción (guarda `autorizado_por`); no `en_agua`; anula los pagos en cascada; moto a `disponible`; si hubo dinero recibido crea la novedad de devolución (RF-014, RN-18, D-4)
- [X] T094 [US2] Implementar `apps/api/src/modulos/pagos/pagos.controller.ts` y `pagos.service.ts`: `POST /pagos` (suma ≤ saldo; no en servicios anulados ni jornadas cerradas; `vendido → pagado` con saldo 0; cambio para efectivo; comprobante opcional de T048) y `POST /pagos/{id}/anular` (ADM o autorización de ADM; vuelve a «vendido» si queda saldo y no ha salido); eventos `servicio.actualizado` y `caja.actualizada` (RF-012, RF-013, RF-014, RF-021, RN-18)
- [X] T095 [US2] Implementar `apps/api/src/planificador/alertas.planificador.ts`: cada 15 s revisa los servicios `en_agua` de la jornada abierta, emite `cronometro.alerta` `por_vencer` cuando faltan `alerta.minutos_previos` y `vencido` al cumplirse y luego máximo una vez por minuto, crea la notificación al JP al vencer con T052 y reconstruye su memoria desde `notificacion` al arrancar (RF-019, R-13, D-8)
- [X] T096 [P] [US2] Crear `apps/web/src/playa/hooks/useCronometro.ts` (transcurrido, restante y progreso calculados con `ahoraCorregido()` y la salida del servidor; sigue sin conexión) y `apps/web/src/playa/hooks/useAlertas.ts` (ámbar con vibración y sonido corto; carmesí con contador de exceso y sonido cada 60 s; silenciable por dispositivo; Wake Lock mientras haya cronómetros visibles) (RF-018, RF-019, RNF-09)
- [X] T097 [US2] Crear la pantalla M-02 Playa hoy en `apps/web/src/playa/PlayaHoy.tsx` y `apps/web/src/playa/componentes/TarjetaMoto.tsx` (nombre, insignia, cronómetro ≥ 28 px, barra de 6 px azul/ámbar/carmesí, gasolina, motorista, acción contextual «Marcar salida», «Marcar llegada» o «Cobrar saldo»; filtros por estado; botón flotante «+ Nuevo alquiler» de 56 px; estado vacío con «Abrir jornada» para JP)
- [X] T098 [P] [US2] Crear la pantalla M-03 Abrir jornada en `apps/web/src/playa/AbrirJornada.tsx` (asistente de 3 pasos con barra de progreso: motos con interruptores, gasolina inicial con deslizador 0–100 %, motorista por moto y planillera; resumen)
- [X] T099 [US2] Crear la pantalla M-04 Nuevo alquiler en `apps/web/src/playa/NuevoAlquiler.tsx` (solo motos disponibles con su gasolina; bloques con nombre, minutos y valor leídos de `planes` en el snapshot de la jornada (hoy «15 min · $120.000» y «60 min · $400.000»), nada escrito en el código (principio II); minutos adicionales con «+5», «+15» y campo numérico; total en vivo con `valorContratado` de `@malibu/dominio`; sugerencia del bloque de 60; motorista precargado; cliente, teléfono y personas opcionales; «Continuar al cobro»)
- [X] T100 [US2] Crear la pantalla M-05 Cobro en `apps/web/src/playa/Cobro.tsx` (total y saldo grandes; botones por medio; «Recibido» y «Cambio» en efectivo; referencia obligatoria y foto del comprobante en otros medios; «Agregar otro medio»; «Confirmar cobro»)
- [X] T101 [US2] Crear la pantalla M-06 Moto en el agua en `apps/web/src/playa/DetalleServicio.tsx` (cronómetro grande transcurrido/contratado/restante; «Marcar llegada» de un toque con confirmación; resumen de minutos, exceso y valor con acceso a M-05 y a «Reportar novedad»; corrección de horas para JP)
- [X] T102 [P] [US2] Crear las pantallas O-04 Servicios y O-05 Detalle en `apps/web/src/oficina/servicios/Servicios.tsx` y `apps/web/src/oficina/servicios/PanelServicio.tsx` (filtros, columnas y KPIs de SRS 7.4; panel lateral con línea de tiempo, pagos, novedades, auditoría y acciones cobrar, corregir hora, cambiar plan o moto, anular con modal de motivo y autorización)

**Punto de control**: historias 1 y 2 funcionan por separado.

---

## Fase 5: Historia 3 · Gasolina, gastos, novedades y dron (P1) (S2)

**Objetivo**: registrar en playa tanqueos a precio fijo, gastos y novedades con fotos; en oficina, compras, precio real del día y producción del dron.

**Prueba independiente**: con una jornada abierta, registrar tanqueos, una compra y gastos, confirmar el precio sugerido y verificar CP-20 y CP-24.

### Pruebas de la historia 3 (escribir primero; deben fallar)

- [X] T103 [P] [US3] Escribir `apps/api/test/integracion/gasolina.test.ts`: 20 galones en DEREK (tanque 18,5) → `CAPACIDAD_TANQUE`; 6 galones → valor $105.000 sin opción de cambiar el precio; no se tanquea una moto en el agua; aprobación solo por otro usuario; precio sugerido $16.500 desde una compra de 30 galones por $495.000; corrección a $18.000 exige motivo ≥ 15; compra en efectivo baja el esperado $495.000 (RF-023 a RF-025, CP-24)
- [X] T104 [P] [US3] Escribir `apps/api/test/integracion/gastos-novedades.test.ts`: almuerzo de $15.000 de ESCORPION II en efectivo baja el esperado y aparece en la liquidación (RF-026); daño sin foto → `FOTO_REQUERIDA`; quien reportó no resuelve; JP no aprueba ajustes; ajuste de −$16.000 aprobado por ADM baja el valor del servicio (RF-028, RF-029, RN-04)
- [X] T105 [P] [US3] Escribir `apps/api/test/integracion/dron.test.ts`: registro de $300.000 en efectivo → empresa $60.000, operador $240.000 y esperado de efectivo +$300.000; con recaudo en caja, la suma de pagos debe igualar lo producido (RF-030, CP-20)

### Implementación de la historia 3

- [X] T106 [P] [US3] Crear `packages/contratos/src/gasolina.ts` (tanqueo: galones > 0 con 2 decimales; compra: galones > 0, valor > 0; precio real > 0 con motivo opcional), `packages/contratos/src/gastos.ts` (valor > 0; descripción 3 a 200), `packages/contratos/src/novedades.ts` (descripción 10 a 1.000; hasta 5 archivos; ajuste con signo) y `packages/contratos/src/dron.ts`
- [X] T107 [US3] Implementar `apps/api/src/modulos/gasolina/`: `POST /tanqueos` (precio fijo del snapshot; moto a `tanqueando` mientras el formulario está abierto mediante `PATCH` de estado), `GET /tanqueos`, `POST /tanqueos/{id}/aprobar` (JP o ADM distinto de quien registró), `POST /tanqueos/{id}/anular` (RN-18), `POST/GET /compras-gasolina` con anulación, `GET /jornadas/{id}/gasolina` (galones y valor por moto, sugerido, costo real, diferencia del día y del mes) y `PUT /jornadas/{id}/precio-real-galon` (SEC y ADM; motivo si difiere del sugerido) (RF-023 a RF-025)
- [X] T108 [US3] Implementar `apps/api/src/modulos/gastos/`: `POST /gastos` (moto obligatoria si el tipo tiene `columna_liquidacion`; egreso de caja si tiene medio de pago; jornada abierta), `GET /gastos`, `POST /gastos/{id}/anular` (RF-026)
- [X] T109 [US3] Implementar `apps/api/src/modulos/novedades/`: `POST /novedades` (foto obligatoria si el tipo lo exige; ajuste solo en tipos que lo admiten y sin dejar el servicio por debajo de $0; notifica al JP), `GET /novedades` con filtro por estado (por defecto «reportada»), `POST /novedades/{id}/resolver` (no quien reportó; ajuste solo ADM; al aprobar suma `valor_ajuste` al servicio y recalcula el saldo); eventos `novedad.creada` y `novedad.resuelta` (RF-028, RF-029, RN-04)
- [X] T110 [US3] Implementar `apps/api/src/modulos/dron/`: `POST /registros-dron` con sus pagos en la misma transacción (porcentaje del snapshot; `recaudo_en_caja` del snapshot), `GET /registros-dron`, `POST /registros-dron/{id}/anular` (RF-030, RN-10)
- [X] T111 [P] [US3] Crear `apps/web/src/comun/imagenes/comprimir.ts` (lado mayor 1600 px, JPEG 0,8, objetivo ≤ 1 MB, re-codificación en `canvas` que elimina EXIF y ubicación, SHA-256 con WebCrypto) y `apps/web/src/comun/imagenes/subirArchivo.ts` (solicitud, `PUT` firmado y confirmación de T048) (RNF-22)
- [X] T112 [P] [US3] Crear la pantalla M-07 Tanqueo en `apps/web/src/playa/Tanqueo.tsx` (moto, galones con teclado decimal, precio fijo leído de `gasolina.precio_fijo_galon` en el snapshot (hoy $17.500) y de solo lectura (principio II), valor calculado, foto del recibo)
- [X] T113 [P] [US3] Crear la pantalla M-08 Gasto en `apps/web/src/playa/Gasto.tsx` (tipo con botones, moto si aplica, valor, descripción, medio si sale de la caja, foto del soporte)
- [X] T114 [P] [US3] Crear la pantalla M-09 Novedad en `apps/web/src/playa/Novedad.tsx` (tipo, moto o servicio, descripción, ajuste propuesto si aplica, cámara para hasta 5 fotos con vista previa y eliminación)
- [X] T115 [P] [US3] Crear la pantalla O-06 Gasolina en `apps/web/src/oficina/gasolina/Gasolina.tsx` (pestañas Tanqueos, Compras y Consumo por moto; campo «Precio real del galón hoy» con el sugerido, editable por SEC y ADM con motivo; KPIs Galones, Valor a precio fijo, Precio real, Diferencia)
- [X] T116 [P] [US3] Crear la pantalla O-07 Gastos y novedades en `apps/web/src/oficina/gastos/GastosNovedades.tsx` (pestañas con las columnas de SRS 7.4; miniaturas con visor; aprobar o rechazar con comentario)
- [X] T117 [P] [US3] Crear la pantalla O-08 Dron en `apps/web/src/oficina/dron/Dron.tsx` (registros del día, KPIs Producido y Empresa, formulario en modal con pagos por medio)

**Punto de control**: historias 1 a 3 funcionan por separado.

---

## Fase 6: Historia 4 · Liquidación automática por moto y por beneficiario (P1) (S3)

**Objetivo**: liquidación preliminar en vivo, tabla de motoristas con ahorro y firma, líneas por beneficiario y transferencias; versión definitiva e inmutable al aprobar el cierre (la aprobación misma está en la historia 5).

**Prueba independiente**: la liquidación preliminar de la jornada del ejemplo 2 en O-11 y M-11 (T118). El motor que la calcula ya está probado en la fase 2 (T028 a T040, con CP-01 a CP-05, CP-18, CP-25 y los ejemplos 1 a 3).

### Pruebas de la historia 4 (escribir primero; deben fallar)

- [X] T118 [P] [US4] Escribir `apps/api/test/integracion/liquidacion.test.ts`: la jornada del ejemplo 2 sembrada devuelve en `GET /jornadas/{id}/liquidacion` los valores de CP-02 marcados «preliminar»; un motorista solo ve sus datos en `GET /yo/mi-dia` (RF-036); el ahorro invalida la firma y la firma con PIN guarda la huella; corregir un tanqueo de su moto invalida la firma y lo notifica (RF-065); transferencia solo sobre definitivas, con referencia y valor > 0 (RF-037) (Con retención del ahorro (P-L, SRS v1.4): CP-25 da transferencia de $50.768 y línea `ahorro_motorista` de $10.000; un ahorro mayor que el pago neto responde 422.)
- [X] T119 [P] [US4] Escribir `apps/api/test/integracion/vigencias.test.ts`: `empresa.porcentaje` 25 % desde mañana; hoy se liquida al 20 % y mañana al 25 % (CP-19)

### Implementación de la historia 4

- [X] T120 [P] [US4] Crear `packages/contratos/src/liquidacion.ts`: respuesta de liquidación (`tipo` preliminar o definitiva, `version`, `por_moto`, `motoristas`, `fondos`, `beneficiarios`, `resumen_final`), «Mi día», ahorro en pesos enteros ≥ 0, firma `{pin, hash}`, transferencia `{referencia, transferido_en, comprobante_id?}` y retención `{motivo}`
- [X] T121 [US4] Implementar `apps/api/src/modulos/liquidacion/cargador.service.ts`: lee de una jornada los servicios no anulados, los galones de tanqueos aprobados y no anulados por moto, los gastos por `columna_liquidacion`, los registros del dron, los ahorros, el precio real y el snapshot, y arma la entrada de `liquidarJornada`
- [X] T122 [US4] Implementar `apps/api/src/modulos/liquidacion/liquidacion.controller.ts` y `liquidacion.service.ts`: `GET /jornadas/{id}/liquidacion?version=` (preliminar calculada a pedido o definitiva leída de `liquidacion_moto` y `liquidacion_beneficiario`), alcance (p) para MOT, PLA y DUE, cuentas de los beneficiarios con `enmascararCuenta` (T045), `GET /yo/mi-dia` y `GET /fondos-mantenimiento` (vista `v_fondo_mantenimiento` y total de la flota) (RF-032, RF-035, RF-036)
- [X] T123 [US4] Implementar `apps/api/src/modulos/liquidacion/preliminar.publicador.ts`: tras cada `COMMIT` que afecte servicios, pagos, tanqueos, gastos, dron o ahorros, recalcula con *debounce* de 2 s y emite `liquidacion.preliminar` (D-6)
- [X] T124 [US4] Implementar `apps/api/src/modulos/liquidacion/motoristas.service.ts`: `PUT /jornadas/{id}/motoristas/{empleado_id}/ahorro` (MOT el propio, JP, SEC, ADM; jornada no cerrada; motorista asignado o con servicios), `POST /jornadas/{id}/motoristas/{empleado_id}/firma` (solo el propio con su PIN; el servidor recalcula la huella de comisión y ahorro y debe coincidir) y la invalidación de la firma con notificación cuando cambian su comisión o su ahorro (RF-064, RF-065, RN-24) (Con retención (P-L): rechaza con 422 un ahorro mayor que el pago neto preliminar del motorista, y RF-042 lo señala como bloqueante si una corrección posterior lo deja por encima (P-N).)
- [X] T125 [US4] Implementar `apps/api/src/modulos/liquidacion/transferencias.controller.ts`: `POST /beneficiarios/{id}/transferencia` (solo definitivas vigentes; referencia obligatoria; valor > 0) y `POST /beneficiarios/{id}/retener` (motivo); toda respuesta con número de cuenta usa `enmascararCuenta` (T045) (RF-037, RN-22)
- [X] T126 [US4] Crear la pantalla O-11 Liquidaciones en `apps/web/src/oficina/liquidaciones/Liquidaciones.tsx` con selector de jornada y versión (marca «Preliminar» o «Definitiva vN») y las pestañas de SRS 7.4: Por moto (columnas de la planilla con totales), Motoristas (Funcionario, Motos, Comisión, Mantenimiento 10 %, Pago neto, Ahorro editable por JP, SEC y ADM, Firma), Fondos y Por beneficiario (cuenta tal como la entrega la API, enmascarada salvo a ADM y SEC, estado, referencia, registrar transferencia, retener) (SRS v1.4: la pestaña Motoristas agrega Transferencia (neto − ahorro) y Saldo de ahorro; la pestaña Fondos muestra el saldo de la bolsa común (P-K) con el aporte de cada moto como detalle.)
- [X] T127 [US4] Crear la pantalla M-11 Mi día en `apps/web/src/playa/MiDia.tsx`: para el motorista, servicios, minutos, comisión por moto y total, mantenimiento, pago neto, «Ahorro voluntario de hoy», «Firmar mi día» con PIN y estado de firma y transferencia; para la planillera, pago por moto y total (RF-034); para el vendedor, sus ventas (SRS v1.4: «Mi día» muestra también la transferencia (neto − ahorro retenido) y el saldo de ahorro del motorista (P-L).)

**Punto de control**: la liquidación preliminar es correcta y visible; la definitiva llega con la historia 5.

---

## Fase 7: Historia 5 · Cierre de caja con firmas y bloqueo (P1) (S3)

**Objetivo**: verificación previa, arqueo por medio, descuadres con novedad, firmas JP → SEC → ADM, liquidación definitiva, bloqueo, PDF del cierre y por dueño, y reapertura auditada.

**Prueba independiente**: flujos B y C (V-7 a V-9) sobre la jornada de los ejemplos 2 y 3; CP-06, CP-07, CP-11, CP-14, CP-17 y CP-18.

### Pruebas de la historia 5 (escribir primero; deben fallar)

- [X] T128 [P] [US5] Escribir `apps/api/test/integracion/caja.test.ts`: esperado por medio del ejemplo 3 (efectivo $677.000, Nequi $150.000, datáfono $120.000) y caja «cuadrada» (CP-06); efectivo $5.000 por debajo bloquea el envío a firma hasta crear la novedad de descuadre con responsable y, aprobada, «conciliada con novedades» (CP-07); datáfono con movimiento exige soporte (RF-040)
- [X] T129 [P] [US5] Escribir `apps/api/test/integracion/cierre.test.ts`: lista de verificación con «1 servicio en el agua: ESCORPION II» deshabilita el inicio (RF-042); motorista sin firmar y horas en `revision` son advertencias, no bloqueos; firmas fuera de orden y misma persona en dos etapas rechazadas; un gasto nuevo con la jornada «revisada» invalida la firma del JP y la devuelve a «en_cierre» (CP-17); la aprobación crea «Definitiva v1», pasa los servicios a «liquidado», cierra la jornada y luego `PATCH` de un pago responde 409 `JORNADA_CERRADA` (CP-11); la reapertura con motivo ≥ 30 y contraseña crea la v2 con los deltas de CP-18, conserva la v1 y devuelve los servicios a «finalizado» (D-2, RN-16)
- [X] T130 [P] [US5] Escribir `e2e/flujo-b.spec.ts` (V-7), `e2e/descuadre.spec.ts` (V-8) y `e2e/flujo-c.spec.ts` (V-9) según [quickstart.md](quickstart.md)

### Implementación de la historia 5

- [X] T131 [US5] Crear `db/migraciones/20261207000700_invalidar_firmas.sql`: trigger `AFTER INSERT OR UPDATE` en las tablas transaccionales que, si la jornada está en `revisada` o `conciliada`, marca no vigentes las firmas de la versión en curso con `invalidada_motivo = 'Cambio de datos posterior a la firma'` y devuelve la jornada a `en_cierre` incrementando `jornada.version` en 1 (D-1), para que la oficina detecte el cambio (RF-043)
- [X] T132 [P] [US5] Crear `packages/contratos/src/caja.ts` y `packages/contratos/src/cierre.ts`: arqueo (valores contados ≥ 0, soporte opcional por medio), verificación (bloqueantes y advertencias con enlace), firma `{etapa, credencial: {contrasena} | {pin}, comentario?, hash_resumen}`, aprobación, devolución `{destino, motivo}`, reapertura `{motivo ≥ 30, contrasena}`
- [X] T133 [US5] Implementar `apps/api/src/modulos/caja/caja.controller.ts` y `caja.service.ts`: `GET /jornadas/{id}/caja` (ingresos, egresos y esperado por medio desde `v_esperado_caja`, contado, diferencia, soporte, novedad y control de RN-15) y `PUT /jornadas/{id}/caja/arqueo` (todo medio con movimiento tiene contado; soporte del datáfono; copia el esperado; exige novedad de descuadre si |diferencia| > `caja.tolerancia`) (RF-039 a RF-041, RN-13, RN-14)
- [X] T134 [US5] Implementar `apps/api/src/modulos/cierre/verificacion.service.ts` y `GET /jornadas/{id}/cierre/verificacion`: bloqueantes de RF-042 (servicios vendido, pagado o en el agua; finalizados con saldo; novedades reportadas; tanqueos sin aprobar; dispositivos con pendientes sin confirmación del JP; descuadres sin novedad; precio real faltante si hubo tanqueos) y advertencias (motoristas sin firmar, horas en `revision`), con enlaces
- [X] T135 [US5] Implementar `apps/api/src/modulos/cierre/cierre.controller.ts` y `firmas.service.ts`: `POST /jornadas/{id}/cierre/iniciar` (SEC y ADM; 422 `PRECONDICIONES_CIERRE`), `POST /jornadas/{id}/cierre/firmas` (orden obligatorio; contraseña o PIN; huella JCS del resumen recalculada por el servidor; una persona no firma dos etapas salvo el ADM único marcado) y `POST /jornadas/{id}/cierre/devolver` (a `en_cierre` con motivo; a `abierta` solo ADM) (RF-043, RN-17)
- [X] T136 [US5] Implementar `apps/api/src/modulos/cierre/aprobacion.service.ts` y `POST /jornadas/{id}/cierre/aprobar` con `conReintentoSerializable` y el orden de SRS 6.4: verificar RF-042; liquidar con el motor; insertar `liquidacion_moto` y `liquidacion_beneficiario` versión N (con `delta_version_anterior` si N > 1 usando T040; líneas de la empresa con `no_aplica`; dueño con base negativa `retenido`); servicios `finalizado → liquidado`; firma `aprobacion`; jornada `cerrada` con `cerrada_en` y `version_liquidacion = N`; encolar los PDF después del `COMMIT`; notificar «Jornada cerrada» (RF-033, RF-043, RF-044)
- [X] T137 [US5] Implementar `POST /jornadas/{id}/reabrir` en `apps/api/src/modulos/jornadas/reapertura.service.ts` con el orden de SRS 6.4 v1.3 en una transacción: insertar `jornada_reapertura`; jornada a `en_cierre` y `cerrada_en = NULL`; firmas y liquidaciones de la versión N con `vigente = false`; servicios `liquidado → finalizado`. Requiere contraseña del ADM, motivo ≥ 30 y antigüedad ≤ `reapertura.dias_maximos` (RF-038, RN-16, RN-19, D-2)
- [X] T138 [US5] Implementar `apps/api/src/modulos/reportes/pdf/generador-pdf.ts` (Playwright-Chromium sin cabeza, carta, márgenes de 15 mm, Inter embebida, encabezado con logo, «Malibú Sky», título, fecha y versión; pie con «Página X de Y», fecha y hora de generación, usuario y huella SHA-256) y el trabajo `apps/api/src/trabajos/pdf-cierre.trabajo.ts` que guarda en `archivo` el PDF del cierre (`pdf_cierre`) y uno por dueño (`pdf_dueno`) sin regenerarlos (SRS 9.2)
- [X] T139 [US5] Crear la plantilla `apps/api/src/modulos/reportes/plantillas/cierre.html` con las tres secciones de la planilla F-1 (liquidación por moto; control de tiempo con la tabla de motoristas Funcionario, Comisión, Ahorro y Firma, con «Pendiente» si falta; resumen de caja), novedades, dron, resumen final y firmas con nombre, fecha, hora y huella (RF-045)
- [X] T140 [P] [US5] Crear la plantilla `apps/api/src/modulos/reportes/plantillas/dueno.html` con sus motos y servicios, las columnas de la liquidación, el aporte del día y el saldo acumulado del fondo por moto, subtotales, total y estado de la transferencia, sin datos de otros dueños; y `GET /jornadas/{id}/reportes/cierre.pdf` y `GET /jornadas/{id}/reportes/duenos/{dueno_id}.pdf` en `apps/api/src/modulos/reportes/reportes.controller.ts` (RF-045, RF-048) (SRS v1.4: el fondo es una bolsa común (P-K): el PDF muestra el aporte del día de cada moto y el saldo de la bolsa.)
- [X] T141 [US5] Crear la pantalla O-09 Caja en `apps/web/src/oficina/caja/Caja.tsx` (tabla por medio con Contado editable, diferencia con color e icono, soporte y novedad; totales; panel de control RN-15; «Guardar arqueo» y «Registrar descuadre»; alerta de saldos pendientes)
- [X] T142 [US5] Crear la pantalla O-10 Cierre del día en `apps/web/src/oficina/cierre/CierreDia.tsx` (lista de verificación con enlaces y advertencias, sincronización por dispositivo, resumen final, cadena de tres firmas con firmante, fecha, hora y huella, botones «Iniciar cierre», «Firmar», «Devolver» y «Aprobar y cerrar», modal de firma con contraseña y comentario, descarga del PDF al cerrar)
- [X] T143 [P] [US5] Crear la pantalla O-19 Jornadas en `apps/web/src/oficina/jornadas/Jornadas.tsx` (Fecha, Estado, Servicios, Vendido, Caja, Versión, Cerrada por; ver, PDF y reabrir con modal de motivo ≥ 30 y contraseña)

> Hecho (10-dic-2026) con estas diferencias de ruta: la migración de T131 es `db/migraciones/20261207001200_invalidar_firmas.sql`; el generador de T138 está en `apps/api/src/infra/pdf.ts` y las plantillas de T139 y T140 son funciones TypeScript (`apps/api/src/modulos/reportes/plantillas/cierre.ts` y `dueno.ts`); las pantallas de T141 a T143 están en `apps/web/src/oficina/cierre/` (`Caja.tsx`, `CierreDia.tsx`, `Jornadas.tsx`), y O-19 enlaza al cierre de cada día, donde están el PDF y la reapertura. Los e2e de T130 se saltan sin `E2E_CIERRE=1` y aún no se han corrido.

**Punto de control**: el día completo se cierra y se corrige con reapertura; las historias 1 a 5 cubren la planilla de papel.

---

## Fase 8: Historia 6 · Operación sin conexión en playa (P1) (S2)

**Objetivo**: la playa sigue vendiendo, cobrando, marcando tiempos y registrando tanqueos, gastos y novedades sin señal, y sincroniza una sola vez al volver.

**Prueba independiente**: CP-12 y CP-13 (V-5 y V-6 de [quickstart.md](quickstart.md)). Depende de los endpoints de las historias 2 y 3, que reutiliza.

### Pruebas de la historia 6 (escribir primero; deben fallar)

- [X] T144 [P] [US6] Escribir `apps/api/test/integracion/sync.test.ts` según [contracts/sincronizacion.md](contracts/sincronizacion.md): lote reenviado → `duplicada` sin efectos; dos ventas de la misma moto desde dos dispositivos → la segunda `conflicto` `MOTO_NO_DISPONIBLE` con opciones; archivo sin confirmar → `rechazada` `ARCHIVO_PENDIENTE`; `desfase_ms` nulo o > 120.000 ms marca `salida_origen = 'revision'`; operaciones prohibidas sin conexión (anular, firmar) → `rechazada`; orden respetado dentro del lote
- [X] T145 [P] [US6] Escribir `apps/web/test/offline/cola.test.ts` (con `fake-indexeddb`): cifrado y descifrado AES-GCM; FIFO por entidad; las dependientes de una operación en conflicto quedan en espera; borrado tras `aplicada` o `duplicada`; reintentos 1, 2, 4… hasta 60 s
- [X] T146 [P] [US6] Escribir `e2e/sin-conexion.spec.ts` (V-5, CP-12: modo avión con 3 ventas con cobro, 2 salidas, 1 tanqueo y 1 novedad con 2 fotos; reconexión; reenvío forzado del lote sin duplicados), `e2e/reloj.spec.ts` (V-6, CP-13: reloj adelantado 5 min) y `e2e/sincronizacion-volumen.spec.ts` (100 operaciones encoladas se sincronizan en ≤ 60 s con red 4G simulada; una cola de 500 operaciones y 200 MB de fotos se guarda y se envía sin errores; RNF-21, SC-008)

### Implementación de la historia 6

- [X] T147 [P] [US6] Crear `packages/contratos/src/sync.ts`: operación (`id`, `tipo` en {servicio.crear, servicio.modificar, pago.crear, servicio.salida, servicio.llegada, tanqueo.crear, gasto.crear, novedad.crear, motorista.ahorro}, `entidad_id`, `carga`, `creada_en_disp`, `desfase_ms`, `hora_origen`, `usuario_id`, `archivos`), lote de hasta 50 y resultado por operación
- [X] T148 [US6] Implementar `apps/api/src/modulos/sync/sync.controller.ts` y `sync.service.ts`: `POST /sync` procesa en orden, cada operación en su propia transacción con el contexto de su `usuario_id` y `dispositivo_id` (verificando sesión válida en ese dispositivo), registra `operacion_sync`, delega en los servicios de las historias 2 y 3, traduce errores a `conflicto` o `rechazada`, marca `revision` por desfase y emite los mismos eventos que en línea (RF-062)
- [X] T149 [US6] Implementar `apps/api/src/modulos/sync/dispositivos.controller.ts`: `POST /dispositivos/latido` (pendientes y versión; evento `dispositivo.estado`) y `GET /dispositivos` para JP y ADM con último contacto (RF-063)
- [X] T150 [US6] Crear `apps/web/src/offline/bd.ts` (Dexie con almacenes `estado`, `cola` y `archivos`) y `apps/web/src/offline/cifrado.ts` (clave AES-GCM no exportable generada y guardada en IndexedDB; documentar que protege ante lectura casual, R-14)
- [X] T151 [US6] Crear `apps/web/src/offline/cola.ts` y `apps/web/src/offline/sincronizador.ts`: encolar con UUID v7 e `Idempotency-Key`, subir antes los archivos pendientes, enviar por lotes de 50 en FIFO por entidad, reintentos exponenciales hasta 60 s y al evento `online`, aviso al acercarse a 500 operaciones o 200 MB, latido cada 30 s con pendientes
- [X] T152 [US6] Crear `apps/web/src/offline/useOperacion.ts` y conectar M-02 a M-09 y M-11: cada acción se aplica de inmediato en el estado local con icono «pendiente» y se confirma o revierte según la respuesta; las acciones prohibidas sin conexión quedan deshabilitadas con explicación
- [X] T153 [US6] Completar `apps/web/src/sw.ts`: precarga del *shell*, fuentes e iconos con Workbox; *network-first* con respaldo en caché para la configuración de la jornada (motos, planes, personal, parámetros); actualización con aviso «Hay una versión nueva» (hecho así: la configuración de la jornada también va con la red primero, pero su copia queda cifrada en el almacén `estado` de IndexedDB y no en la caché del *service worker*, porque son datos del cliente)
- [X] T154 [US6] Crear la pantalla M-10 Sincronización en `apps/web/src/playa/Sincronizacion.tsx` (estado de conexión, pendientes con tipo, hora y tamaño de fotos, conflictos con acciones «cambiar moto» o «anular», rechazadas con su error, «Reintentar ahora») y el indicador permanente del encabezado (en línea, sin conexión, sincronizando n)

**Punto de control**: la playa funciona en modo avión y sincroniza sin duplicar.

---

## Fase 9: Historia 7 · Tablero en vivo, reportes y consulta del dueño (P2) (S3; lo de prioridad Media puede pasar a la garantía)

**Objetivo**: tablero y operación en vivo en oficina, resumen diario en PDF y Excel, reportes por rango, centro de notificaciones y consulta del dueño.

**Prueba independiente**: con el tablero abierto, un pago en playa cambia el KPI en ≤ 2 s (RF-046); CP-14 compara pantalla, PDF y Excel.

### Pruebas de la historia 7 (escribir primero; deben fallar)

- [ ] T155 [P] [US7] Escribir `apps/api/test/integracion/reportes.test.ts`: totales idénticos al peso entre `GET /jornadas/{id}/liquidacion`, el Excel del resumen y los PDF del cierre y del dueño (CP-14, leyendo los PDF como texto); un resumen preliminar lleva «PRELIMINAR» en el archivo y en cada hoja (RF-049); «Pagos por beneficiario» de un rango suma las definitivas vigentes (RF-050)
- [ ] T156 [P] [US7] Escribir `apps/api/test/integracion/dueno.test.ts`: un dueño que pide la liquidación de una moto ajena recibe 403 y queda en la auditoría; la preliminar solo con `dueno.ve_preliminar = true` (RF-051)
- [ ] T157 [P] [US7] Escribir `e2e/tablero.spec.ts`: pago registrado en playa cambia «Ventas del día» y la distribución por medio en el tablero en ≤ 2 s (RF-046); la llegada marcada en oficina cambia la tarjeta en playa (RF-047)

### Implementación de la historia 7

- [ ] T158 [US7] Implementar `apps/api/src/modulos/tablero/tablero.controller.ts`: `GET /tablero` con KPIs (ventas del día, servicios, horas en el agua, estado de caja: Cuadrada, Con diferencias o Sin arqueo), ventas por moto, medios de pago, motos en el agua, alertas abiertas y últimos 10 eventos (RF-046)
- [ ] T159 [US7] Implementar en `apps/api/src/modulos/reportes/resumen.service.ts` el resumen diario `GET /jornadas/{id}/reportes/resumen.{pdf|xlsx}` (hojas Liquidación por moto, Servicios, Pagos por medio, Gastos y tanqueos, Novedades, Dron y Beneficiarios; celdas numéricas con `"$"#,##0`; fila de control; nombre `malibu-sky_{reporte}_{aaaa-mm-dd}[_v{n}].xlsx`; marca «PRELIMINAR») leyendo la misma consulta de T122 (RF-049, R-17)
- [ ] T160 [US7] Implementar `POST /reportes/{tipo}` y `GET /reportes/trabajos/{id}` en `apps/api/src/modulos/reportes/rango.service.ts` y `apps/api/src/trabajos/reporte-rango.trabajo.ts`: ventas por moto y día, ventas por medio, pagos por beneficiario, fondo de mantenimiento, gasolina por moto, diferencia de gasolina acumulada, comisión y ahorro por motorista, novedades y descuadres; solo definitivas salvo «incluir preliminar»; en segundo plano si tarda más de 30 s (RF-050, RNF-04)
- [ ] T161 [US7] Implementar `POST /jornadas/{id}/reportes/duenos/{dueno_id}/enlace` (enlace firmado de 7 días) y el botón «Compartir» con `https://wa.me/57{telefono}?text=…` (RF-048, SRS 9.5)
- [ ] T162 [US7] Implementar en `apps/api/src/modulos/notificaciones/notificaciones.controller.ts` `GET /notificaciones` y `POST /notificaciones/{id}/leer`, y generar las notificaciones de SRS 7.7 que faltan: tanqueo por aprobar (JP), descuadre registrado (ADM), firma pendiente (firmante siguiente), jornada cerrada (ADM, SEC, JP y dueños), transferencia registrada, dispositivo sin sincronizar más de 15 min (RF-052)
- [ ] T163 [US7] Implementar `apps/api/src/modulos/dueno/dueno.controller.ts`: `GET /dueno/resumen?mes=&moto_id=` (KPIs del mes y lista por día) y `GET /dueno/liquidaciones/{jornada_id}` (solo sus motos; preliminar según `dueno.ve_preliminar`) (RF-051)
- [ ] T164 [P] [US7] Crear la pantalla O-02 Tablero en `apps/web/src/oficina/tablero/Tablero.tsx` (KPIs, barras horizontales de ventas por moto, distribución por medio, motos en el agua con cronómetro, alertas abiertas, actividad reciente; Recharts cargado solo aquí; actualización por eventos)
- [ ] T165 [P] [US7] Crear la pantalla O-03 Operación en vivo en `apps/web/src/oficina/operacion/OperacionVivo.tsx` reutilizando `TarjetaMoto` de T097 con las acciones del rol y el *banner* de dispositivos sin sincronizar (RF-047)
- [ ] T166 [P] [US7] Crear la pantalla O-15 Reportes en `apps/web/src/oficina/reportes/Reportes.tsx` (tarjetas por reporte con rango, filtros y botones PDF y Excel; historial de exportaciones; seguimiento de trabajos)
- [ ] T167 [P] [US7] Crear el centro de notificaciones en `apps/web/src/comun/componentes/Campana.tsx` (contador de no leídas en `#F7003C`, lista con enlaces, marcar leída) y los *toasts* de novedades para JP y ADM
- [ ] T168 [P] [US7] Crear las pantallas D-01 Mis motos y D-02 Liquidación del día en `apps/web/src/dueno/MisMotos.tsx` y `apps/web/src/dueno/LiquidacionDia.tsx` (KPIs del mes, lista por día, columnas de la planilla por moto con fondo de mantenimiento, transferencia y «Descargar PDF»)
- [ ] T169 [US7] Implementar las notificaciones *push* del navegador (SRS 9.5, prioridad Media, candidata a la garantía): migración `db/migraciones/20261207000800_suscripcion_push.sql` con la tabla de D-11 ([data-model.md](data-model.md) §2), `apps/api/src/modulos/notificaciones/push.service.ts` con `web-push` y claves VAPID tomadas de `VAPID_PUBLICA` y `VAPID_PRIVADA` (agregarlas a `infra/.env.ejemplo` sin valores), `POST/DELETE /notificaciones/suscripcion`, envío de vencimientos del cronómetro y novedades a JP y PLA desde T095 y T109, manejador `push` y `notificationclick` en `apps/web/src/sw.ts` y la opción «Recibir avisos aunque la app esté cerrada» en M-12 (T083), solo para JP y PLA y opcional por usuario

**Punto de control**: todas las historias funcionan por separado.

---

## Fase 10: Acabado y temas transversales

**Propósito**: compuertas de entrega semanal y de producción (constitución, «Flujo de trabajo y compuertas de calidad»), despliegue, copias de respaldo y capacitación.

- [ ] T170 Ejecutar `apps/api/test/integracion/permisos.test.ts` con todos los endpoints de las historias 1 a 7 y corregir hasta que la matriz 3.3 v1.3 se cumpla completa (CP-16)
- [ ] T171 [P] Escribir `e2e/accesibilidad.spec.ts` (V-13, CP-22): M-02, M-04, M-05 y M-06 en alto contraste con contraste ≥ 7:1 en cifras y estados, objetivos táctiles ≥ 48 px y axe-core sin violaciones AA en todas las pantallas
- [ ] T172 [P] Completar `carga/escenarios.js` con k6: 20 usuarios concurrentes con lecturas y escrituras típicas de una jornada (p95 ≤ 300 ms y ≤ 500 ms) y medición de propagación de eventos ≤ 2 s p95 (RNF-01, RNF-02); además `carga/semillas-volumen.ts`, que genera 30 motos, 60 usuarios y 5 años de historia a 400 servicios por día, y la repetición del escenario sobre esa base con las mismas metas de p95 (RNF-07)
- [ ] T173 [P] Configurar Lighthouse CI en `lighthouserc.json` para M-02 en móvil con 4G simulada (rendimiento ≥ 85, accesibilidad ≥ 95) y un control de tamaño del JavaScript inicial de `/playa` ≤ 250 KB comprimido en `apps/web/scripts/presupuesto.mjs` (RNF-03)
- [ ] T174 [P] Implementar métricas con `prom-client` en `apps/api/src/modulos/salud/metricas.controller.ts` (`/metricas` protegido, latencia y errores por ruta) y documentar las alertas de RNF-19 (errores > 2 % en 5 min, caída, copia fallida) en `docs/operacion/monitoreo.md`, junto con la configuración de un monitor externo de disponibilidad sobre `GET /salud` cada minuto entre las 06:00 y las 20:00 y el aviso de mantenimientos con 24 h (RNF-05)
- [ ] T175 [P] Implementar el trabajo `apps/api/src/trabajos/anonimizar-clientes.trabajo.ts` que anonimiza `cliente_nombre` y `cliente_telefono` de servicios con más de 24 meses (RNF-17) y el aviso de privacidad en M-04 cuando se piden datos del cliente
- [ ] T176 Crear el despliegue de producción: `apps/api/Dockerfile` (Node 22 con Chromium para PDF), `apps/web/Dockerfile` (compilación estática), `infra/docker-compose.prod.yml` y `infra/Caddyfile` (TLS automático, HSTS, CSP restrictiva, cabeceras de seguridad, PWA y `/api` y `/socket.io` en el mismo origen) y la sincronización de la hora del servidor por NTP (`chrony` o `systemd-timesyncd`) documentada en `docs/operacion/despliegue.md` (R-19, RNF-14, RNF-23, RNF-25)
- [ ] T177 Crear `infra/respaldo/`: `pg_dump -Fc` diario a las 23:30 hora de Colombia cifrado y enviado fuera del servidor, WAL-G con archivo continuo, retenciones de SRS 6.6 y alerta si no hay copia en 26 h; y la plantilla `docs/operacion/acta-restauracion.md` que verifica conteos y la identidad RN-09 de la última jornada (R-20, RNF-24)
- [ ] T178 [P] Crear `infra/seguridad/zap-baseline.ps1` para OWASP ZAP *baseline* contra el ambiente de pruebas y documentar el resultado esperado sin hallazgos altos (RNF-15)
- [ ] T179 [P] Escribir las guías rápidas de una página por rol en `docs/capacitacion/` (administrador, secretaria, jefe de playa, planillera, motorista, vendedor y dueño) (criterio de salida 9 del SRS 10.3)
- [ ] T180 Ejecutar la validación completa de [quickstart.md](quickstart.md) (V-1 a V-13 y las validaciones no funcionales) y registrar el resultado en `specs/001-gestion-alquiler-motos/validacion.md`
- [ ] T181 Preparar el guion de la jornada piloto en paralelo y de la UAT en `docs/operacion/piloto-uat.md` (CP-01 a CP-25 y flujos A, B y C; comparación con la planilla manual del mismo día), más la prueba de usabilidad con 3 usuarios reales: un alquiler de un plan con cobro en efectivo en ≤ 20 s y ≤ 6 toques (RNF-08, SC-006) (criterios de salida 8 y 11 del SRS 10.3)

> **Integración continua**: el repositorio no tiene remoto todavía (research R-22). Cuando exista, crear la CI con `pnpm verificar` en cada cambio y los extremo a extremo y Lighthouse en cada entrega semanal; mientras tanto, la compuerta de cambio es el *hook* de la fase 1.

---

## Dependencias y orden de ejecución

### Dependencias entre fases

- **Preparación (fase 1)**: sin dependencias.
- **Base (fase 2)**: depende de la fase 1 y **bloquea todas las historias**.
- **Historias (fases 3 a 9)**: dependen de la fase 2.
- **Acabado (fase 10)**: depende de las historias que se vayan a entregar.

### Dependencias entre historias

| Historia | Depende de | Nota |
|---|---|---|
| H1 Catálogos, configuración y acceso | Base | Independiente; las semillas (T020, T021) permiten probar las demás sin sus pantallas. |
| H2 Operación de playa | Base | Usa catálogos sembrados; no necesita las pantallas de H1. |
| H3 Gasolina, gastos, novedades, dron | Base y la apertura de jornada de H2 (T090) | Las pruebas pueden sembrar una jornada abierta directamente. |
| H4 Liquidación | Base (incluye el motor, T028 a T040); datos de H2 y H3 | El motor se hace en la semana 1, dentro de la fase 2. La definitiva y las transferencias se prueban de punta a punta con H5. |
| H5 Cierre | H2, H3 y H4 | La aprobación usa el motor (fase 2) y el cargador de H4 (T121). |
| H6 Sin conexión | H2 y H3 | Reutiliza sus servicios por `/sync`. |
| H7 Tablero, reportes, dueño | H4 (consulta de liquidación); los PDF del dueño, de H5 | El tablero (T158, T164, T165) solo necesita H2. |

### Dentro de cada historia

- Pruebas primero; deben fallar antes de implementar (principio IV).
- Contratos (`packages/contratos`) → motor (`packages/dominio`) → servicios y controladores de la API → pantallas.
- Cerrar la historia con su prueba independiente y volver a correr T062 (permisos) y T053 (contratos).

### Oportunidades de paralelismo

- Fase 1: T002, T003, T004, T006, T009, T010, T011 y T012 en paralelo tras T001.
- Fase 2: las pruebas de base de datos (T022, T023), el motor común (T024, T025), los contratos comunes (T026, T027), las pruebas del motor (T028 a T033), los módulos de API independientes (T043, T044, T048, T049, T050, T052, T053) y el núcleo web (T054, T055, T056, T059, T060, T061).
- La implementación del motor (T034 a T040) no toca la API ni la PWA: avanza en paralelo con su núcleo (T041 a T061).
- Dentro de cada historia, las pruebas [P] y las pantallas [P] se reparten entre personas o sesiones.

---

## Ejemplos de paralelismo

### Historia 1

```text
Tarea: "T062 Escribir apps/api/test/integracion/permisos.test.ts"
Tarea: "T063 Escribir apps/api/test/integracion/auth.test.ts"
Tarea: "T064 Escribir apps/api/test/integracion/catalogos.test.ts"
Tarea: "T065 Escribir apps/api/test/integracion/configuracion.test.ts"
Luego: T077 a T082 (pantallas O-12, O-13, O-14, O-16, O-17 y O-18) en paralelo.
```

### Historia 2

```text
Tarea: "T084 Escribir apps/api/test/integracion/jornadas.test.ts"
Tarea: "T085 Escribir apps/api/test/integracion/servicios.test.ts"
Tarea: "T086 Escribir apps/api/test/integracion/concurrencia.test.ts"
Tarea: "T087 Escribir e2e/flujo-a.spec.ts y e2e/alertas.spec.ts"
```

### Motor de cálculo (fase 2, semana 1)

```text
Tarea: "T028 Escribir packages/dominio/test/tarifas.test.ts"
Tarea: "T029 Escribir packages/dominio/test/gasolina-dron.test.ts"
Tarea: "T030 Escribir packages/dominio/test/planillera.test.ts"
Tarea: "T031 Escribir packages/dominio/test/liquidacion-moto.test.ts"
Tarea: "T032 Escribir packages/dominio/test/liquidacion-jornada.test.ts"
Tarea: "T033 Escribir packages/dominio/test/delta.test.ts"
Luego: T034 y T035 en paralelo; después, en orden, T036 → T037 → T038 → T039 → T040.
```

### Historia 4

```text
Tarea: "T118 Escribir apps/api/test/integracion/liquidacion.test.ts"
Tarea: "T119 Escribir apps/api/test/integracion/vigencias.test.ts"
Tarea: "T120 Crear packages/contratos/src/liquidacion.ts"
```

### Historia 3

```text
Tarea: "T112 Crear M-07 Tanqueo"   Tarea: "T113 Crear M-08 Gasto"   Tarea: "T114 Crear M-09 Novedad"
Tarea: "T115 Crear O-06 Gasolina"  Tarea: "T116 Crear O-07 Gastos y novedades"  Tarea: "T117 Crear O-08 Dron"
```

---

## Estrategia de implementación

### Primera entrega (MVP)

La propuesta comercial no tiene un MVP de una sola historia: el cliente recibe el sistema en 3 semanas. El incremento mínimo que ya reemplaza una parte de la planilla es **Base (con el motor completo) + H1 + H2**: catálogos cargados, liquidación probada con los ejemplos del cliente y la playa vendiendo, cobrando y controlando el tiempo.

1. Fases 1 y 2 (incluye el motor completo, T028 a T040).
2. H1.
3. H2.
4. **Detener y validar**: flujo A (V-4) y V-1.

### Entrega por semanas (plan.md, «Secuencia de entrega»)

| Semana | Tareas | Hito |
|---|---|---|
| S1 | T001 a T083 (fases 1 y 2, con el motor, y H1) | Motor en verde con los ejemplos del cliente; datos reales cargados; usuarios por rol. |
| S2 | T084 a T117 (H2 y H3) y T144 a T154 (H6) | Flujo A en un celular, también en modo avión (CP-12). |
| S3 | T118 a T143 (H4 y H5), T155 a T169 (H7) y T170 a T181 (acabado) | Flujo B completo, CP-14, despliegue, copias y jornada piloto. |

Cada semana termina con la compuerta de entrega semanal: flujos extremo a extremo de lo construido y T171 a T173 sobre la vista de playa.

### Candidatos a la garantía (prioridad Media; decisión del usuario con el cliente)

Es la misma lista de plan.md («Candidatos a la garantía»). Si el plazo no alcanza, estas tareas o partes de tareas pueden pasar a la garantía sin romper el resto:

- T160 y T166: reportes por rango (RF-050).
- T163 y T168: consulta del dueño en la aplicación (RF-051); el dueño igual recibe su PDF por enlace con T161.
- T162 y T167: centro de notificaciones completo (RF-052).
- T169: notificaciones *push* (SRS 9.5).
- La reasignación de motos y de planillera de T090 (`PATCH /jornadas/{id}/motos/{moto_id}` y `/planillera`) y de T084 (RF-007).
- El comprobante adjunto de T094 y de T100 (RF-013).
- El `PATCH /servicios/{id}` antes de la salida de T091 (RF-016).
- La corrección de horas de T092 y de T101 (RF-022).
- La parte de compras de T107 y de T115 (RF-024); el precio real se digita a mano.
- T110 y T117: dron (RF-030); el motor ya lo calcula (T035).
- T125 y su parte de T126: transferencias (RF-037).
- T124 y la parte de ahorro y firma de T127: ahorro y firma del motorista (RF-064, RF-065).
- T075 y la parte de PIN de T083: PIN de playa (RF-059).
- `POST /usuarios/{id}/restablecer-clave` de T074 (RF-061).
- T071: catálogos configurables de medios, tipos de gasto y tipos de novedad (RF-056); quedan los de las semillas.

El equipo no las mueve por su cuenta (principio VIII).

---

## Notas

- [P] = archivos distintos y sin dependencias pendientes.
- [USn] enlaza la tarea con su historia para trazabilidad.
- Ante cualquier duda de regla, validación o texto, se consulta el SRS v1.3 en la sección citada; si el SRS no lo resuelve, se marca pendiente y se pregunta (principio I), nunca se supone.
- Hacer commit al terminar cada tarea o grupo lógico; detenerse en cada punto de control para validar la historia.
- Evitar: tareas vagas, dos tareas sobre el mismo archivo en paralelo, dependencias entre historias que rompan su independencia.
