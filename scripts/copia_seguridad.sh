#!/usr/bin/env bash
# v1.4.1 (auditoría 10/12): copia de seguridad completa de Nicole: todas las tablas de D1 (JSON, tabla a tabla) y, si R2 está activo, los adjuntos.
# La lanza desplegar.sh antes de publicar; también se puede lanzar sola.  Uso: ./scripts/copia_seguridad.sh [carpeta]
# Restaurar (y comprobar una copia): ./scripts/restaurar.sh <carpeta>
set -euo pipefail
cd "$(dirname "$0")/.."
BD="nicole"; BUCKET="nicole-adjuntos"; W="npx --yes wrangler@4"
COPIA="${1:-../copias-seguridad/nicole-$(date +%Y%m%d-%H%M)}"
mkdir -p "$COPIA"
TABLAS="usuarios invitaciones clientes proyectos agencias personas contactos demandas demanda_agencias demanda_personas demanda_contactos demanda_skills avisos adjuntos eventos ajustes uso_ia skills persona_skills ausencias"
for T in $TABLAS; do
  if $W d1 execute "$BD" --remote --json --command "SELECT * FROM $T" > "$COPIA/$T.json.tmp" 2>/dev/null; then mv "$COPIA/$T.json.tmp" "$COPIA/$T.json"
  else mv "$COPIA/$T.json.tmp" "$COPIA/$T.no-disponible.txt"; fi
done
for T in usuarios demandas clientes; do
  [ -s "$COPIA/$T.json" ] || { echo "    ERROR: no se pudo copiar la tabla $T. No se sigue."; exit 1; }
done
node -e "const fs=require('fs'),d='$COPIA';const o={};for(const f of fs.readdirSync(d).filter(f=>f.endsWith('.json'))){o[f.slice(0,-5)]=JSON.parse(fs.readFileSync(d+'/'+f,'utf8'))[0].results.length}
fs.writeFileSync(d+'/RESUMEN.json',JSON.stringify({fecha:new Date().toISOString(),filas:o},null,1));console.log('    Filas:',Object.entries(o).map(([k,v])=>k+' '+v).join(', '))"
# Adjuntos en R2 (si está activo). Sin R2 los adjuntos van dentro de la tabla adjuntos y ya están en la copia.
if [ -s "$COPIA/adjuntos.json" ] && $W r2 bucket list 2>/dev/null | grep -q "$BUCKET"; then
  R2DIR="$(dirname "$COPIA")/nicole-adjuntos-r2"; mkdir -p "$R2DIR"; NUEVOS=0; FALLOS=0
  while read -r K; do
    [ -z "$K" ] && continue; [ -s "$R2DIR/$K" ] && continue
    mkdir -p "$R2DIR/$(dirname "$K")"
    if $W r2 object get "$BUCKET/$K" --file "$R2DIR/$K" --remote >/dev/null 2>&1; then NUEVOS=$((NUEVOS+1)); else FALLOS=$((FALLOS+1)); echo "    AVISO: no se pudo bajar $K"; fi
  done < <(node -e "for(const r of JSON.parse(require('fs').readFileSync('$COPIA/adjuntos.json','utf8'))[0].results)if(r.clave_r2)console.log(r.clave_r2)")
  echo "    Adjuntos R2: $NUEVOS nuevos en $R2DIR, $FALLOS fallos"
fi
echo "    Copia guardada en $COPIA"
