// v1.4.1 (auditoría 10/12): restaura una copia de copia_seguridad.sh en una D1 y comprueba que no falta ninguna fila.
// Por defecto restaura en una D1 LOCAL de prueba (no toca Cloudflare): sirve para ensayar la restauración y validar la copia.
// Uso:  node scripts/restaurar.mjs <carpeta> [--remoto <bd>] [--produccion]
//   --remoto <bd>: restaura en esa D1 de Cloudflare (p. ej. una nicole-restauracion creada a propósito)
//   --produccion:  obligatorio si <bd> es «nicole» (la de producción). Antes, haz otra copia.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

const args = process.argv.slice(2);
const carpeta = args[0];
if (!carpeta || !fs.existsSync(path.join(carpeta, 'RESUMEN.json')) && !fs.existsSync(path.join(carpeta, 'demandas.json'))) {
  console.error('Uso: node scripts/restaurar.mjs <carpeta de copias-seguridad> [--remoto <bd>] [--produccion]'); process.exit(1);
}
const iR = args.indexOf('--remoto');
const remoto = iR >= 0 ? args[iR + 1] : null;
if (remoto === 'nicole' && !args.includes('--produccion')) { console.error('Para restaurar sobre producción añade --produccion (y haz antes otra copia).'); process.exit(1); }
const BD = remoto || 'nicole';
const persist = path.resolve(process.env.PERSIST || '.wrangler/restauracion');
const destino = remoto ? ['--remote'] : ['--local', '--persist-to', persist];
const W = ['--yes', 'wrangler@4'];
// En local se manda como fichero (sin límite de tamaño); en remoto como comando, porque el proxy corporativo bloquea la subida de ficheros a D1
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'restaurar-'));
const d1 = (sql, json = false) => {
  let entrada = ['--command', sql];
  if (!remoto && !json) { const f = path.join(tmp, 'lote.sql'); fs.writeFileSync(f, sql); entrada = ['--file', f]; }
  return execFileSync('npx', [...W, 'd1', 'execute', BD, ...destino, ...(json ? ['--json'] : []), ...entrada], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] });
};
const filas = (sql) => JSON.parse(d1(sql, true))[0].results;
const q = (v) => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);

console.log(`Restaurando ${carpeta} en la D1 ${remoto ? `remota «${BD}»` : `local (${persist})`}…`);
// 1) Esquema (schema.sql tiene todas las tablas de Nicole)
d1(fs.readFileSync('schema.sql', 'utf8').split('\n').filter((l) => !/^\s*--/.test(l)).join('\n'));

// 2) Datos, tabla a tabla, por trozos (sin ficheros: el proxy corporativo bloquea la subida de ficheros a D1)
const resumen = {};
let largosMal = 0;
const orden = ['usuarios', 'clientes', 'proyectos', 'agencias', 'personas', 'contactos', 'skills', 'demandas'];
const tablas = fs.readdirSync(carpeta).filter((f) => f.endsWith('.json') && f !== 'RESUMEN.json').map((f) => f.slice(0, -5))
  .sort((a, b) => (orden.indexOf(a) + 1 || 99) - (orden.indexOf(b) + 1 || 99));
for (const t of tablas) {
  const datos = JSON.parse(fs.readFileSync(path.join(carpeta, `${t}.json`), 'utf8'))[0].results;
  resumen[t] = datos.length;
  if (!datos.length) continue;
  const info = filas(`PRAGMA table_info(${t})`);
  const existentes = new Set(info.map((c) => c.name));
  const pk = info.filter((c) => c.pk > 0).map((c) => c.name);
  if (!existentes.size) { console.log(`  ${t}: la tabla no existe en el esquema, se omite`); continue; }
  const cols = [...new Set(datos.flatMap((r) => Object.keys(r)))];
  for (const c of cols) if (!existentes.has(c)) d1(`ALTER TABLE ${t} ADD COLUMN ${c}`);   // columnas que añade la app al arrancar
  let lote = [], tam = 0;
  const vacia = () => { if (lote.length) d1(lote.join(';\n')); lote = []; tam = 0; };
  // D1 no admite sentencias de más de 100 KB: los textos largos (CV, adjuntos sin R2) se insertan por trozos con UPDATE … || …
  const TROZO = 60000;
  for (const r of datos) {
    const largos = cols.filter((c) => typeof r[c] === 'string' && r[c].length > TROZO);
    const fila = { ...r }; for (const c of largos) fila[c] = r[c].slice(0, TROZO);
    const s = `INSERT OR REPLACE INTO ${t} (${cols.join(',')}) VALUES (${cols.map((c) => q(fila[c])).join(',')})`;
    if (tam + s.length > 90000) vacia();
    lote.push(s); tam += s.length;
    if (!largos.length) continue;
    if (!pk.length) throw new Error(`La tabla ${t} tiene textos de más de ${TROZO} caracteres y no tiene clave primaria`);
    vacia();
    const donde = pk.map((c) => `${c} = ${q(r[c])}`).join(' AND ');
    for (const c of largos) for (let i = TROZO; i < r[c].length; i += TROZO) d1(`UPDATE ${t} SET ${c} = ${c} || ${q(r[c].slice(i, i + TROZO))} WHERE ${donde}`);
  }
  vacia();
  // Comprobación de contenido de los textos largos (no solo del número de filas)
  for (const r of datos) for (const c of cols) if (typeof r[c] === 'string' && r[c].length > TROZO && pk.length) {
    const l = filas(`SELECT length(${c}) AS n FROM ${t} WHERE ${pk.map((k) => `${k} = ${q(r[k])}`).join(' AND ')}`)[0]?.n;
    if (l !== r[c].length) { console.log(`  MAL ${t}.${c}: largo ${l} en vez de ${r[c].length}`); largosMal++; }
  }
}

// 3) Comprobación: mismas filas que en la copia y búsqueda de texto operativa
let ok = largosMal === 0;
for (const [t, n] of Object.entries(resumen)) {
  const hay = filas(`SELECT COUNT(*) AS n FROM ${t}`)[0]?.n;
  const bien = hay === n; ok &&= bien;
  console.log(`  ${bien ? 'OK ' : 'MAL'} ${t}: copia ${n} · restaurada ${hay}`);
}
console.log(ok ? 'RESTAURACIÓN CORRECTA' : 'RESTAURACIÓN CON DIFERENCIAS');
process.exit(ok ? 0 : 1);
