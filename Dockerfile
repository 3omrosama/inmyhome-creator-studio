# ==============================================================================
# NDS Creator Studio — Multi-Stage Production Dockerfile
# ==============================================================================
FROM node:22-alpine AS builder
WORKDIR /app

RUN apk add --no-cache openssl

COPY package.json package-lock.json* ./
RUN npm ci || npm install

COPY . .
RUN DATABASE_URL="postgresql://build:build@localhost:5432/build" npm run build

FROM node:22-alpine AS runner
WORKDIR /app

RUN apk add --no-cache openssl wget

ENV NODE_ENV=production
ENV PORT=3000

RUN addgroup -S nds && adduser -S nds -G nds

COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server.ts ./server.ts
COPY --from=builder /app/server ./server
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/scripts/docker-entrypoint.sh ./scripts/docker-entrypoint.sh

RUN chmod +x /app/scripts/docker-entrypoint.sh \
  && mkdir -p /data/media \
  && chown -R nds:nds /data/media /app

USER nds
EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
  CMD wget -qO- http://127.0.0.1:3000/api/v1/health/ready || exit 1

ENTRYPOINT ["/app/scripts/docker-entrypoint.sh"]
