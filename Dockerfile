# ==============================================================================
# NDS Creator Studio — Multi-Stage Production Dockerfile
# ==============================================================================
FROM node:22-bookworm-slim AS builder
WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN DATABASE_URL="postgresql://build:build@localhost:5432/build" npm run build

FROM node:22-bookworm-slim AS runner
WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates wget python3 git \
  && rm -rf /var/lib/apt/lists/*

ARG TOOLKIT_COMMIT=a2feb2104981a375ffd4f87ee04f4f5344ac43c6
ENV TOOLKIT_ROOT=/opt/yt-skill

RUN git clone https://github.com/jakeschincariol/youtube-agent-skill /opt/yt-skill \
  && git -C /opt/yt-skill checkout "$TOOLKIT_COMMIT" \
  && rm -rf /opt/yt-skill/.git \
  && chmod -R a+rX /opt/yt-skill

ENV NODE_ENV=production
ENV PORT=3000

RUN groupadd --system nds \
  && useradd --system --gid nds --home-dir /app --shell /usr/sbin/nologin nds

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

# ==============================================================================
# Isolated Phase 5 Media Processing Worker (FFmpeg + FFprobe + BullMQ video-media)
# ==============================================================================
FROM node:22-bookworm-slim AS worker-media
WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production

RUN groupadd --system nds \
  && useradd --system --gid nds --home-dir /app --shell /usr/sbin/nologin nds

COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/server ./server
COPY --from=builder /app/prisma ./prisma

RUN mkdir -p /data/media \
  && chown -R nds:nds /data/media /app

USER nds

ENTRYPOINT ["npx", "tsx", "server/media/worker-entrypoint.ts"]

