#!/bin/sh
set -e

echo "[NDS Entrypoint] Starting NDS Creator Studio..."

if [ "${RUN_MIGRATIONS_ON_START:-true}" = "true" ]; then
  echo "[NDS Entrypoint] Applying pending Prisma PostgreSQL migrations (prisma migrate deploy)..."
  npx prisma migrate deploy
  echo "[NDS Entrypoint] Database migrations are up to date."
else
  echo "[NDS Entrypoint] Skipping automatic migrations (RUN_MIGRATIONS_ON_START=false)."
fi

exec npx tsx server.ts
