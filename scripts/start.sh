#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
umask 077
docker compose version >/dev/null
if [ ! -e .env ]; then
  command -v openssl >/dev/null
  (set -C
   printf 'POSTGRES_PASSWORD=%s\nAPP_DB_PASSWORD=%s\nADMIN_EMAIL=admin@desk.test\nADMIN_PASSWORD=%s\n' \
     "$(openssl rand -hex 24)" "$(openssl rand -hex 24)" "$(openssl rand -hex 20)" >.env)
fi
docker compose -f compose.yaml config --quiet
docker compose -f compose.yaml up -d --build --wait
echo "Open http://127.0.0.1:3000 and use ADMIN_EMAIL and ADMIN_PASSWORD from .env"
echo "Local mail inbox http://127.0.0.1:8025"
