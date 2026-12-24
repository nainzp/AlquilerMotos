# Imagen única para el ambiente de PRUEBAS en Render: Caddy (web + proxy) y la API en un contenedor.
# Producción usa apps/api/Dockerfile y apps/web/Dockerfile (infra/docker-compose.prod.yml).
# Se construye desde la raíz: docker build -f infra/render/Dockerfile .

FROM node:22-bookworm-slim AS compilador
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@11.24.0 --activate
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages/dominio/package.json packages/dominio/
COPY packages/contratos/package.json packages/contratos/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile --filter @malibu/dominio --filter @malibu/contratos \
  --filter @malibu/api --filter @malibu/web
COPY packages/dominio packages/dominio
COPY packages/contratos packages/contratos
COPY apps/api apps/api
COPY apps/web apps/web
ARG VITE_VERSION=0.1.0
ENV VITE_VERSION=$VITE_VERSION
RUN pnpm build:paquetes && pnpm --filter @malibu/api build && pnpm --filter @malibu/web build
RUN pnpm --filter @malibu/api --prod deploy --legacy /prod/api

FROM node:22-bookworm-slim AS ejecucion
WORKDIR /app
ENV NODE_ENV=production
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
# Render termina TLS en su proxy y reenvía por la red privada.
ENV CONFIAR_PROXY="loopback, linklocal, uniquelocal"
ENV TZ_NEGOCIO=America/Bogota
ENV S3_REGION=auto

COPY --from=compilador /prod/api ./
COPY --from=compilador /app/apps/api/dist ./dist
COPY --from=compilador /app/apps/web/dist /srv/web
COPY --from=caddy:2-alpine /usr/bin/caddy /usr/local/bin/caddy
COPY infra/Caddyfile /etc/caddy/Caddyfile
COPY infra/render/arrancar.mjs ./arrancar.mjs

# Chromium para los PDF.
RUN ./node_modules/.bin/playwright-core install chromium --with-deps \
  && rm -rf /var/lib/apt/lists/* \
  && chown -R node:node /app /ms-playwright

USER node
EXPOSE 10000
CMD ["node", "arrancar.mjs"]
