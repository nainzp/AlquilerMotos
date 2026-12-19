# Guía rápida de validación

**Funcionalidad**: `001-gestion-alquiler-motos` | **Fecha**: 2026-12-07 | **Plan**: [plan.md](plan.md)

Escenarios ejecutables que prueban que el Sistema funciona de punta a punta. Los comandos corresponden a la estructura de [plan.md](plan.md); se vuelven ejecutables a medida que `/speckit-tasks` y `/speckit-implement` crean el código. No incluye implementación: remite a los contratos y al modelo de datos.

## 1. Requisitos previos

- Node.js 22 LTS y `pnpm` 9 o superior (`corepack enable`).
- Docker Desktop (PostgreSQL 16 y SeaweedFS como almacenamiento S3 de desarrollo; Testcontainers en las pruebas).
- `dbmate` (lo instala el contenedor de migraciones; no hace falta en el equipo).
- Navegadores de Playwright: `pnpm exec playwright install chromium webkit`.
- Para RNF: k6 y Lighthouse CI (solo en la validación de entrega).

## 2. Preparación

```powershell
pnpm install
```

```powershell
Copy-Item infra/.env.ejemplo .env
```

```powershell
docker compose -f infra/docker-compose.yml up -d postgres seaweedfs
```

```powershell
pnpm db:migrar
```

```powershell
pnpm db:semillas
```

```powershell
pnpm dev
```

**Resultado esperado**: la PWA responde en `http://localhost:5173`, la API en `http://localhost:3000/api/v1/salud` con `{"estado":"ok"}`, y la base tiene los datos iniciales de la sección 6.5 del SRS (6 medios de pago, 2 planes, 2 tramos, 20 parámetros) y un usuario de prueba por rol, cuyas credenciales quedan en el archivo de semillas de desarrollo.

## 3. Escenarios de validación

Las doce e2e (flujos A, B y C, tablero, alertas, bloqueo con PIN, accesibilidad, sin conexión, reloj, volumen, descuadre y reportes) comparten la jornada del día y cierran o reabren la caja. Para correrlos en orden y en un entorno desechable, sin tocar la base de desarrollo:

```powershell
pnpm e2e:local
```

| # | Escenario | Comando | Resultado esperado | Cubre |
|---|---|---|---|---|
| V-1 | Motor de tarifas y liquidación | `pnpm --filter @malibu/dominio test -- --coverage` | Todos los vectores de [contracts/motor-liquidacion.md](contracts/motor-liquidacion.md) en verde; **100 % de ramas** | CP-01 a CP-05, CP-18, CP-20, CP-23, CP-25 |
| V-2 | Restricciones y triggers de la base | `pnpm --filter @malibu/db test` | Rechazos de `CHECK`, exclusiones de vigencias, un solo servicio en el agua por moto, bloqueo P0001 en jornada cerrada, P0002 al borrar, auditoría sin `UPDATE` ni `DELETE` para `app_runtime` | CP-10, CP-11, CP-15 |
| V-3 | Permisos por rol | `pnpm --filter @malibu/api test -- permisos` | Cada endpoint de [contracts/api-rest.md](contracts/api-rest.md) responde según la matriz 3.3; los accesos «(p)» ajenos dan 403 y quedan en eventos de seguridad | CP-16, CP-21 |
| V-4 | Alquiler completo (flujo A) | `pnpm e2e -- flujo-a` | Venta de 60 min → cobro mixto $250.000 + $150.000 → salida → alerta ámbar a los 57 min simulados → llegada con 3 min de exceso → saldo $24.000 → cobro; la tarjeta cambia en un segundo navegador en ≤ 2 s | RF-010 a RF-021, CP-08, CP-09 |
| V-5 | Sin conexión | `pnpm e2e -- sin-conexion` | En modo avión: 3 ventas con cobro, 2 salidas, 1 tanqueo, 1 novedad con 2 fotos; al reconectar todo se aplica una vez; un reenvío forzado del lote responde `duplicada`; dos celulares con la misma moto dejan uno en `conflicto` | CP-12, RF-062, [contracts/sincronizacion.md](contracts/sincronizacion.md) |
| V-6 | Desfase de reloj | `pnpm e2e -- reloj` | Reloj adelantado 5 min sin conexión: la hora se corrige con el último desfase; sin desfase previo, queda marcada `revision` (con un desfase de más de 2 minutos, también) | CP-13 |
| V-7 | Cierre del día (flujo B) | `pnpm e2e -- flujo-b` | Con la jornada del ejemplo 2 y 3: precio real $16.500 → iniciar cierre → arqueo cuadrado → firmas JP, SEC y aprobación ADM → jornada `cerrada`, liquidación «Definitiva v1», PDF del cierre y del dueño generados | CP-02, CP-06, CP-17, RF-042 a RF-045 |
| V-8 | Descuadre | `pnpm e2e -- descuadre` | Efectivo $5.000 por debajo: no pasa a firma sin la novedad de descuadre con responsable; con ella aprobada, «conciliada con novedades» | CP-07 |
| V-9 | Corrección tras el cierre (flujo C) | `pnpm e2e -- flujo-c` | Reapertura con motivo y contraseña, tanqueo de 6 a 5 galones, nueva aprobación: v2 con los deltas de CP-18; v1 consultable; firma del motorista invalidada | CP-18, RF-038 |
| V-10 | Coherencia de reportes | `pnpm --filter @malibu/api test -- reportes`; `pnpm e2e:local tablero` (RF-046 y RF-047 en ≤ 2 s) | Pantalla O-11, PDF del cierre, Excel y PDF del dueño con totales idénticos, al peso | CP-14 |
| V-11 | Vigencia de parámetros | `pnpm --filter @malibu/api test -- vigencias` | `empresa.porcentaje` 25 % desde mañana: hoy se liquida al 20 %, mañana al 25 % | CP-19 |
| V-12 | Dron | `pnpm e2e -- dron` | Registro de $300.000 en efectivo: empresa $60.000, operador $240.000, esperado de efectivo +$300.000 | CP-20 |
| V-13 | Uso en exteriores y accesibilidad | `pnpm e2e:local accesibilidad` | M-02, M-04, M-05 y M-06 en alto contraste con contraste ≥ 7:1 en cifras y estados; objetivos táctiles ≥ 48 px; axe-core sin violaciones AA | CP-22, RNF-09, RNF-10 |

## 4. Validación no funcional (en cada entrega semanal)

Los tres corren en el mismo entorno desechable de las e2e y necesitan Docker (k6 y Lighthouse corren en contenedores).

```powershell
pnpm carga:local
```

```powershell
pnpm carga:local --volumen
```

Resultado esperado: p95 ≤ 300 ms en lecturas y ≤ 500 ms en escrituras con 20 usuarios; propagación en tiempo real ≤ 2 s p95 (RNF-01, RNF-02). Con `--volumen`, lo mismo sobre 30 motos, 60 usuarios y 5 años de historia a 400 servicios por día (RNF-07). La duración se cambia con `CARGA_DURACION` (5 minutos por defecto).

```powershell
pnpm lighthouse:local
```

```powershell
pnpm --filter @malibu/web presupuesto
```

Resultado esperado en M-02 (móvil, 4G simulada): rendimiento ≥ 85, accesibilidad ≥ 95, JavaScript inicial de la vista de playa ≤ 250 KB comprimido (RNF-03). Lighthouse corre en Linux, con la web servida dentro del contenedor: en Windows, la protección web del antivirus descomprime el tráfico del navegador y la medición sale distorsionada. En un CI con Linux basta `pnpm lighthouse` con la web en `http://localhost:5174`.

Antes de producción, además: OWASP ZAP *baseline* sin hallazgos altos, una restauración de copia probada con acta (sección 6.6 del SRS) y la jornada piloto en paralelo con la planilla de papel (criterios de salida 5, 6 y 8 del SRS 10.3).

## 5. Validación manual con el cliente (UAT)

Jornada simulada completa con el personal de Malibú Sky, siguiendo los casos CP-01 a CP-25 del SRS 10.2 y los flujos A, B y C de la sección 9.6. La liquidación del Sistema debe coincidir con la de la planilla manual del mismo día, salvo diferencias explicadas por errores de la planilla.
