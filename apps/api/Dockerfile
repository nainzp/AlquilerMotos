# T176 · Imagen de producción de la API (@malibu/api) sobre Node 22 LTS.
# Multi-etapa: compila los paquetes y la API en `compilador` y deja en `ejecucion` solo lo necesario
# junto con el navegador Chromium de Playwright para los PDF del cierre (RF-045).

FROM node:22-bookworm-slim AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@11.24.0 --activate

FROM base AS compilador
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages/dominio/package.json packages/dominio/
COPY packages/contratos/package.json packages/contratos/
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile --filter @malibu/dominio --filter @malibu/contratos --filter @malibu/api

COPY packages/dominio packages/dominio
COPY packages/contratos packages/contratos
COPY apps/api apps/api
RUN pnpm build:paquetes && pnpm --filter @malibu/api build
RUN pnpm --filter @malibu/api --prod deploy --legacy /prod/api

FROM node:22-bookworm-slim AS ejecucion
WORKDIR /app
ENV NODE_ENV=production
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

COPY --from=compilador /prod/api ./
COPY --from=compilador /app/apps/api/dist ./dist

# Instala Chromium y sus dependencias del sistema para GeneradorChromium (PDF).
RUN ./node_modules/.bin/playwright-core install chromium --with-deps \
  && rm -rf /var/lib/apt/lists/* \
  && chown -R node:node /app /ms-playwright

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PUERTO_API || 3000) + '/api/v1/salud').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "dist/main.js"]
