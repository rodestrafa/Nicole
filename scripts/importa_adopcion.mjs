// Genera functions/api/_adopcion_inicial.js a partir del HTML «dashboard_scoring_adopcion_IA» (const DATA = {...}).
// Uso: node scripts/importa_adopcion.mjs "<ruta al dashboard.html>"
// La API carga ese fichero una sola vez en una base de datos nueva (tabla adopcion); no se sobrescribe nada de lo que edite el equipo.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const entrada = process.argv[2];
if (!entrada) { console.error('Uso: node scripts/importa_adopcion.mjs "<dashboard.html>"'); process.exit(1); }
const html = readFileSync(entrada, 'utf8');

// Extrae el literal de «const DATA=» respetando cadenas y llaves anidadas
const ini = html.indexOf('const DATA=');
if (ini < 0) { console.error('No se encuentra «const DATA=» en el HTML'); process.exit(1); }
let i = html.indexOf('{', ini); const desde = i; let prof = 0; let enCadena = false; let escape = false;
for (; i < html.length; i++) {
  const c = html[i];
  if (enCadena) { if (escape) escape = false; else if (c === '\\') escape = true; else if (c === '"') enCadena = false; continue; }
  if (c === '"') enCadena = true;
  else if (c === '{' || c === '[') prof++;
  else if (c === '}' || c === ']') { prof--; if (prof === 0) break; }
}
const DATA = JSON.parse(html.slice(desde, i + 1));

// El dashboard trae el sector escrito de varias formas: se unifica
const SECTORES = [[/banca/i, 'Banca'], [/seguro/i, 'Seguros'], [/telco|telecom/i, 'Telco'], [/p[uú]blico/i, 'Sector público'], [/industria/i, 'Industria'], [/utilities/i, 'Utilities']];
const sector = (s) => (SECTORES.find(([re]) => re.test(s || '')) || [0, ''])[1];
const n = (v) => (Number.isFinite(v) ? v : null);

const clientes = DATA.clients.map((c) => ({
  cliente: c.name,
  sector: sector(c.sector),
  fichero: c.file,
  modificado: c.sourceModified,
  historico: c.adoption.map((r) => [r.month, n(r.identified), n(r.implemented), n(r.team), n(r.users)]),
  eficiencia: c.solutions.map((r) => [r.month, r.initiative, n(r.hoursWithout), n(r.hoursWith), n(r.artifacts), n(r.artifactsAI)]),
}));

const salida = `// Generado por scripts/importa_adopcion.mjs desde el dashboard de scoring de adopción de IA (datos a ${DATA.asOf}). No editar a mano.
// historico: [mes, iniciativas identificadas, implantadas, equipo, usuarios con IA] · eficiencia: [mes, iniciativa, horas sin IA, horas con IA, artefactos, artefactos con IA]
export const ADOPCION_INICIAL = ${JSON.stringify({ datosA: DATA.asOf, clientes })};
`;
const destino = fileURLToPath(new URL('../functions/api/_adopcion_inicial.js', import.meta.url));
writeFileSync(destino, salida);
console.log(`${clientes.length} clientes, ${clientes.reduce((a, c) => a + c.historico.length, 0)} registros de adopción, ${clientes.reduce((a, c) => a + c.eficiencia.length, 0)} de eficiencia → ${destino}`);
