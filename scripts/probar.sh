#!/usr/bin/env bash
# Arranca Nicole en local con una base de datos D1 vacía y pasa las pruebas de la API (tests/).
# No toca Cloudflare: sin Workers AI (binding remoto) ni datos reales. Uso: npm test
set -euo pipefail
cd "$(dirname "$0")/.."

PUERTO="${PUERTO:-8788}"
TMP="$(mktemp -d)"
trap 'pkill -f "wrangler pages dev --port $PUERTO" 2>/dev/null || true; rm -rf "$TMP"' EXIT

cp -r functions public package.json "$TMP/"
ln -s "$PWD/node_modules" "$TMP/node_modules"
# Copia de wrangler.toml sin el binding de IA y con un admin de pruebas
sed -e '/^\[ai\]/,$d' -e 's/^ADMIN_EMAIL = ".*"/ADMIN_EMAIL = "admin@test.local"/' wrangler.toml > "$TMP/wrangler.toml"

(cd "$TMP" && npx wrangler pages dev --port "$PUERTO" --ip 127.0.0.1 --persist-to "$TMP/.estado" --inspector-port 0 > "$TMP/wrangler.log" 2>&1) &
for _ in $(seq 1 60); do curl -sf "http://127.0.0.1:$PUERTO/api/version" >/dev/null && break; sleep 1; done
curl -sf "http://127.0.0.1:$PUERTO/api/version" >/dev/null || { cat "$TMP/wrangler.log"; exit 1; }

BASE="http://127.0.0.1:$PUERTO" ADMIN_EMAIL="admin@test.local" node --test --test-concurrency=1 tests/*.test.mjs
