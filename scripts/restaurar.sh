#!/usr/bin/env bash
# v1.4.1: restaura una copia (por defecto en una D1 local de prueba, sin tocar Cloudflare) y comprueba las filas. Ver scripts/restaurar.mjs.
# Uso: ./scripts/restaurar.sh ../copias-seguridad/20261210-2200 [--remoto <bd>] [--produccion]
set -euo pipefail
cd "$(dirname "$0")/.."
node scripts/restaurar.mjs "$@"
