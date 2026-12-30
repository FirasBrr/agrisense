#!/bin/sh
set -e

echo "[entrypoint] Running database migrations..."
npm run migration:run:prod

if [ "${RUN_SEED:-false}" = "true" ]; then
  echo "[entrypoint] Seeding (idempotent unless FORCE_SEED=true)..."
  npm run seed:prod || echo "[entrypoint] Seed failed (non-fatal)"
fi

echo "[entrypoint] Starting NestJS API on port ${PORT:-3000}..."
exec node dist/main