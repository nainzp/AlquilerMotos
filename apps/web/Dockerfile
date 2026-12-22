# T176 · Imagen de producción de la PWA (@malibu/web) servida con Caddy 2 (TLS automático + proxy).
# Nunca pasa VITE_PRUEBAS_E2E en compilaciones de producción.

FROM node:22-bookworm-slim AS compilador
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@11.24.0 --activate

WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages/dominio/package.json packages/dominio/
COPY packages/contratos/package.json packages/contratos/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile --filter @malibu/dominio --filter @malibu/contratos --filter @malibu/web

COPY packages/dominio packages/dominio
COPY packages/contratos packages/contratos
COPY apps/web apps/web
ARG VITE_VERSION=0.1.0
ENV VITE_VERSION=$VITE_VERSION
RUN pnpm build:paquetes && pnpm --filter @malibu/web build

FROM caddy:2-alpine AS ejecucion
COPY --from=compilador /app/apps/web/dist /srv/web
COPY infra/Caddyfile /etc/caddy/Caddyfile
EXPOSE 80 443
