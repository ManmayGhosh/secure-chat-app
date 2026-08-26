# ---------- Stage 1: install dependencies ----------
FROM node:20-alpine AS deps
WORKDIR /app

# Only copy manifest files first -> maximizes Docker layer caching
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev --no-audit --no-fund

# ---------- Stage 2: runtime ----------
FROM node:20-alpine AS runtime
WORKDIR /app

# Security: run as a dedicated non-root, unprivileged user
RUN addgroup -S appgroup && adduser -S appuser -G appgroup

# dumb-init ensures signals (SIGTERM) are forwarded correctly for graceful shutdown
RUN apk add --no-cache dumb-init

ENV NODE_ENV=production

COPY --from=deps /app/node_modules ./node_modules
COPY --chown=appuser:appgroup . .

# Never bake secrets into the image — .env is excluded via .dockerignore;
# real values are injected at runtime via docker-compose / --env-file.

USER appuser

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "require('http').get('http://127.0.0.1:3000/health', r => process.exit(r.statusCode === 200 ? 0 : 1)).on('error', () => process.exit(1))"

ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "src/server.js"]
