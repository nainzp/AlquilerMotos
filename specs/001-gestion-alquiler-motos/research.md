# Fase 0: Investigación y decisiones técnicas

**Funcionalidad**: `001-gestion-alquiler-motos` | **Fecha**: 2026-12-07 | **Plan**: [plan.md](plan.md)

El SRS (v1.2, actualizado a v1.3 con D-2 y D-10) ya fija el stack de referencia (sección 2.2), las restricciones de diseño (2.6), el modelo de datos (6) y los atributos de calidad (8). Esta investigación resuelve lo que el SRS deja abierto («ajustable sin afectar los requerimientos») y registra los vacíos de diseño encontrados al leer el DDL contra los requerimientos. Cada decisión sigue el formato **Decisión / Justificación / Alternativas consideradas**.

Las reglas de negocio no se deciden aquí: vienen del cliente (F-4, F-6) a través del SRS. Los puntos P-I a P-L los respondió el cliente el 7-dic-2026 (R-23).

---

## R-01 · Arquitectura: monolito modular

- **Decisión**: una sola API NestJS organizada en módulos por dominio (catálogos, jornadas, servicios, pagos, gasolina, gastos, novedades, dron, liquidación, caja, cierre, reportes, tablero, notificaciones, archivos, sync, auditoría), una PWA y una base PostgreSQL. Un solo proceso de API en producción.
- **Justificación**: el SRS pide una API única (2.1). La escala (5 a 30 motos, hasta 60 usuarios, 400 servicios al día, RNF-07) cabe con holgura en un proceso. La aprobación del cierre necesita una transacción `SERIALIZABLE` que abarque liquidación, servicios, firmas y jornada: es más simple y segura en un monolito.
- **Alternativas**: microservicios (operación y consistencia distribuidas sin necesidad); *backend as a service* tipo Supabase o Firebase (los triggers, la auditoría y la sincronización idempotente del SRS quedarían repartidos y amarrados a un proveedor, en contra de RNF-25).

## R-02 · Monorepo con `pnpm` *workspaces*

- **Decisión**: un repositorio con `apps/api`, `apps/web`, `packages/dominio`, `packages/contratos`, `db/`, `e2e/`, `carga/` e `infra/`. `pnpm` *workspaces* sin orquestador adicional; scripts raíz `pnpm verificar` (lint, tipos, pruebas) y `pnpm dev`.
- **Justificación**: el motor y los esquemas se comparten entre la PWA y la API (ver R-05 y R-07). Un solo repositorio mantiene una versión coherente de los tres.
- **Alternativas**: repositorios separados (versionar y publicar paquetes internos para 3 semanas de trabajo no se justifica); Turborepo o Nx (útiles con muchos paquetes; con cuatro, los scripts de `pnpm` bastan y se pueden agregar después).

## R-03 · Lenguaje y versiones

- **Decisión**: TypeScript 5.x con `strict: true` en todos los paquetes; Node.js 22 LTS; ES2022 como destino en el navegador; ESLint y Prettier obligatorios (RNF-18).
- **Justificación**: lo exige RNF-18 y lo fija el stack de referencia del SRS.
- **Alternativas**: JavaScript sin tipos (descartado por RNF-18).

## R-04 · Acceso a datos y migraciones: Kysely + SQL plano con `dbmate`

- **Decisión**: migraciones en archivos `.sql` planos aplicados con `dbmate`, que conservan el DDL del SRS (6.3 a 6.5) casi literal. Consultas con **Kysely** y tipos generados del esquema real con `kysely-codegen`. Los cálculos de liquidación no se hacen en SQL: la API lee los registros, llama a `packages/dominio` y guarda el resultado (los `CHECK` de la tabla verifican la identidad).
- **Justificación**: el DDL usa dominios (`monto`, `porcentaje`), enumeraciones, restricciones de exclusión con `btree_gist`, columnas generadas, índices únicos parciales, triggers y roles con permisos. Un ORM con migraciones por diferencias los reescribiría o los perdería. Kysely da consultas tipadas sin esconder el SQL, y sus transacciones permiten fijar el contexto de auditoría (R-10).
- **Alternativas**: Prisma (no modela restricciones de exclusión, dominios ni triggers; sus migraciones chocan con SQL manual), TypeORM (decoradores y sincronización de esquema propensos a desvíos), Drizzle (viable; se prefirió Kysely por su tipado del SQL escrito a mano y porque no impone su propio esquema), SQL sin capa de tipos (más errores en 3 semanas).

## R-05 · Aritmética decimal y transporte de montos

- **Decisión**:
  - `packages/dominio` usa `decimal.js` con `rounding = ROUND_HALF_UP`, que redondea las mitades alejándose de cero, igual que R(x) del SRS y que `round(numeric)` de PostgreSQL.
  - Cada resultado porcentual se redondea a peso entero en el orden de las fórmulas; el ingreso del dueño se obtiene por diferencia (RN-20).
  - `pg` devuelve `NUMERIC` como texto (comportamiento por defecto, que se conserva). En JSON, los montos, galones y precios viajan como **texto decimal** (`"400000.00"`), y los minutos como enteros.
  - La interfaz formatea los montos con una función propia que produce `$1.250.000` (sin decimales, punto de miles). `Intl.NumberFormat('es-CO', {style: 'currency'})` agrega un espacio y no sirve tal cual.
- **Justificación**: RN-20 prohíbe la coma flotante. Transportar texto evita que `JSON.parse` convierta a `number`. La misma regla de redondeo en el motor y en las columnas generadas de la base (`tanqueo.valor`, `registro_dron.valor_empresa`) evita diferencias de $1 entre pantalla y base.
- **Alternativas**: `big.js` (más pequeño, pero con menos control del redondeo por operación); montos en centavos como enteros (válido, pero se aparta del `NUMERIC(14,2)` del SRS y complica las columnas generadas).

## R-06 · Zona horaria y fechas

- **Decisión**: la base guarda `TIMESTAMPTZ` en UTC (RD-02). La fecha de la jornada se calcula en `America/Bogota` con `@date-fns/tz`. La interfaz muestra `dd/mm/aaaa` y `HH:mm` (RNF-20). Las vigencias de parámetros son fechas locales.
- **Justificación**: Colombia no tiene horario de verano, pero tratar la zona de forma explícita evita que el día cambie a las 19:00 (medianoche UTC).
- **Alternativas**: `Temporal` (todavía requiere *polyfill* en Safari iOS 16); `moment-timezone` (obsoleto y pesado para el presupuesto de 250 KB).

## R-07 · Validación y contratos compartidos

- **Decisión**: `packages/contratos` define con **Zod** los cuerpos y respuestas de la API, las operaciones de `/sync`, los eventos de tiempo real y el snapshot de parámetros. La API valida con un *pipe* de Zod; la PWA usa los mismos esquemas en formularios y en la cola sin conexión. Los errores siguen el formato del SRS 9.7.
- **Justificación**: una operación creada sin conexión se valida igual en el dispositivo y en el servidor, lo que reduce los rechazos al sincronizar. RNF-15 pide validación por esquemas.
- **Alternativas**: `class-validator` de NestJS (no se comparte con el cliente); OpenAPI generado (útil como documentación; se puede derivar de Zod más adelante).

## R-08 · Autenticación y sesiones

- **Decisión**:
  - Contraseñas y PIN con Argon2id (`argon2`, m = 19 MiB, t = 2, p = 1; RNF-13). Lista de las 10.000 contraseñas más comunes incluida en la API.
  - Token de acceso JWT de 15 minutos firmado con `jose` (EdDSA o HS256 con clave rotable, identificada por `kid`).
  - Token de renovación opaco de 32 bytes en *cookie* `HttpOnly; Secure; SameSite=Strict`, guardado como hash SHA-256 en `sesion`, rotativo, con familia: si se reutiliza uno ya rotado se revoca la familia (CP-21). Duración de 12 h en playa, 8 h en oficina y 30 días para dueños (RF-058).
  - Bloqueo de 15 minutos tras 5 fallos en 15 minutos; mensajes genéricos.
  - **PIN de playa** (RF-059): el desbloqueo con el PIN de otro usuario pide a la API un token de acceso para ese usuario en el mismo dispositivo, sin cerrar la sesión del dispositivo; el cambio queda en la auditoría.
  - **Autorización de administrador en el mismo dispositivo** (RF-014): la petición de anulación lleva usuario y contraseña del administrador en el cuerpo; la API la verifica en la misma transacción y guarda solo `autorizado_por`.
- **Justificación**: lo especifican RF-058, RF-059, RF-061 y RNF-13. La *cookie* `SameSite=Strict` funciona porque la PWA y la API comparten origen detrás del mismo proxy (R-19).
- **Alternativas**: sesiones de servidor con *cookie* única (sencillo, pero el SRS pide token de acceso corto más renovación); proveedor de identidad externo (innecesario; el cliente no tiene directorio).

## R-09 · Autorización: matriz fija y alcance «(p)»

- **Decisión**: la matriz 3.3 del SRS vive en código (`apps/api/src/comun/permisos.ts`) como datos: módulo × rol → permisos. Un *guard* de NestJS la aplica por endpoint. El alcance «(p)» se aplica en los repositorios con filtros obligatorios por `usuario_id`, `empleado_id` o `dueno_id` (3.4-4). La prueba CP-16 se genera recorriendo la misma tabla. Cada 403 se registra en `auditoria.evento_seguridad`.
- **Justificación**: el SRS dice en 3.4-6 que los permisos se asignan por rol y que cambiar la matriz requiere una versión nueva del Sistema. **`CLAUDE.md` dice que la matriz «es configurable por el administrador»** (dato tomado de la presentación técnica); como el SRS manda sobre las presentaciones, rige la matriz fija. Conviene corregir esa línea de `CLAUDE.md`.
- **Alternativas**: matriz editable en base de datos (más superficie de error y de pruebas; contradice 3.4-6); políticas por atributo (ABAC) con un motor externo (excesivo para 7 roles).

## R-10 · Unidad de trabajo y contexto de auditoría

- **Decisión**: cada petición que escribe abre una transacción de Kysely y, como primera sentencia, fija `app.usuario_id`, `app.dispositivo_id`, `app.ip` y `app.motivo` con `set_config(..., true)` (local a la transacción), como espera `auditoria.fn_auditar` (6.4). La API se conecta con el rol `app_runtime`, sin `UPDATE` ni `DELETE` sobre la bitácora; los reportes de solo lectura pueden usar `app_reportes`.
- **Justificación**: la auditoría por trigger no se puede saltar desde la aplicación y cumple RF-060 y CP-15.
- **Alternativas**: auditoría solo en la API (se pierde lo que pase por SQL directo).

## R-11 · Concurrencia

- **Decisión**:
  - Control optimista con columna `version` en `servicio` y en `jornada`: la actualización incluye `WHERE version = :v` y, si no afecta filas, responde 409 `VERSION_DESACTUALIZADA` (RNF-06). **El DDL del SRS no tiene `version` en `jornada`**: se agrega (D-1).
  - El índice único parcial `ux_servicio_moto_en_agua` impide dos servicios en el agua en la misma moto (CP-10).
  - La aprobación del cierre corre en una transacción `SERIALIZABLE` con hasta 3 reintentos ante `40001`, en el orden de la sección 6.5 del SRS. La generación de PDF va **después** del `COMMIT`, como trabajo en segundo plano (R-17).
- **Justificación**: lo pide RNF-06; mantener la transacción corta reduce los reintentos.
- **Alternativas**: bloqueos pesimistas `SELECT ... FOR UPDATE` en todas las escrituras (más contención en playa con varios celulares).

## R-12 · Tiempo real

- **Decisión**: Socket.IO sobre el *gateway* de NestJS, autenticado con el token de acceso en el *handshake*; *fallback* a *long polling*. Salas `jornada:{id}`, `usuario:{id}`, `rol:{rol}` y `dueno:{id}` (los dueños solo reciben eventos de sus motos). Los eventos se emiten **después del `COMMIT`**. Al reconectar, el cliente pide `GET /api/v1/jornadas/actual/estado` en lugar de confiar en los eventos perdidos. Un solo proceso de API, sin adaptador Redis. Contrato en [contracts/eventos-tiempo-real.md](contracts/eventos-tiempo-real.md).
- **Justificación**: es el canal del SRS (9.3) y cumple RNF-02 (≤ 2 s) en una sola instancia.
- **Alternativas**: SSE (unidireccional y sin salas; habría que construir la reconexión); WebSocket nativo (más código propio para salas y *fallback*); adaptador Redis (solo si se escala a varias instancias).

## R-13 · Planificador de alertas de cronómetro

- **Decisión**: tarea de `@nestjs/schedule` cada 15 s que consulta los servicios `en_agua` de la jornada abierta y emite `cronometro.alerta` (`por_vencer` cuando faltan `alerta.minutos_previos`, `vencido` al cumplirse el tiempo y luego como máximo una vez por minuto). Guarda la última alerta emitida por servicio para no repetir, y crea la notificación al jefe de playa al vencer. El dispositivo calcula las mismas alertas localmente para funcionar sin señal (RF-019).
- **Justificación**: el SRS pide ambas fuentes (cliente y planificador). Con 5 a 30 motos, la consulta cada 15 s es trivial.
- **Alternativas**: temporizadores por servicio en memoria (se pierden al reiniciar la API); `pg-boss` con trabajos programados por servicio (más piezas para lo mismo).

## R-14 · PWA y operación sin conexión

- **Decisión**:
  - `vite-plugin-pwa` en modo `injectManifest` con Workbox: precarga del *shell*, fuentes e iconos; *network-first* con respaldo en caché para la configuración de la jornada (motos, planes, personal, parámetros).
  - **Dexie** sobre IndexedDB con tres almacenes: `estado` (copia local de la jornada), `cola` (operaciones) y `archivos` (fotos comprimidas, como `Blob`).
  - **Cola cifrada** (RF-062): las cargas útiles se cifran con AES-GCM de WebCrypto usando una clave no exportable generada en el dispositivo y guardada en IndexedDB. Protege ante la lectura casual del almacenamiento, no ante quien controle el navegador desbloqueado; se documenta así.
  - Identificadores **UUID v7** generados en el dispositivo (orden temporal, mejor localidad en los índices); sirven de clave de idempotencia (`Idempotency-Key`).
  - Envío por lotes de hasta 50 operaciones a `POST /api/v1/sync`, en orden FIFO por entidad, con reintentos exponenciales (1, 2, 4… hasta 60 s) y al detectar `online`. Las fotos se suben antes que la operación que las referencia. Vista optimista con icono «pendiente».
  - Wake Lock mientras haya cronómetros visibles (RNF-09); vibración con `navigator.vibrate` donde exista (no en Safari iOS: allí la alerta es visual y sonora).
  - Contrato en [contracts/sincronizacion.md](contracts/sincronizacion.md).
- **Justificación**: cumple RF-062, RF-063 y RNF-21 con las piezas que el SRS nombra.
- **Alternativas**: Background Sync API (no existe en Safari iOS; se usa reintento propio); bases replicadas tipo PouchDB/CouchDB o ElectricSQL (otro motor de datos y otro modelo de conflictos, contra RD-02).

## R-15 · Reloj y desfase

- **Decisión**: cada respuesta de la API trae `servidor_en` (hora del servidor). El cliente calcula `desfase = servidor_en − (enviado + recibido) / 2`, lo guarda y lo aplica a las horas que registra sin conexión. Cada operación lleva `creada_en_disp` (ya corregida), `desfase_ms` y `hora_origen` (`servidor` o `dispositivo`). El servidor marca para revisión del jefe de playa las operaciones sin desfase conocido o con más de 2 minutos de desfase (RNF-23, CP-13).
- **Justificación**: el cronómetro se calcula en el cliente (RF-018) y debe coincidir entre dispositivos (< 2 s).
- **Alternativas**: NTP en el navegador (no existe); confiar en el reloj del celular (falla CP-13).

## R-16 · Archivos e imágenes

- **Decisión**: flujo de la sección 9.1 del SRS con AWS SDK v3 (`@aws-sdk/s3-request-presigner`): URL `PUT` firmada de 10 minutos, confirmación con verificación de tamaño, SHA-256 y *magic bytes* (`file-type`), y URL `GET` firmada de 10 minutos solo si el usuario tiene acceso al registro dueño del archivo. El cliente comprime con `canvas` a 1600 px y JPEG 0,8 (RNF-22); al re-codificar se eliminan los metadatos EXIF, incluida la ubicación. SeaweedFS (`weed mini`) en desarrollo; en producción, cualquier servicio S3-compatible (R-19). El cliente S3 se crea con `requestChecksumCalculation: 'WHEN_REQUIRED'`: por defecto el SDK firma en la URL la suma CRC32 del cuerpo vacío y el servidor rechaza la carga real (`BadDigest`); la integridad la garantiza la confirmación con SHA-256. La prueba `apps/api/test/integracion/almacen-s3.test.ts` recorre el flujo contra SeaweedFS real.
- **Cambio (7-dic-2026)**: MinIO se reemplazó por SeaweedFS porque su imagen de Docker dejó de publicarse. No cambia el código: la API solo habla S3.
- **Justificación**: los archivos no pasan por la API (menos carga) y el *bucket* queda privado (RNF-15).
- **Alternativas**: guardar archivos en PostgreSQL (`bytea`; crece la base y las copias); disco local del servidor (sin versionado ni réplica, contra 6.6).

## R-17 · PDF, Excel y trabajos en segundo plano

- **Decisión**:
  - **PDF**: plantillas HTML con el sistema de diseño (Tailwind compilado, Inter embebida, `tabular-nums`) renderizadas con **Playwright-Chromium** en el servidor; tamaño carta, márgenes de 15 mm, encabezado y pie del SRS 9.2. Los PDF del cierre y por dueño se guardan en `archivo` y no se regeneran.
  - **Excel**: ExcelJS con escritura en *streaming* para rangos largos; formato `"$"#,##0`, cabecera congelada, fila de control.
  - **Coherencia** (CP-14): pantalla, PDF y Excel leen la misma consulta de liquidación del módulo `liquidacion`.
  - **Trabajos**: `pg-boss` (cola sobre PostgreSQL) para los PDF posteriores a la aprobación, los reportes de más de 30 s (RNF-04) y las notificaciones.
- **Justificación**: Chromium reproduce el diseño de pantalla; Playwright ya es dependencia de las pruebas. `pg-boss` evita sumar Redis.
- **Alternativas**: PDFKit (dibujo manual de tablas; más trabajo para replicar la planilla); BullMQ (requiere Redis); generar el PDF dentro de la transacción (R-11).

## R-18 · Frontend

- **Decisión**:
  - React 18 + Vite + React Router 6, con **división de código por experiencia** (`/playa/*`, `/admin/*`, `/dueno/*`) para que la vista de playa quede por debajo de 250 KB comprimidos (RNF-03).
  - **TanStack Query** para el estado del servidor y **`liveQuery` de Dexie** para el estado local de la jornada en playa; sin librería global adicional.
  - Tailwind CSS 3 con `@tailwindcss/forms` y los tokens de la sección 7.1 como tema; modo de alto contraste con una clase en `<html>` recordada por dispositivo.
  - **Inter** (`@fontsource-variable/inter`) y **Material Symbols Outlined** (subconjunto) **autoalojadas**, no desde Google Fonts: deben funcionar sin conexión y no filtrar datos de uso a terceros.
  - Gráficos del tablero con Recharts, cargados solo en `/admin`.
- **Justificación**: cumple la sección 7 y RNF-03, RNF-09 a RNF-12.
- **Alternativas**: Next.js (renderizado en servidor innecesario para una PWA autenticada; complica el modo sin conexión); Redux (más código para lo que resuelven Query y Dexie).

## R-19 · Infraestructura y hosting

- **Decisión**: un servidor Linux (referencia: 2 vCPU, 4 GB de RAM, 80 GB SSD) con Docker Compose: **Caddy** (TLS automático, HSTS, CSP y cabeceras de seguridad; sirve la PWA estática y hace de proxy de `/api` y `/socket.io` en el **mismo origen**), `api`, `postgres:16` y el contenedor de respaldo. Almacenamiento de objetos S3-compatible administrado, en otro proveedor o región para las copias (6.6). Monitoreo externo del endpoint `/api/v1/salud`.
- **Justificación**: RNF-25 pide un despliegue reproducible y portable; el hosting por un año está incluido en la propuesta, así que importa un costo mensual bajo y predecible. Un solo origen simplifica las *cookies* `SameSite=Strict` y la CSP.
- **Pendiente del usuario**: elegir el proveedor del servidor y del almacenamiento de objetos, y el dominio. No bloquea el diseño: todo se configura por variables de entorno.
- **Alternativas**: Kubernetes o PaaS con varios servicios administrados (costo y complejidad desproporcionados); servidor sin contenedores (menos reproducible).

## R-20 · Copias de respaldo

- **Decisión**: política de la sección 6.6. `pg_dump -Fc` diario a las 23:30 (hora de Colombia), cifrado y enviado fuera del servidor; archivo continuo de WAL con **WAL-G** hacia el almacenamiento externo (RPO ≤ 15 min); retenciones del SRS; versionado y réplica del *bucket*; prueba de restauración mensual con acta, que verifica la identidad RN-09 de la última jornada.
- **Justificación**: RNF-24 y el criterio de salida 6 del SRS (una restauración probada antes de producción).
- **Alternativas**: solo instantáneas del disco del proveedor (no dan PITR ni independencia del proveedor).

## R-21 · Seguridad y observabilidad

- **Decisión**: `helmet` y la CSP en Caddy; CORS limitado al propio dominio; `@nestjs/throttler` (inicio de sesión 10/min por IP, API 300/min por usuario); consultas siempre parametrizadas (Kysely); autorización por recurso en cada endpoint (IDOR); números de cuenta enmascarados salvo para ADM y SEC; escaneo de dependencias en cada construcción. Logs JSON con `nestjs-pino` e identificador de petición, sin contraseñas ni tokens; métricas con `prom-client`; alertas por errores > 2 % en 5 min, caída o copia fallida (RNF-19).
- **Justificación**: RNF-13 a RNF-17 y RNF-19 (OWASP ASVS nivel 2).
- **Alternativas**: WAF o servicios gestionados de seguridad (fuera del presupuesto; se pueden sumar después).

## R-22 · Estrategia de pruebas e integración continua

- **Decisión**: niveles de la sección 10.1 del SRS con estas herramientas:
  - **Unitarias**: Vitest. `packages/dominio` exige 100 % de cobertura de ramas (umbral en la configuración); casos CP-01 a CP-05, CP-23 y los ejemplos 1 a 3 de la sección 5.8 como vectores de prueba compartidos ([contracts/motor-liquidacion.md](contracts/motor-liquidacion.md)).
  - **Base de datos**: Vitest + Testcontainers con PostgreSQL 16; prueban `CHECK`, exclusiones, índices únicos, triggers de bloqueo y auditoría, y los permisos de `app_runtime` (CP-11, CP-15).
  - **API**: Vitest + Supertest contra la base efímera; permisos generados desde la matriz (CP-16), idempotencia (CP-12) y concurrencia (CP-10).
  - **Extremo a extremo**: Playwright con Chromium y WebKit, emulación de celular y modo sin conexión (flujos A, B y C; CP-09, CP-12, CP-13, CP-17, CP-22); axe-core dentro de Playwright.
  - **No funcionales**: k6 (RNF-01, RNF-02), Lighthouse CI en M-02 (≥ 85 rendimiento y ≥ 95 accesibilidad), OWASP ZAP *baseline* antes de producción.
  - **Integración continua**: `pnpm verificar` (lint, tipos, unitarias, base de datos e integración) en cada cambio; extremo a extremo y Lighthouse en cada entrega semanal. El repositorio no tiene remoto todavía: el proveedor de CI se elige junto con él.
- **Justificación**: los criterios de salida 2 a 5 del SRS dependen de estas pruebas.
- **Alternativas**: Jest (más lento con TypeScript y ESM; Vitest sirve igual para NestJS con `unplugin-swc`); pgTAP (otro lenguaje de pruebas; Testcontainers mantiene todo en TypeScript).

## R-23 · Puntos de negocio P-I a P-L

No se decidieron aquí: el diseño los soportaba sin rehacer el modelo, como pedía el SRS 2.8.2. El cliente respondió el 7-dic-2026 (`docs/Respuestas Preguntas Pendientes (P-I a P-L).pdf`, SRS v1.4):

- **P-I**: bloques de 60 repetidos → `tarifa.repite_bloque_60 = true` (solo cambia el valor del parámetro).
- **P-J**: coincide con el valor por defecto; sin cambios.
- **P-K**: bolsa común → la línea `fondo_mantenimiento` sigue por moto (conserva el aporte de cada una); `v_fondo_mantenimiento` pasa a un solo saldo y el detalle queda en `v_fondo_mantenimiento_aportes` (migración `20261207001100`).
- **P-L**: la empresa retiene el ahorro → parámetro nuevo `motorista.retiene_ahorro = true`; tipo de beneficiario `ahorro_motorista` (migración `20261207001000`, sola porque PostgreSQL no deja usar un valor de enum en la misma transacción); la línea del motorista es su neto menos el ahorro; vista `v_ahorro_motorista`. El registro de solicitudes y entregas (RF-066) se cotiza aparte (decisión del 7-dic-2026): no hay tabla de entregas y la vista da el retenido acumulado.

Tabla original, con los valores por defecto que se construyeron mientras tanto:

| Punto | Por defecto | Cómo queda en el diseño |
|---|---|---|
| P-I · 120 minutos o más | Bloque de 60 + minutos a $8.000 ($880.000) | Parámetro `tarifa.repite_bloque_60` leído por la función de valor contratado del motor; CP-23 cubre ambos valores. |
| P-J · Hora incompleta de la planillera | Cuenta completa; minutos cobrados | Parámetro `planillera.redondeo_hora` (`arriba` / `abajo`). Si el cliente elige minutos reales en el agua, el motor recibe otra entrada de minutos (cambio acotado a una función y su prueba). |
| P-K · Fondo por moto o bolsa común | Por moto, con total de la flota | Línea `fondo_mantenimiento` por moto y vista `v_fondo_mantenimiento`; una bolsa común es una suma de la misma vista. |
| P-L · Ahorro descontado o anotado | Solo se anota | `jornada_motorista.ahorro_voluntario` es informativo y no genera línea de beneficiario (RN-24). Descontarlo sería una línea nueva de beneficiario: cambio de regla, no de modelo. |

## R-24 · Vacíos de diseño detectados en el SRS y ajustes propuestos

Al contrastar el DDL (6.3 a 6.5) con los requerimientos aparecen estos puntos. Son ajustes técnicos para cumplir lo que el SRS ya pide; los dos que tocan reglas (D-2 y D-10) los **confirmó el usuario el 7-dic-2026** y quedaron anotados en el SRS v1.3.

| Id | Hallazgo | Ajuste propuesto |
|---|---|---|
| D-1 | RNF-06 pide control optimista en servicio **y jornada**, pero `jornada` no tiene columna `version`. | Agregar `jornada.version INTEGER NOT NULL DEFAULT 1`. |
| D-2 | RF-038 permite corregir registros tras la reapertura, pero RN-16 no tiene transición desde `liquidado`: los servicios de la jornada reabierta no se podrían corregir ni volver a liquidar. | En la transacción de reapertura, los servicios `liquidado` vuelven a `finalizado` (evento del Sistema, auditado); al aprobar de nuevo vuelven a `liquidado`. **Confirmado (7-dic-2026)**: anotado en RN-16, RF-038 y en el orden de la reapertura de la sección 6.4 del SRS v1.3, que ahora cambia primero el estado de la jornada. |
| D-3 | RF-044 dice que una jornada cerrada no acepta firmas, pero `firma_jornada` no tiene el trigger de bloqueo; `novedad_archivo` tampoco (no tiene `jornada_id`). | Agregar `firma_jornada` a la lista del trigger de bloqueo y un trigger propio en `novedad_archivo` que lea la jornada de su novedad. La reapertura cambia primero `jornada.estado` y después marca las firmas como no vigentes. |
| D-4 | RN-04 menciona un «pago de devolución en negativo», pero `pago.valor` es `monto > 0`. | Usar la otra opción que da RN-04: anular el pago original y registrar el pago correcto; la devolución queda como novedad con soporte. No se permiten pagos negativos. |
| D-5 | El SRS no define cómo se calcula la huella SHA-256 de firmas y liquidaciones. | SHA-256 sobre el JSON canónico (RFC 8785, JCS) del resumen firmado, con montos como texto decimal. Así la huella se puede recalcular y verificar desde el PDF. |
| D-6 | La liquidación preliminar no tiene tabla. | Se calcula a pedido con el motor y se publica por tiempo real con *debounce* de 2 s; solo la definitiva se guarda (`liquidacion_moto`, `liquidacion_beneficiario`). |
| D-7 | RF-017 (salida con saldo) y RF-022 (corrección de horas) exigen un motivo, pero `servicio` no tiene columna para él. | La API exige el motivo y lo fija en `app.motivo`; queda en `auditoria.registro.motivo` junto con los valores antes y después. No hace falta columna nueva. |
| D-8 | La última alerta emitida por servicio (R-13) no tiene dónde guardarse. | Guardarla en memoria del planificador y reconstruirla al arrancar desde `notificacion` (tipo `vencido`); no requiere tabla nueva. |
| D-9 | RNF-23 pide marcar las horas registradas sin conexión como «hora del dispositivo» y enviarlas a revisión del jefe de playa si el desfase supera 2 minutos, pero `servicio` no guarda el origen de la hora. | Agregar a `servicio` las columnas `salida_origen` y `llegada_origen` (`servidor`, `dispositivo`, `revision`). Las de `revision` aparecen en la lista de verificación del cierre como advertencia para el jefe de playa. |
| D-10 | La matriz 3.3 da permiso de anular (N) cobros a SEC, pero 3.4-3 y RF-014 exigen rol ADM o su autorización para anular servicios y pagos. | Rige la regla más restrictiva: ADM o autorización de ADM en el mismo dispositivo. **Confirmado (7-dic-2026)**: la matriz 3.3 del SRS v1.3 quita la N de SEC en M08 y la regla 3.4-3 lo dice de forma explícita. |
| D-11 | La sección 9.5 del SRS pide notificaciones *push* del navegador (Web Push, opcional por usuario, prioridad Media) para JP y PLA, pero el DDL no tiene dónde guardar la suscripción de cada navegador. | Tabla `suscripcion_push` (`id`, `usuario_id`, `dispositivo_id` opcional, `endpoint` único, `p256dh`, `auth`, `creada_en`, `ultimo_envio_en`, `activa`), con `fn_auditar` y sin bloqueo por jornada. Una suscripción que responde 404 o 410 al enviar queda `activa = false`. Claves VAPID en variables de entorno (R-21). Es un ajuste técnico, no una regla de negocio. |
| D-12 | El `CHECK` de `parametro.clave` del SRS (`^[a-z_]+\.[a-z_]+$`) rechaza `tarifa.repite_bloque_60`, uno de los parámetros que siembra el propio SRS (6.5). | Admitir dígitos después del punto: `^[a-z_]+\.[a-z0-9_]+$`. Ajuste técnico encontrado al aplicar las semillas (T020). |
| D-13 | R-08 y CP-21 exigen revocar toda la familia de tokens de renovación cuando se reutiliza uno ya rotado, pero `sesion` no agrupa los tokens de un mismo ingreso ni marca los rotados. | `sesion.familia_id` (UUID por ingreso, heredado al rotar) y `sesion.reemplazada_en`. Reutilizar un token con `reemplazada_en` revoca la familia y registra `reutilizacion_token` en `auditoria.evento_seguridad`; la revocación se confirma antes de responder 401. |
| D-14 | SRS 9.1 crea el archivo «en estado pendiente» al solicitar la carga, pero `archivo` no tiene estado y `app_runtime` no puede borrar filas. | `archivo.confirmado_en` (nulo = pendiente; por defecto la hora de inserción para los PDF del Sistema). Un archivo pendiente no se lee ni se vincula; si la verificación falla se borra el objeto del *bucket* y la fila queda pendiente. |

Los ajustes D-1, D-3 y D-9 entran en la primera migración. D-2 se implementa con la reapertura (RF-038, prioridad Alta) y D-10 en la matriz de permisos de la API (R-09). D-12, D-13 y D-14 tienen migraciones propias (`20261207000200`, `…0700` y `…0800`); la cola de trabajos usa además el esquema `pgboss`, creado por la migración `…0900` con dueño `app_runtime` (pg-boss arranca con `createSchema: false`). D-11 va en una migración propia junto con las notificaciones *push*, que son candidatas a la garantía.
