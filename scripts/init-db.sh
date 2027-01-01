#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

if ! grep -Eq '^STAGE_DB_PASSWORD=.+' .env 2>/dev/null; then
  echo "Set STAGE_DB_PASSWORD in .env first (copy .env.example to .env)." >&2
  exit 1
fi

read -rsp "Choose the prod password: " PROD_DB_PASSWORD
echo
read -rsp "Repeat it: " repeated
echo

if [[ -z "$PROD_DB_PASSWORD" ]]; then
  echo "The prod password can't be empty." >&2
  exit 1
fi
if [[ "$PROD_DB_PASSWORD" != "$repeated" ]]; then
  echo "The passwords don't match." >&2
  exit 1
fi

export MSYS2_ENV_CONV_EXCL="PROD_DB_PASSWORD"
export PROD_DB_PASSWORD

docker compose run --rm init

echo "Done. Start Postgres with: docker compose up -d --wait"
