#!/usr/bin/env bash
# F1-T0: POS end-to-end scenarios with synthetic data.
# The E2E fixtures need an empty database, so the reset skips supabase/seed.sql (F1-T6).
# WARNING: rebuilds the LOCAL database from the migrations (it replaces the local copy of production data).
#          Restore it afterwards with `pnpm db:reset`.
# Usage: pnpm e2e            (build + reset + scenarios)
#        E2E_SKIP_BUILD=1 pnpm e2e
set -euo pipefail
cd "$(dirname "$0")/.."

url="$(grep -E '^SUPABASE_URL=' .env 2>/dev/null | cut -d= -f2- || true)"
url="${SUPABASE_URL:-$url}"
case "$url" in
  http://127.0.0.1:*|http://localhost:*) ;;
  *) echo "✗ SUPABASE_URL debe apuntar a la Supabase local (es: ${url:-vacía})"; exit 1 ;;
esac

[ "${E2E_SKIP_BUILD:-0}" = 1 ] || pnpm build
echo "→ Reconstruyendo la base LOCAL desde las migraciones (restaurar después con: pnpm db:reset)"
supabase db reset --local --no-seed < /dev/null
pnpm exec playwright test "$@"
