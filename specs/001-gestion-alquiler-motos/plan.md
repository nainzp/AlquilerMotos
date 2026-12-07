# Plan de implementación: Sistema web de gestión de alquiler de motos acuáticas (Malibú Sky)

**Rama**: `001-gestion-alquiler-motos` | **Fecha**: 2026-12-07 | **Especificación**: [spec.md](spec.md)

**Entrada**: especificación de `specs/001-gestion-alquiler-motos/spec.md`, derivada del SRS v1.3 (`docs/SRS_Sistema_Alquiler_Motos_Acuaticas.md`), que sigue siendo la fuente de verdad de requerimientos, reglas y modelo de datos.

**Nota**: plan generado con `/speckit-plan`. No incluye `tasks.md` (lo genera `/speckit-tasks`).

## Resumen

Una sola **aplicación web responsive instalable (PWA)** reemplaza la planilla diaria en papel. Tiene tres experiencias: **playa** (móvil, *mobile-first*, con operación sin conexión), **oficina** (escritorio) y **consulta del dueño** (solo lectura). Una **API única** en Node.js 22 + NestJS concentra la autorización por rol, el motor de tarifas, el motor de liquidación, el planificador de alertas, la sincronización idempotente, la auditoría y los reportes. Los datos viven en **PostgreSQL 16+**, con el DDL, los triggers de auditoría y bloqueo y las vistas del SRS (sección 6). Los archivos van a un almacenamiento S3-compatible privado.

Decisión técnica central: **el motor de tarifas y el motor de liquidación son un paquete TypeScript puro (`packages/dominio`), sin E/S y con aritmética decimal exacta**. Lo usa la API como cálculo autoritativo y la PWA para mostrar en vivo el valor del servicio y el exceso, también sin conexión. Así hay una sola implementación de RN-01 a RN-24, con 100 % de cobertura de ramas (RNF-18).

El alcance, el precio y el plazo son los de la **propuesta comercial V1: 3 semanas** (decisión del usuario del 6-dic-2026). La sección «Secuencia de entrega» ordena el trabajo en esas tres semanas y dice qué pasa a la garantía si el plazo lo exige (RD-09).

## Contexto técnico

**Lenguaje/versión**: TypeScript 5.x en modo estricto, en frontend y backend. Node.js 22 LTS.

**Dependencias principales**:
- Frontend: React 18, Vite, React Router 6, TanStack Query, Tailwind CSS 3 con `@tailwindcss/forms`, `vite-plugin-pwa` (Workbox), Dexie (IndexedDB), Socket.IO client, Inter y Material Symbols Outlined autoalojadas.
- Backend: NestJS, Socket.IO, Kysely (consultas tipadas sobre PostgreSQL), Zod (esquemas compartidos), `argon2`, `jose` (JWT), `pg-boss` (trabajos en segundo plano sobre PostgreSQL), Playwright-Chromium (PDF), ExcelJS, AWS SDK v3 (S3-compatible), `nestjs-pino`.
- Compartidas: `decimal.js` (aritmética exacta), `@date-fns/tz` (zona `America/Bogota`), `uuid` (UUID v7 generados en el dispositivo).
- Migraciones: `dbmate` con archivos SQL planos (el DDL del SRS se conserva tal cual).

**Almacenamiento**: PostgreSQL 16+ (esquemas `alquiler` y `auditoria`, `TIMESTAMPTZ` en UTC, `NUMERIC(14,2)`); almacenamiento de objetos S3-compatible privado para fotos, soportes y PDF (SeaweedFS en desarrollo); IndexedDB en el dispositivo para la cola sin conexión.

**Pruebas**: Vitest (dominio, API y web; cobertura de ramas del 100 % en `packages/dominio`), Supertest (API), Testcontainers con PostgreSQL efímero (restricciones, triggers y API), Playwright con Chromium y WebKit (flujos A, B y C, emulación de red y de dispositivo), axe-core, Lighthouse CI, k6 y OWASP ZAP *baseline*.

**Plataforma objetivo**: navegadores Chrome y Edge (2 últimas versiones), Safari iOS 16+, Chrome Android 10+ y Firefox (2 últimas versiones). Servidor Linux con Docker Compose, proxy inverso con TLS automático, copias fuera del servidor.

**Tipo de proyecto**: aplicación web (PWA + API) en un monorepo con dos aplicaciones y dos paquetes compartidos.

**Metas de rendimiento**: API p95 ≤ 300 ms en lecturas y ≤ 500 ms en escrituras con 20 usuarios concurrentes (RNF-01); propagación en tiempo real ≤ 2 s p95 (RNF-02); playa con LCP ≤ 3 s en 4G, arranque desde caché ≤ 1,5 s y JavaScript inicial ≤ 250 KB comprimido (RNF-03); PDF del cierre ≤ 10 s y Excel de un mes ≤ 30 s (RNF-04).

**Restricciones**: operación sin conexión hasta 8 h con cola de ≥ 500 operaciones y ≥ 200 MB de fotos (RNF-21); aritmética decimal exacta, nunca coma flotante (RN-20); toda regla es un parámetro versionado (RD-04); jornada cerrada inmutable, garantizado también en la base de datos (RD-05, RF-044); autorización siempre en el servidor (RD-06); español de Colombia (RD-08); plazo de 3 semanas (RD-09); disponibilidad del 99,5 % entre las 06:00 y las 20:00 (RNF-05).

**Escala y alcance**: hoy 5 motos y unos 10 usuarios; diseño sin cambios hasta 30 motos, 60 usuarios, 400 servicios por día y 5 años de historia (RNF-07). Unas 33 pantallas: 19 de oficina, 12 de playa y 2 del dueño (SRS, sección 7).

**Pendientes**: no queda ningún «NEEDS CLARIFICATION» técnico sin decisión; ver [research.md](research.md). Dos decisiones operativas son del usuario y no bloquean el diseño: el proveedor de hosting y de almacenamiento de objetos (R-19) y el dominio de la aplicación. Los puntos de negocio P-I a P-L siguen pendientes con el cliente y se construyen con su comportamiento por defecto parametrizable (SRS, sección 2.8.2).

## Verificación de la constitución

*COMPUERTA: debe pasar antes de la fase 0 y revisarse después de la fase 1.*

Verificación contra la **constitución v1.0.0** (`.specify/memory/constitution.md`, ratificada el 2026-12-07). Reemplaza las compuertas provisionales C-1 a C-8 que este plan usó mientras la constitución era una plantilla; todas quedan cubiertas por los principios I a VIII, y el principio VII (playa primero) es nuevo.

| Principio o sección | Antes de la fase 0 | Después de la fase 1 |
|---|---|---|
| I. Reglas del cliente, nunca inventadas | Pasa: P-I a P-L se construyeron con su valor por defecto y su parámetro (SRS 2.8.2); el cliente los respondió el 7-dic-2026 (SRS v1.4). | Pasa: R-24 registra los vacíos del SRS; los dos que tocan reglas (D-2 y D-10) los confirmó el usuario y quedaron en el SRS v1.3 y en `CLAUDE.md`. |
| II. Reglas como parámetros versionados | Pasa (RD-04, RN-21). | Pasa: el motor recibe el snapshot de la jornada como entrada ([data-model.md](data-model.md) §6, [contracts/motor-liquidacion.md](contracts/motor-liquidacion.md)). |
| III. Exactitud monetaria e identidad de cuadre | Pasa (RN-09, RN-20). | Pasa: `decimal.js` con redondeo de mitades alejándose de cero, igual que `round()` de PostgreSQL (R-05); `CHECK` de identidad; pantalla, PDF y Excel leen la misma consulta (R-17, V-10). |
| IV. Motor de cálculo puro y probado | Pasa (RNF-18). | Pasa: `packages/dominio` sin E/S, compartido por API y PWA, con umbral de 100 % de ramas y los vectores CP como pruebas obligatorias (V-1). |
| V. Trazabilidad e inmutabilidad | Pasa (3.4, RD-05). | Pasa: auditoría y bloqueo por triggers, con los ajustes D-3 y D-7; reapertura versionada con el orden de la sección 6.4 del SRS v1.3; firmas con huella (D-5). |
| VI. Autorización en el servidor y mínimo privilegio | Pasa (RD-06, 3.4). | Pasa: matriz fija en código, filtros por alcance y CP-16 generada desde la misma matriz (R-09); cuentas enmascaradas y secretos fuera del repositorio (R-21). |
| VII. Playa primero: sin señal y a pleno sol | Pasa (RF-062, RNF-09, RNF-21). | Pasa: cola idempotente con UUID del dispositivo y las acciones de cierre, anulación y configuración solo en línea ([contracts/sincronizacion.md](contracts/sincronizacion.md)); alto contraste y objetivos de 48 px (R-18, V-13). |
| VIII. Alcance comercial y simplicidad | Pasa con riesgo: el SRS es amplio para 3 semanas. | Pasa: una API, una PWA y una base (R-01); la secuencia de entrega ordena por prioridad, los candidatos a la garantía los decide el usuario con el cliente, y cada pieza adicional está en «Seguimiento de complejidad». |
| Restricciones del proyecto | Pasa: español de Colombia, PWA única, stack de referencia del SRS. | Pasa: cada pieza agregada al stack (Kysely, `dbmate`, `pg-boss`, Dexie, Playwright-Chromium) tiene su decisión en `research.md`. |
| Flujo de trabajo y compuertas de calidad | Pasa. | Pasa: [quickstart.md](quickstart.md) define las validaciones de cambio (V-1 a V-3, V-10, V-11), de entrega semanal (flujos y no funcionales) y de producción (criterios 10.3 del SRS). |

**Resultado**: sin violaciones. El único riesgo, el plazo, se documenta en «Seguimiento de complejidad».

## Estructura del proyecto

### Documentación (esta funcionalidad)

```text
specs/001-gestion-alquiler-motos/
├── plan.md               # Este archivo (/speckit-plan)
├── spec.md               # Especificación derivada del SRS
├── research.md           # Fase 0: decisiones técnicas
├── data-model.md         # Fase 1: modelo de datos y ajustes al DDL del SRS
├── quickstart.md         # Fase 1: guía de validación de punta a punta
├── contracts/            # Fase 1: contratos de interfaz
│   ├── api-rest.md
│   ├── sincronizacion.md
│   ├── eventos-tiempo-real.md
│   └── motor-liquidacion.md
└── tasks.md              # Fase 2 (/speckit-tasks; no lo crea /speckit-plan)
```

### Código fuente (raíz del repositorio)

```text
apps/
├── api/                          # NestJS: única aplicación que escribe en la base
│   ├── src/
│   │   ├── comun/                # RBAC y alcance (p), errores, contexto de auditoría, unidad de trabajo
│   │   ├── bd/                   # Kysely, tipos generados del esquema, transacciones
│   │   ├── modulos/
│   │   │   ├── auth/             # RF-058, RF-059, RF-061
│   │   │   ├── usuarios/         # RF-057
│   │   │   ├── catalogos/        # Dueños, motos, personal, medios, tipos (RF-001–005, RF-056)
│   │   │   ├── configuracion/    # Planes, parámetros, tramos (RF-053–055)
│   │   │   ├── jornadas/         # Apertura, estado, reapertura (RF-006, RF-007, RF-038)
│   │   │   ├── servicios/        # Venta, salida, llegada, correcciones, anulación (RF-010–022)
│   │   │   ├── pagos/            # Cobros y comprobantes (RF-012, RF-013, RF-021)
│   │   │   ├── gasolina/         # Tanqueos, compras, precio real (RF-023–025)
│   │   │   ├── gastos/           # RF-026
│   │   │   ├── novedades/        # RF-028, RF-029
│   │   │   ├── dron/             # RF-030
│   │   │   ├── liquidacion/      # Preliminar, definitiva, beneficiarios, motoristas (RF-032–037, RF-064, RF-065)
│   │   │   ├── caja/             # Esperado, arqueo, descuadres (RF-039–041)
│   │   │   ├── cierre/           # Validaciones, firmas, aprobación, bloqueo (RF-042–044)
│   │   │   ├── reportes/         # PDF y Excel (RF-045, RF-048–050)
│   │   │   ├── tablero/          # RF-046, RF-047
│   │   │   ├── notificaciones/   # RF-052
│   │   │   ├── archivos/         # URLs firmadas (SRS 9.1)
│   │   │   ├── sync/             # Cola idempotente y dispositivos (RF-062, RF-063)
│   │   │   └── auditoria/        # Consulta de bitácora (RF-060)
│   │   ├── tiempo-real/          # Gateway Socket.IO y salas
│   │   ├── planificador/         # Alertas de cronómetro cada 15 s
│   │   └── trabajos/             # pg-boss: PDF, reportes largos, notificaciones
│   └── test/
│       ├── integracion/          # Endpoints, permisos, idempotencia, concurrencia
│       └── contrato/             # Respuestas frente a los esquemas de packages/contratos
├── web/                          # PWA React
│   ├── src/
│   │   ├── playa/                # M-01 a M-12
│   │   ├── oficina/              # O-01 a O-19
│   │   ├── dueno/                # D-01, D-02
│   │   ├── comun/                # Sistema de diseño, componentes, formato es-CO
│   │   ├── offline/              # Dexie, cola cifrada, sincronizador, reloj
│   │   └── sw.ts                 # Service Worker (Workbox, injectManifest)
│   └── test/                     # Componentes y hooks (Vitest)
packages/
├── dominio/                      # Motor de tarifas y liquidación: puro, sin E/S, decimal exacto
│   ├── src/
│   └── test/                     # CP-01 a CP-05, CP-23, ejemplos 1 a 3 de la sección 5.8
└── contratos/                    # Esquemas Zod de la API, del /sync y de los eventos
db/
├── migraciones/                  # SQL versionado (dbmate): DDL 6.3, triggers 6.4, índices y vistas 6.5
├── semillas/                     # Catálogos, parámetros, planes y tramos iniciales
└── test/                         # Restricciones, exclusiones, triggers y roles (Testcontainers)
e2e/                              # Playwright: flujos A, B y C, sin conexión, permisos, alto contraste
carga/                            # k6 (RNF-01, RNF-02)
infra/
├── docker-compose.yml            # proxy, api, postgres, seaweedfs (desarrollo)
├── Caddyfile                     # TLS, HSTS, CSP y cabeceras
└── respaldo/                     # pg_dump diario y WAL continuo (sección 6.6)
```

**Decisión de estructura**: monorepo con `pnpm` *workspaces*. Dos aplicaciones (`apps/api`, `apps/web`) porque el SRS fija una API única y una PWA única (RD-01). Dos paquetes compartidos: `packages/dominio`, para que la PWA calcule sin conexión con el mismo motor que la API, y `packages/contratos`, para validar con los mismos esquemas en ambos lados. La base de datos se versiona en `db/` con SQL plano, porque el DDL del SRS usa dominios, enumeraciones, restricciones de exclusión, columnas generadas y triggers que un ORM con migraciones por diferencias no maneja bien (research R-04).

## Secuencia de entrega (3 semanas, propuesta V1)

La secuencia sigue la propuesta comercial (S1 diseño y configuración; S2 app móvil; S3 módulo web, cierre, publicación y capacitación), con una entrega parcial o informe de avance cada semana. El detalle de tareas lo genera `/speckit-tasks`.

| Semana | Historias | Contenido | Hito verificable |
|---|---|---|---|
| S1 | Base + H1 | Monorepo, CI, migraciones y semillas, `packages/dominio` completo con CP-01 a CP-05 y CP-23, autenticación, RBAC, catálogos, configuración y auditoría. Pantallas de playa revisadas con el cliente. | Motor de liquidación en verde con los ejemplos del cliente; datos reales cargados; usuarios por rol. |
| S2 | H2, H3, H6 | Vista de playa: apertura, venta, cobro, cronómetro y alertas, llegada y exceso, tanqueos, gastos, novedades con foto; cola sin conexión y `/sync`; tiempo real. | Flujo A en un celular, también en modo avión (CP-12). |
| S3 | H4, H5, H7 (parte Alta) | Oficina: tablero, operación en vivo, servicios, gasolina (precio real), caja, cierre con firmas, liquidaciones, transferencias, PDF del cierre y por dueño, resumen diario en Excel. Despliegue, copias de respaldo y capacitación. | Flujo B completo; CP-14 (coherencia de reportes); jornada piloto en paralelo con la planilla. |

**Candidatos a la garantía (prioridad Media, RD-09 y SRS 1.5)**, si el plazo lo exige: reportes por rango (RF-050), consulta del dueño en la aplicación (RF-051; el dueño igual recibe su PDF por enlace), centro de notificaciones completo (RF-052), notificaciones *push*, reasignación de personal (RF-007), comprobante de pago adjunto (RF-013), modificación antes de la salida (RF-016), corrección de horas (RF-022), compras de gasolina (RF-024; el precio real se digita a mano), dron (RF-030), transferencias (RF-037), ahorro y firma del motorista (RF-064, RF-065), PIN de playa (RF-059), restablecimiento de contraseña (RF-061) y catálogos configurables (RF-056). Mover cualquiera de ellos a la garantía es una decisión del usuario con el cliente; este plan no la toma.

## Seguimiento de complejidad

> No hay violaciones de las compuertas. Se registran las decisiones que agregan complejidad y el riesgo de plazo.

| Complejidad | Por qué se necesita | Alternativa más simple descartada porque |
|---|---|---|
| Monorepo con dos aplicaciones y dos paquetes | La PWA debe calcular valor y exceso sin conexión con las mismas reglas que la API (RF-018, RF-062). | Duplicar el motor en el cliente rompe la garantía de una sola implementación de RN-01 a RN-24. |
| Cola sin conexión con sincronización idempotente | RF-062 y RNF-21: la playa tiene cortes de hasta 60 minutos. | Una aplicación solo en línea no cumple la propuesta («funcionamiento sin señal»). |
| Triggers de bloqueo y auditoría en la base además de la API | RF-044, RF-060 y CP-11 exigen la garantía también por SQL. | Validar solo en la API deja abierta la modificación directa. |
| Trabajos en segundo plano (`pg-boss`) | PDF del cierre y por dueño después de la transacción de aprobación; reportes de más de 30 s (RNF-04). | Generar el PDF dentro de la transacción `SERIALIZABLE` la alarga y la hace fallar por reintentos. Se usa PostgreSQL como cola para no sumar Redis. |
| **Riesgo de plazo** | El SRS tiene unos 60 requerimientos funcionales, 33 pantallas y una meta de calidad alta para 3 semanas. | No se reduce el alcance por cuenta propia (principios I y VIII): se ordena por prioridad y se listan los candidatos a la garantía para que el usuario decida con el cliente. |
