# Malibú Sky · Sistema de gestión de alquiler de motos acuáticas

Una sola aplicación web instalable (PWA) con tres experiencias, playa (sin conexión), oficina y dueño, y una API única que reemplazan la planilla diaria en papel.

- Requerimientos: [`docs/SRS_Sistema_Alquiler_Motos_Acuaticas.md`](docs/SRS_Sistema_Alquiler_Motos_Acuaticas.md) (SRS v1.3).
- Plan, decisiones, modelo de datos, contratos y tareas: [`specs/001-gestion-alquiler-motos/`](specs/001-gestion-alquiler-motos/).
- Reglas del proyecto: [`.specify/memory/constitution.md`](.specify/memory/constitution.md).

## Requisitos

- Node.js 22.12 o superior y pnpm 11 (`corepack enable`).
- Docker, para PostgreSQL y SeaweedFS (almacenamiento S3) en desarrollo y para las pruebas de integración.
- k6, solo para las pruebas de carga.

## Puesta en marcha

En Windows, lo más simple es dar doble clic a **`ejecutar.bat`** en la raíz. El script:

- abre Docker Desktop si está cerrado;
- la primera vez instala dependencias, crea el `.env` y carga los catálogos y los datos de prueba (las contraseñas quedan en `db/semillas/dev/credenciales.local.txt`);
- levanta PostgreSQL y SeaweedFS, aplica las migraciones pendientes e inicia la API y la web;
- abre el navegador en `http://localhost:5173` cuando todo responde.

Si ya estaba en marcha, solo abre el navegador. Para detener la API y la web, cierre la ventana o pulse Ctrl+C; los contenedores siguen activos hasta `docker compose -f infra/docker-compose.yml stop`.

A mano:

```powershell
pnpm install
Copy-Item infra/.env.ejemplo .env
docker compose -f infra/docker-compose.yml up -d postgres seaweedfs
pnpm db:migrar
pnpm db:semillas
pnpm dev
```

La web queda en `http://localhost:5173` y la API en `http://localhost:3000/api/v1`. La guía completa de validación está en [`quickstart.md`](specs/001-gestion-alquiler-motos/quickstart.md).

## Estructura

| Carpeta | Contenido |
|---|---|
| `apps/api` | API NestJS (ESM): autorización, motor, sincronización, auditoría y reportes. |
| `apps/web` | PWA React 18 + Vite + Tailwind 3. |
| `packages/dominio` | Motor de tarifas y liquidación: puro, sin E/S, decimal exacto, 100 % de cobertura. |
| `packages/contratos` | Esquemas Zod compartidos por la API y la PWA. |
| `db` | Migraciones SQL (dbmate), semillas y pruebas con Testcontainers. |
| `e2e` | Pruebas de extremo a extremo con Playwright. |
| `carga` | Pruebas de carga con k6. |
| `infra` | Docker Compose de desarrollo y `.env.ejemplo`. |

Los paquetes compartidos se publican al resto del monorepo desde `src/` (tipos y desarrollo) y desde `dist/` (Node). En sus fuentes, los imports relativos llevan extensión `.js`, porque la API los compila con `NodeNext`.

## Compuerta de cambio

`pnpm verificar` corre lint (ESLint y Prettier), verificación de tipos y todas las pruebas con cobertura: el motor exige 100 % y el backend 70 %.

`pnpm install` activa el hook `.githooks/pre-commit`, que ejecuta `pnpm verificar` antes de cada commit y lo cancela si algo falla. **Cada commit tarda lo que tardan las pruebas, incluidas las de base de datos, que levantan PostgreSQL en Docker.** Mientras el repositorio no tenga integración continua (research R-22), este hook es la compuerta de cambio que exige la constitución.
