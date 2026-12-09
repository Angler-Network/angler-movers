# One image, two commands: the web app (default) and the `movers` CLI (watch, explain, mcp).
# Both load the same core source and fixtures, so they share every layer.
FROM node:26-alpine3.25 AS base
WORKDIR /app

FROM base AS build
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY packages/cli/package.json packages/cli/
COPY apps/web/package.json apps/web/
RUN npm ci
COPY . .
RUN npm run build -w apps/web

FROM base AS runtime
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PATH=/app/node_modules/.bin:$PATH \
    PORT=3000 \
    MOVERS_DATA_DIR=/data
COPY package.json package-lock.json ./
COPY packages packages
COPY apps apps
# The models and their held-out results: the config reads them at start. The 3 MB table is not needed to run.
COPY backtest/model.json backtest/results.json backtest/
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build --chown=node:node /app/apps/web/.next apps/web/.next
RUN mkdir /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/api/health`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
# The commit this image was built from, reported by /api/health so a deploy can be checked.
ARG GIT_SHA=unknown
ENV MOVERS_COMMIT=${GIT_SHA}
WORKDIR /app/apps/web
CMD ["next", "start"]
