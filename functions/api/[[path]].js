// API de Nicole: demanda de innovación (PoCs, implementaciones, demos…). Un único router para Cloudflare Pages Functions.
// Misma base que Charlize (login propio, sesiones, invitaciones, IA con Workers AI o Claude), con datos y base de datos propios.
import { CLIENTES, AGENCIAS, AGENCIAS_V15, STLC_RUNNER, DOMINIO_IA, EQUIPO, SECTORES, PAISES, REGLAS_PRIORIDAD, SKILLS_INICIALES, prioridadSugerida } from './_maestros.js';
import { validaDias, TIPO_PRIVADO, TIPO_GENERICO } from '../../public/js/ausencias.js';
import { proponeAsignaciones, lineasDePropuesta } from '../../public/js/asignacion.js';
import { normaliza as normalizaAdopcion, aplicaInforme } from '../../public/js/adopcion-datos.js';
import { ADOPCION_INICIAL } from './_adopcion_inicial.js';
import { planifica, resumenPlan } from '../../public/js/jira.js';
import { textoDocumento, MAX_DOCS } from './_documentos.js';

const APP_VERSION = '1.4.1';

// ---------- Catálogos ----------
const ROLES = ['admin', 'principal_director', 'director', 'architect', 'pm', 'builder'];
// New: la tiene el director, sin asignar · Assigned: asignada, pendiente de estimar · Planned: estimada y con fechas
// In progress: en marcha · Standby: aparcada, se retomará (no ocupa capacidad) · Done: terminada. Descartar = archivar.
const ESTADOS = ['new', 'assigned', 'planned', 'progress', 'standby', 'done', 'rejected'];
const TIPOS = ['poc', 'implementacion', 'investigacion', 'demo', 'ensenar_agencia', 'mejora', 'soporte', 'formacion', 'asesoria', 'charla', 'boletin'];
const PRIORIDADES = ['Crítica', 'Alta', 'Media', 'Baja'];
const CRITICIDADES = ['Alta', 'Media', 'Baja'];
const TIPOS_DOC = ['Presentación', 'Estimación', 'Diseño técnico', 'Alcance', 'Otro'];
const AREAS_CONTACTO = ['Manager', 'Sector', 'AS', 'Cliente', 'Otro'];
// Catalogue of tools built by the team: free-text sheet fields (all optional)
const CAMPOS_CATALOGO = ['categoria', 'madurez', 'resumen', 'utilidad', 'funcionamiento', 'aplicaciones', 'clientes_ok', 'clientes_ko', 'tecnologias_uso', 'ia_requerida', 'requisitos', 'enlace'];
const MADUREZ = ['concepto', 'construccion', 'beta', 'productiva'];

// Qué puede hacer cada rol (propuesta v1.0; se cambia aquí).
// - Todos crean requests y adjuntan ficheros.
// - Asignar (repartir líneas a personas y estimar cualquier línea): admin, directores y PM.
// - Cada persona asignada estima su línea y mueve el estado de las requests en las que trabaja.
// - Priorizar (cambiar la prioridad) y archivar/descartar: admin y directores. Borrar: admin.
// - Ver costes: admin, directores y PM. Las tarifas solo las ve y cambia el admin.
const PERMISOS = {
  editar: ['admin', 'principal_director', 'director', 'architect', 'pm'],
  asignar: ['admin', 'principal_director', 'director', 'pm'],
  priorizar: ['admin', 'principal_director', 'director'],
  costes: ['admin', 'principal_director', 'director', 'pm'],
  maestros: ['admin', 'principal_director', 'director', 'architect', 'pm'],
};
const puede = (rol, accion) => rol === 'admin' || (PERMISOS[accion] || []).includes(rol);

const DEM_CAMPOS = ['titulo', 'tipo', 'estado', 'prioridad', 'criticidad', 'cliente_id', 'proyecto_id', 'manager_id', 'pais', 'sponsor', 'descripcion', 'beneficio',
  'tecnologias', 'cuenta_cargo', 'importe', 'esfuerzo_estimado', 'fecha_solicitud', 'fecha_inicio', 'fecha_fin', 'notas', 'archivada'];
const NUMERICOS = new Set(['cliente_id', 'proyecto_id', 'manager_id', 'importe', 'esfuerzo_estimado', 'archivada']);
const FECHAS = new Set(['fecha_solicitud', 'fecha_inicio', 'fecha_fin']);

// Cabeceras de seguridad en todas las respuestas de la API (no se interpretan como otro tipo ni se guardan en caché)
const CABECERAS_SEG = { 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', 'referrer-policy': 'same-origin' };
const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...CABECERAS_SEG, ...extra } });
const err = (msg, status = 400) => json({ error: msg }, status);
const fechaOk = (f) => f == null || f === '' || /^\d{4}-\d{2}-\d{2}$/.test(String(f));
const txt = (v, max = 4000) => (v == null || v === '' ? null : String(v).trim().slice(0, max) || null);
// Ids numéricos de la URL: entero positivo o null (la ruta responde 400)
const idNum = (v) => (/^\d{1,15}$/.test(String(v ?? '')) ? Number(v) : null);
// Comparación de cadenas en tiempo constante (hashes de contraseña)
function igualSeguro(a, b) {
  const x = String(a), y = String(b);
  let r = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) r |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0);
  return r === 0;
}
// ¿Cambió un campo? Valores de la base de datos y del formulario pueden llegar como número o como texto ("5" y 5 son iguales)
const distinto = (a, b) => (a == null || b == null ? (a == null) !== (b == null) : String(a) !== String(b));

async function log(db, entidad, entidad_id, accion, detalle, usuario) {
  await db.prepare('INSERT INTO eventos (entidad, entidad_id, accion, detalle, usuario) VALUES (?,?,?,?,?)')
    .bind(entidad, String(entidad_id), accion, detalle ?? null, usuario).run();
}

// ---------- Esquema y maestros iniciales ----------
// Crea lo que falte al primer uso de cada instancia (nunca borra) y, si las tablas están vacías, carga clientes y agencias.
const ESQUEMA = `
CREATE TABLE IF NOT EXISTS usuarios (email TEXT PRIMARY KEY, usuario TEXT UNIQUE, nombre TEXT, rol TEXT NOT NULL DEFAULT 'builder', hash TEXT NOT NULL, salt TEXT NOT NULL,
  debe_cambiar INTEGER NOT NULL DEFAULT 1, intentos INTEGER NOT NULL DEFAULT 0, bloqueado_hasta TEXT, ultimo_acceso TEXT, preferencias TEXT, creado TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS sesiones (token TEXT PRIMARY KEY, email TEXT NOT NULL, expira TEXT NOT NULL, ultimo_uso TEXT);
CREATE TABLE IF NOT EXISTS limites (clave TEXT NOT NULL, ventana INTEGER NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (clave, ventana));
CREATE TABLE IF NOT EXISTS invitaciones (token TEXT PRIMARY KEY, rol TEXT NOT NULL DEFAULT 'builder', creado_por TEXT NOT NULL, creado TEXT NOT NULL DEFAULT (datetime('now')), expira TEXT NOT NULL, usado_por TEXT);
CREATE TABLE IF NOT EXISTS clientes (id INTEGER PRIMARY KEY AUTOINCREMENT, nombre TEXT NOT NULL, codigo TEXT, sector TEXT, client_family TEXT, pais TEXT, activo INTEGER NOT NULL DEFAULT 1,
  origen TEXT DEFAULT 'app', creado TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(nombre, codigo));
CREATE TABLE IF NOT EXISTS proyectos (id INTEGER PRIMARY KEY AUTOINCREMENT, cliente_id INTEGER NOT NULL, nombre TEXT NOT NULL, codigo TEXT, cuenta_cargo TEXT, activo INTEGER NOT NULL DEFAULT 1,
  creado TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(cliente_id, nombre));
CREATE TABLE IF NOT EXISTS agencias (id TEXT PRIMARY KEY, nombre TEXT NOT NULL, dominio TEXT, madurez TEXT, resumen TEXT, activo INTEGER NOT NULL DEFAULT 1, creado TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS personas (id INTEGER PRIMARY KEY AUTOINCREMENT, nombre TEXT NOT NULL, email TEXT, rol TEXT, funcion TEXT, tarifa_dia REAL, capacidad INTEGER NOT NULL DEFAULT 100, activo INTEGER NOT NULL DEFAULT 1,
  creado TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS contactos (id INTEGER PRIMARY KEY AUTOINCREMENT, nombre TEXT NOT NULL, email TEXT, area TEXT, es_manager INTEGER NOT NULL DEFAULT 0, activo INTEGER NOT NULL DEFAULT 1,
  creado TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS demandas (id INTEGER PRIMARY KEY AUTOINCREMENT, titulo TEXT NOT NULL, tipo TEXT NOT NULL DEFAULT 'poc', estado TEXT NOT NULL DEFAULT 'new', prioridad TEXT DEFAULT 'Media',
  criticidad TEXT, cliente_id INTEGER, proyecto_id INTEGER, manager_id INTEGER, pais TEXT, sponsor TEXT, descripcion TEXT, beneficio TEXT, tecnologias TEXT, cuenta_cargo TEXT, importe REAL,
  esfuerzo_estimado REAL, fecha_solicitud TEXT, fecha_inicio TEXT, fecha_fin TEXT, notas TEXT, archivada INTEGER NOT NULL DEFAULT 0, creado TEXT NOT NULL DEFAULT (datetime('now')),
  actualizado TEXT NOT NULL DEFAULT (datetime('now')), creado_por TEXT);
CREATE INDEX IF NOT EXISTS idx_dem_estado ON demandas(estado, archivada);
CREATE TABLE IF NOT EXISTS catalogo (id INTEGER PRIMARY KEY AUTOINCREMENT, nombre TEXT NOT NULL, categoria TEXT, madurez TEXT, resumen TEXT, utilidad TEXT, funcionamiento TEXT, aplicaciones TEXT, clientes_ok TEXT, clientes_ko TEXT, tecnologias_uso TEXT, ia_requerida TEXT, requisitos TEXT, enlace TEXT, creado TEXT NOT NULL DEFAULT (datetime('now')), actualizado TEXT NOT NULL DEFAULT (datetime('now')), creado_por TEXT);
CREATE TABLE IF NOT EXISTS adopcion (id INTEGER PRIMARY KEY AUTOINCREMENT, cliente TEXT NOT NULL COLLATE NOCASE UNIQUE, datos TEXT NOT NULL DEFAULT '{}', creado TEXT NOT NULL DEFAULT (datetime('now')), actualizado TEXT NOT NULL DEFAULT (datetime('now')), actualizado_por TEXT);
CREATE TABLE IF NOT EXISTS demanda_agencias (demanda_id INTEGER NOT NULL, agencia_id TEXT NOT NULL, PRIMARY KEY (demanda_id, agencia_id));
CREATE TABLE IF NOT EXISTS demanda_personas (id INTEGER PRIMARY KEY AUTOINCREMENT, demanda_id INTEGER NOT NULL, persona_id INTEGER NOT NULL, agencia_id TEXT, funcion TEXT,
  jornadas REAL, dedicacion INTEGER, inicio TEXT, fin TEXT, estimado INTEGER NOT NULL DEFAULT 0, creado TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_dp_dem ON demanda_personas(demanda_id);
CREATE TABLE IF NOT EXISTS avisos (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL, demanda_id INTEGER, texto TEXT NOT NULL, leido INTEGER NOT NULL DEFAULT 0,
  fecha TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_avisos ON avisos(email, leido);
CREATE TABLE IF NOT EXISTS demanda_contactos (demanda_id INTEGER NOT NULL, contacto_id INTEGER NOT NULL, tipo TEXT NOT NULL DEFAULT 'informar', PRIMARY KEY (demanda_id, contacto_id, tipo));
CREATE TABLE IF NOT EXISTS adjuntos (id INTEGER PRIMARY KEY AUTOINCREMENT, demanda_id INTEGER NOT NULL, nombre TEXT NOT NULL, tipo_doc TEXT, mime TEXT, tamano INTEGER, clave_r2 TEXT, datos TEXT,
  subido_por TEXT, fecha TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_adj_dem ON adjuntos(demanda_id);
CREATE TABLE IF NOT EXISTS eventos (id INTEGER PRIMARY KEY AUTOINCREMENT, entidad TEXT NOT NULL, entidad_id TEXT NOT NULL, accion TEXT NOT NULL, detalle TEXT, usuario TEXT,
  fecha TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_evt ON eventos(entidad, entidad_id);
CREATE TABLE IF NOT EXISTS ajustes (clave TEXT PRIMARY KEY, valor TEXT);
CREATE TABLE IF NOT EXISTS uso_ia (id INTEGER PRIMARY KEY AUTOINCREMENT, usuario TEXT NOT NULL, tipo TEXT NOT NULL, fecha TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS skills (id INTEGER PRIMARY KEY AUTOINCREMENT, nombre TEXT NOT NULL COLLATE NOCASE UNIQUE, activo INTEGER NOT NULL DEFAULT 1, creado TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS persona_skills (persona_id INTEGER NOT NULL, skill_id INTEGER NOT NULL, nivel INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (persona_id, skill_id));
CREATE TABLE IF NOT EXISTS demanda_skills (demanda_id INTEGER NOT NULL, skill_id INTEGER NOT NULL, PRIMARY KEY (demanda_id, skill_id));
CREATE TABLE IF NOT EXISTS ausencias (persona_id INTEGER NOT NULL, anio INTEGER NOT NULL, datos TEXT NOT NULL DEFAULT '{}', actualizado TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (persona_id, anio));`;

let esquemaOk = false;
async function ensureSchema(db) {
  if (esquemaOk) return;
  await db.batch(ESQUEMA.split(';').map((s) => s.trim()).filter(Boolean).map((s) => db.prepare(s)));
  // v1.4.1 (auditoría 10/12): caducidad por inactividad de la sesión (bases de datos creadas antes)
  const colsS = (await db.prepare('PRAGMA table_info(sesiones)').all()).results.map((c) => c.name);
  if (!colsS.includes('ultimo_uso')) await db.prepare('ALTER TABLE sesiones ADD COLUMN ultimo_uso TEXT').run();
  if (!(await db.prepare('SELECT 1 FROM clientes LIMIT 1').first())) {
    await db.batch(CLIENTES.map(([n, c, s, f, p]) => db.prepare(`INSERT OR IGNORE INTO clientes (nombre, codigo, sector, client_family, pais, origen) VALUES (?,?,?,?,?, 'budget')`).bind(n, c, s, f, p)));
  }
  if (!(await db.prepare('SELECT 1 FROM agencias LIMIT 1').first())) {
    await db.batch(AGENCIAS.map(([id, n, d, m, r]) => db.prepare('INSERT OR IGNORE INTO agencias (id, nombre, dominio, madurez, resumen) VALUES (?,?,?,?,?)').bind(id, n, d, m, r)));
  }
  // v1.5: new STLC Runner and AI groups for databases created before (one domain at a time, never touches existing rows)
  for (const dom of [STLC_RUNNER, DOMINIO_IA]) {
    if (!(await db.prepare('SELECT 1 FROM agencias WHERE dominio = ? LIMIT 1').bind(dom).first())) {
      await db.batch(AGENCIAS_V15.filter((a) => a[2] === dom).map(([id, n, d, mm, r]) => db.prepare('INSERT OR IGNORE INTO agencias (id, nombre, dominio, madurez, resumen) VALUES (?,?,?,?,?)').bind(id, n, d, mm, r)));
    }
  }
  // v1.5: Jira epic key of a request (import from Jira); unique when present
  const colsD = (await db.prepare('PRAGMA table_info(demandas)').all()).results.map((c) => c.name);
  if (!colsD.includes('jira_clave')) await db.prepare('ALTER TABLE demandas ADD COLUMN jira_clave TEXT').run();
  await db.prepare('CREATE UNIQUE INDEX IF NOT EXISTS idx_dem_jira ON demandas(jira_clave) WHERE jira_clave IS NOT NULL').run();
  // v1.5: adoption data of the clients already measured (scoring dashboard). Loaded once; later edits by the team are never overwritten
  if (!(await db.prepare("SELECT 1 FROM ajustes WHERE clave = 'adopcion_semilla'").first())) {
    await db.batch([...ADOPCION_INICIAL.clientes.map((c) => db.prepare("INSERT OR IGNORE INTO adopcion (cliente, datos, actualizado_por) VALUES (?, ?, 'import')").bind(c.cliente, JSON.stringify(normalizaAdopcion({
      sector: c.sector, fuente: { fichero: c.fichero, modificado: c.modificado },
      historico: c.historico.map(([mes, identificadas, implantadas, equipo, usuarios]) => ({ mes, identificadas, implantadas, equipo, usuarios })),
      eficiencia: c.eficiencia.map(([mes, iniciativa, horasSin, horasCon, artefactos, artefactosIA]) => ({ mes, iniciativa, horasSin, horasCon, artefactos, artefactosIA })),
    })))), db.prepare("INSERT OR IGNORE INTO ajustes (clave, valor) VALUES ('adopcion_semilla', ?)").bind(ADOPCION_INICIAL.datosA)]);
  }
  if (!(await db.prepare('SELECT 1 FROM personas LIMIT 1').first())) {
    // Sin UNIQUE en personas: el WHERE NOT EXISTS evita duplicar el equipo si dos peticiones arrancan a la vez
    await db.batch(EQUIPO.map(([n, r, f]) => db.prepare('INSERT INTO personas (nombre, rol, funcion) SELECT ?,?,? WHERE NOT EXISTS (SELECT 1 FROM personas WHERE nombre = ?)').bind(n, r, f, n)));
  }
  if (!(await db.prepare('SELECT 1 FROM skills LIMIT 1').first())) {
    await db.batch(SKILLS_INICIALES.map((n) => db.prepare('INSERT OR IGNORE INTO skills (nombre) VALUES (?)').bind(n)));
  }
  esquemaOk = true;
}

// ---------- Ajustes: tarifas por rol (€/día) y topes de la IA ----------
const AJUSTES_BASE = {
  ia_activa: 1, ia_usuario_dia: 20, ia_total_mes: 3000,
  ...Object.fromEntries(ROLES.map((r) => [`tarifa_${r}`, 0])),
};
async function leeAjustes(db) {
  const { results } = await db.prepare('SELECT clave, valor FROM ajustes').all();
  const out = { ...AJUSTES_BASE };
  for (const r of results) if (r.clave in AJUSTES_BASE) out[r.clave] = Number(r.valor) || 0;
  return out;
}
async function leeReglas(db) {
  const r = await db.prepare(`SELECT valor FROM ajustes WHERE clave = 'reglas_prioridad'`).first();
  try { const v = JSON.parse(r?.valor || 'null'); if (Array.isArray(v)) return v; } catch { /* reglas guardadas ilegibles: se usan las iniciales */ }
  return REGLAS_PRIORIDAD;
}
async function guardaAjustes(db, body, user) {
  if (Array.isArray(body.reglas_prioridad)) {
    const reglas = body.reglas_prioridad.filter((x) => x && ['cliente', 'family', 'sector', 'pais', 'fuera_espana'].includes(x.campo) && PRIORIDADES.includes(x.prioridad))
      .map((x) => ({ campo: x.campo, texto: String(x.texto || '').trim().slice(0, 80), prioridad: x.prioridad })).slice(0, 60);
    await db.prepare(`INSERT INTO ajustes (clave, valor) VALUES ('reglas_prioridad', ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor`).bind(JSON.stringify(reglas)).run();
    await log(db, 'ajustes', 'reglas_prioridad', 'editada', `${reglas.length} priority rules`, user);
  }
  const antes = await leeAjustes(db);
  for (const k of Object.keys(AJUSTES_BASE)) {
    if (!(k in body)) continue;
    const v = Math.round(Number(body[k]) * 100) / 100;
    if (!(v >= 0 && v <= 100000)) return err(`Invalid value for ${k}`);
    await db.prepare('INSERT INTO ajustes (clave, valor) VALUES (?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor').bind(k, String(v)).run();
    if (v !== antes[k]) await log(db, 'ajustes', k, 'editada', `${antes[k]} → ${v}`, user);
  }
  return json({ ...(await leeAjustes(db)), reglas_prioridad: await leeReglas(db) });
}

// ---------- Catálogos para la interfaz ----------
async function catalogos(db, rol) {
  const q = (s) => db.prepare(s).all().then((r) => r.results);
  const [clientes, proyectos, agencias, personas, contactos, tecs, skills, personaSkills] = await Promise.all([
    q('SELECT id, nombre, codigo, sector, client_family, pais, activo, origen FROM clientes ORDER BY sector, client_family, nombre'),
    q('SELECT id, cliente_id, nombre, codigo, cuenta_cargo, activo FROM proyectos ORDER BY nombre'),
    q('SELECT id, nombre, dominio, madurez, resumen, activo FROM agencias ORDER BY dominio, nombre'),
    q(`SELECT id, nombre, email, rol, funcion, ${rol === 'admin' ? 'tarifa_dia,' : ''} capacidad, activo FROM personas ORDER BY nombre`),
    q('SELECT id, nombre, email, area, es_manager, activo FROM contactos ORDER BY nombre'),
    q(`SELECT tecnologias FROM demandas WHERE tecnologias IS NOT NULL AND tecnologias <> ''`),
    q('SELECT id, nombre, activo FROM skills ORDER BY nombre'),
    q('SELECT persona_id, skill_id, nivel FROM persona_skills'),
  ]);
  const tecnologias = [...new Set(tecs.flatMap((r) => r.tecnologias.split(',').map((t) => t.trim()).filter(Boolean)))].sort((a, b) => a.localeCompare(b));
  const sectores = [...new Set([...SECTORES, ...clientes.map((c) => c.sector).filter(Boolean)])];
  const paises = [...new Set([...PAISES, ...clientes.map((c) => c.pais).filter(Boolean)])];
  return { clientes, proyectos, agencias, personas, contactos, tecnologias, sectores, paises, skills, persona_skills: personaSkills, reglas_prioridad: await leeReglas(db), roles: ROLES, estados: ESTADOS, tipos: TIPOS,
    prioridades: PRIORIDADES, criticidades: CRITICIDADES, tipos_doc: TIPOS_DOC, areas_contacto: AREAS_CONTACTO, madurez: MADUREZ };
}

// ---------- Demandas ----------
// Coste = Σ jornadas × tarifa (la de la persona o, si no tiene, la de su rol). Sin personas: esfuerzo estimado × tarifa media de los roles con tarifa.
function calculaCoste(d, personas, aj) {
  const tarifaRol = (r) => Number(aj[`tarifa_${r}`]) || 0;
  let total = 0, faltan = 0;
  const lineas = personas.map((p) => {
    const tarifa = Number(p.tarifa_dia) || tarifaRol(p.rol);
    const coste = p.jornadas && tarifa ? p.jornadas * tarifa : null;
    if (p.jornadas && !tarifa) faltan++;
    if (coste) total += coste;
    return { id: p.id, persona_id: p.persona_id, tarifa: tarifa || null, coste };
  });
  const jornadas = personas.reduce((s, p) => s + (Number(p.jornadas) || 0), 0);
  if (!jornadas && d.esfuerzo_estimado) {
    const tarifas = ROLES.map(tarifaRol).filter(Boolean);
    const media = tarifas.length ? tarifas.reduce((a, b) => a + b, 0) / tarifas.length : 0;
    if (media) total = d.esfuerzo_estimado * media; else faltan++;
    return { total: total || null, jornadas: d.esfuerzo_estimado, base: 'estimado', faltan_tarifas: faltan, lineas };
  }
  return { total: total || null, jornadas: jornadas || null, base: 'personas', faltan_tarifas: faltan, lineas };
}

const SQL_DEM = `SELECT d.*, c.nombre AS cliente, c.sector, c.client_family, c.pais AS cliente_pais, c.codigo AS cliente_codigo, p.nombre AS proyecto, m.nombre AS manager,
  COALESCE((SELECT u.usuario FROM usuarios u WHERE u.email = d.creado_por), d.creado_por) AS creado_por_usuario,
  (SELECT COUNT(*) FROM adjuntos a WHERE a.demanda_id = d.id) AS n_adjuntos
  FROM demandas d LEFT JOIN clientes c ON c.id = d.cliente_id LEFT JOIN proyectos p ON p.id = d.proyecto_id LEFT JOIN contactos m ON m.id = d.manager_id`;

async function relaciones(db, ids) {
  // Solo enteros: la lista va dentro del SQL (D1 limita los parámetros por consulta y aquí puede haber cientos de ids)
  const limpios = ids.filter(Number.isInteger);
  if (!limpios.length) return { ag: [], pe: [], co: [], sk: [] };
  const lista = limpios.join(',');
  const [ag, pe, co, sk] = await Promise.all([
    db.prepare(`SELECT demanda_id, agencia_id FROM demanda_agencias WHERE demanda_id IN (${lista})`).all(),
    db.prepare(`SELECT dp.*, pe.nombre, pe.email, pe.rol, pe.tarifa_dia, pe.capacidad FROM demanda_personas dp JOIN personas pe ON pe.id = dp.persona_id WHERE dp.demanda_id IN (${lista}) ORDER BY dp.id`).all(),
    db.prepare(`SELECT dc.demanda_id, dc.contacto_id, dc.tipo, c.nombre, c.area FROM demanda_contactos dc JOIN contactos c ON c.id = dc.contacto_id WHERE dc.demanda_id IN (${lista})`).all(),
    db.prepare(`SELECT demanda_id, skill_id FROM demanda_skills WHERE demanda_id IN (${lista})`).all(),
  ]);
  return { ag: ag.results, pe: pe.results, co: co.results, sk: sk.results };
}

function componeDemanda(d, rel, aj, verCostes) {
  const personas = rel.pe.filter((x) => x.demanda_id === d.id);
  const out = {
    ...d,
    pais_propio: d.pais || null,
    pais: d.pais || d.cliente_pais || null,
    agencias: rel.ag.filter((x) => x.demanda_id === d.id).map((x) => x.agencia_id),
    skills: rel.sk.filter((x) => x.demanda_id === d.id).map((x) => x.skill_id),
    personas: personas.map((p) => { const r = { ...p }; delete r.tarifa_dia; return r; }), // la tarifa no sale de la API
    informar: rel.co.filter((x) => x.demanda_id === d.id && x.tipo === 'informar').map((x) => ({ id: x.contacto_id, nombre: x.nombre, area: x.area })),
    otros: rel.co.filter((x) => x.demanda_id === d.id && x.tipo === 'otro').map((x) => ({ id: x.contacto_id, nombre: x.nombre, area: x.area })),
  };
  const coste = calculaCoste(d, personas, aj);
  out.jornadas = coste.jornadas;
  if (verCostes) out.coste = coste; else { delete out.importe; }
  return out;
}

async function listDemandas(db, url, rol) {
  const arch = url.searchParams.get('archivadas') === '1' ? 1 : 0;
  const { results } = await db.prepare(`${SQL_DEM} WHERE d.archivada = ? ORDER BY d.actualizado DESC`).bind(arch).all();
  const rel = await relaciones(db, results.map((d) => d.id));
  const aj = await leeAjustes(db);
  return json(results.map((d) => componeDemanda(d, rel, aj, puede(rol, 'costes'))));
}

async function getDemanda(db, id, rol) {
  const d = await db.prepare(`${SQL_DEM} WHERE d.id = ?`).bind(id).first();
  if (!d) return err('Demand not found', 404);
  const rel = await relaciones(db, [id]);
  const aj = await leeAjustes(db);
  const out = componeDemanda(d, rel, aj, puede(rol, 'costes'));
  out.adjuntos = (await db.prepare(`SELECT a.id, a.nombre, a.tipo_doc, a.mime, a.tamano, a.fecha, COALESCE(u.usuario, a.subido_por) AS subido_por
    FROM adjuntos a LEFT JOIN usuarios u ON u.email = a.subido_por WHERE a.demanda_id = ? ORDER BY a.fecha DESC`).bind(id).all()).results;
  out.eventos = filtraEventos((await db.prepare(`SELECT e.entidad, e.fecha, e.accion, e.detalle, COALESCE(u.usuario, e.usuario) AS usuario FROM eventos e LEFT JOIN usuarios u ON u.email = e.usuario
    WHERE e.entidad = 'demanda' AND e.entidad_id = ? ORDER BY e.fecha DESC, e.id DESC LIMIT 100`).bind(String(id)).all()).results, rol);
  return json(out);
}

const TEXTOS_LARGOS = new Set(['descripcion', 'notas', 'beneficio']);
// Normaliza un campo de la demanda: '' → null, números, fechas y longitud máxima. Devuelve { v } o { error }.
function campoDemanda(k, valor) {
  let v = valor === '' || valor === undefined ? null : valor;
  if (NUMERICOS.has(k) && v != null) {
    v = Number(v);
    if (!Number.isFinite(v)) return { error: `${k} must be a number` };
  }
  if (FECHAS.has(k) && !fechaOk(v)) return { error: `${k}: use the format YYYY-MM-DD` };
  if (typeof v === 'string') v = v.trim().slice(0, TEXTOS_LARGOS.has(k) ? 20000 : 500);
  return { v };
}
// Reglas de negocio sobre los campos ya normalizados; devuelve el mensaje de error o null
function errorDemanda(d) {
  if ('titulo' in d && !d.titulo) return 'The title is required';
  if ('tipo' in d && !TIPOS.includes(d.tipo)) return 'Unknown type';
  if ('estado' in d && !ESTADOS.includes(d.estado)) return 'Unknown status';
  if (d.prioridad && !PRIORIDADES.includes(d.prioridad)) return 'Unknown priority';
  if (d.criticidad && !CRITICIDADES.includes(d.criticidad)) return 'Unknown criticality';
  if (d.fecha_inicio && d.fecha_fin && d.fecha_fin < d.fecha_inicio) return 'The end date is before the start date';
  return null;
}
function limpiaDemanda(body) {
  const d = {};
  for (const k of DEM_CAMPOS) {
    if (!(k in body)) continue;
    const { v, error } = campoDemanda(k, body[k]);
    if (error) return { error };
    d[k] = v;
  }
  const error = errorDemanda(d);
  if (error) return { error };
  if (d.tecnologias) d.tecnologias = [...new Set(d.tecnologias.split(',').map((t) => t.trim()).filter(Boolean))].join(', ');
  return { d };
}

// ---------- Líneas: qué agencia o trabajo hace cada persona dentro de la request, con su estimación ----------
const num = (v, min = 0, max = 100000) => (v === '' || v == null ? null : Math.min(max, Math.max(min, Number(v))) || 0);
function limpiaLinea(p) {
  const l = { persona_id: Number(p.persona_id) || null, agencia_id: txt(p.agencia_id, 80), funcion: txt(p.funcion, 400), jornadas: num(p.jornadas),
    dedicacion: p.dedicacion === '' || p.dedicacion == null ? null : Math.round(num(p.dedicacion, 0, 100)), inicio: txt(p.inicio, 10), fin: txt(p.fin, 10) };
  if (!fechaOk(l.inicio) || !fechaOk(l.fin)) return { error: 'Line dates: use the format YYYY-MM-DD' };
  if (l.inicio && l.fin && l.fin < l.inicio) return { error: 'A line ends before it starts' };
  l.estimado = l.jornadas != null ? 1 : 0;
  return { l };
}
async function avisa(db, personaId, demandaId, texto, actor) {
  const p = await db.prepare('SELECT email FROM personas WHERE id = ?').bind(personaId).first();
  const email = p?.email ? String(p.email).toLowerCase() : null;
  if (!email || email === actor) return;
  await db.prepare('INSERT INTO avisos (email, demanda_id, texto) VALUES (?,?,?)').bind(email, demandaId, texto).run();
}
async function avisaEquipo(db, demandaId, texto, actor) {
  const { results } = await db.prepare(`SELECT DISTINCT lower(p.email) AS email FROM demanda_personas dp JOIN personas p ON p.id = dp.persona_id
    WHERE dp.demanda_id = ? AND p.email IS NOT NULL AND p.email <> ''`).bind(demandaId).all();
  const to = results.map((r) => r.email).filter((e) => e !== actor);
  if (to.length) await db.batch(to.map((e) => db.prepare('INSERT INTO avisos (email, demanda_id, texto) VALUES (?,?,?)').bind(e, demandaId, texto)));
}
async function guardaLineas(db, id, items, user, titulo) {
  const antes = (await db.prepare('SELECT * FROM demanda_personas WHERE demanda_id = ?').bind(id).all()).results;
  const cambios = [], quedan = new Set();
  for (const p of items) {
    const { l, error } = limpiaLinea(p);
    if (error) throw Object.assign(new Error(error), { status: 400 });
    if (!l.persona_id) continue;
    const prev = antes.find((x) => x.id === Number(p.id));
    if (prev) {
      quedan.add(prev.id);
      await db.prepare('UPDATE demanda_personas SET persona_id = ?, agencia_id = ?, funcion = ?, jornadas = ?, dedicacion = ?, inicio = ?, fin = ?, estimado = ? WHERE id = ?')
        .bind(l.persona_id, l.agencia_id, l.funcion, l.jornadas, l.dedicacion, l.inicio, l.fin, l.estimado, prev.id).run();
      if (prev.persona_id !== l.persona_id) await avisa(db, l.persona_id, id, `You have been assigned to “${titulo}”. Please estimate your part`, user);
    } else {
      const r = await db.prepare('INSERT INTO demanda_personas (demanda_id, persona_id, agencia_id, funcion, jornadas, dedicacion, inicio, fin, estimado) VALUES (?,?,?,?,?,?,?,?,?) RETURNING id')
        .bind(id, l.persona_id, l.agencia_id, l.funcion, l.jornadas, l.dedicacion, l.inicio, l.fin, l.estimado).first();
      quedan.add(r.id);
      const ag = l.agencia_id ? await db.prepare('SELECT nombre FROM agencias WHERE id = ?').bind(l.agencia_id).first() : null;
      await avisa(db, l.persona_id, id, `You have been assigned to “${titulo}”${ag ? ` (${ag.nombre})` : ''}. Please estimate your part`, user);
    }
  }
  const fuera = antes.filter((x) => !quedan.has(x.id));
  if (fuera.length) await db.batch(fuera.map((x) => db.prepare('DELETE FROM demanda_personas WHERE id = ?').bind(x.id)));
  const firma = (rs) => JSON.stringify(rs.map((x) => [x.persona_id, x.agencia_id, x.funcion, x.jornadas, x.inicio, x.fin]));
  const ahora = (await db.prepare('SELECT * FROM demanda_personas WHERE demanda_id = ? ORDER BY id').bind(id).all()).results;
  if (firma(antes.sort((a, b) => a.id - b.id)) !== firma(ahora)) cambios.push(`team: ${ahora.length} lines, ${ahora.reduce((s, x) => s + (x.jornadas || 0), 0)} days`);
  return cambios;
}
// Avance automático: New → Assigned al repartir líneas; Assigned → Planned cuando todas están estimadas
async function autoEstado(db, id, user) {
  const d = await db.prepare('SELECT estado, titulo FROM demandas WHERE id = ?').bind(id).first();
  const r = await db.prepare('SELECT COUNT(*) AS n, SUM(estimado) AS est FROM demanda_personas WHERE demanda_id = ?').bind(id).first();
  let nuevo = null;
  if (d.estado === 'new' && r.n > 0) nuevo = r.est >= r.n ? 'planned' : 'assigned';
  else if (d.estado === 'assigned' && r.n > 0 && r.est >= r.n) nuevo = 'planned';
  if (!nuevo) return;
  await db.prepare(`UPDATE demandas SET estado = ?, actualizado = datetime('now') WHERE id = ?`).bind(nuevo, id).run();
  await log(db, 'demanda', id, 'estado', `estado: ${d.estado} → ${nuevo} (automatic)`, user);
}
async function esAsignado(db, id, user) {
  return !!(await db.prepare(`SELECT 1 FROM demanda_personas dp JOIN personas p ON p.id = dp.persona_id WHERE dp.demanda_id = ? AND lower(p.email) = ?`).bind(id, user).first());
}
async function estimaLinea(db, lid, body, user, rol) {
  const prev = await db.prepare(`SELECT dp.*, lower(p.email) AS email, d.titulo FROM demanda_personas dp JOIN personas p ON p.id = dp.persona_id JOIN demandas d ON d.id = dp.demanda_id WHERE dp.id = ?`).bind(lid).first();
  if (!prev) return err('Line not found', 404);
  if (!puede(rol, 'asignar') && prev.email !== user) return err('You can only estimate your own lines', 403);
  const { l, error } = limpiaLinea({ ...prev, ...body, persona_id: prev.persona_id });
  if (error) return err(error);
  await db.prepare('UPDATE demanda_personas SET agencia_id = ?, funcion = ?, jornadas = ?, dedicacion = ?, inicio = ?, fin = ?, estimado = ? WHERE id = ?')
    .bind(l.agencia_id, l.funcion, l.jornadas, l.dedicacion, l.inicio, l.fin, l.estimado, lid).run();
  await db.prepare(`UPDATE demandas SET actualizado = datetime('now') WHERE id = ?`).bind(prev.demanda_id).run();
  await log(db, 'demanda', prev.demanda_id, 'estimacion', `${l.jornadas ?? '—'} days${l.inicio ? ` · ${l.inicio} → ${l.fin || '?'}` : ''}${l.agencia_id ? ` · ${l.agencia_id}` : ''}`, user);
  await autoEstado(db, prev.demanda_id, user);
  return json({ ok: true });
}

// Skills needed by the request (used by the automatic assignment). Returns the history text if they changed, else null.
async function guardaSkillsDemanda(db, id, lista, actual) {
  const ids = [...new Set(lista.map(Number).filter(Number.isInteger))].sort((a, b) => a - b);
  await db.batch([db.prepare('DELETE FROM demanda_skills WHERE demanda_id = ?').bind(id),
    ...ids.map((s) => db.prepare('INSERT OR IGNORE INTO demanda_skills (demanda_id, skill_id) SELECT ?, id FROM skills WHERE id = ?').bind(id, s))]);
  const antes = [...(actual?.skills || [])].sort((a, b) => a - b);
  if (actual && antes.join() === ids.join()) return null;
  const nombres = ids.length ? (await db.prepare(`SELECT nombre FROM skills WHERE id IN (${ids.join(',')}) ORDER BY nombre`).all()).results.map((x) => x.nombre) : [];
  return `skills needed: ${nombres.join(', ') || '—'}`;
}
// Relaciones que llegan en el mismo PUT/POST: agencias, skills, personas (estimación), personas a informar y otros contactos
async function guardaRelaciones(db, id, body, rol, actual, user, titulo) {
  const cambios = [];
  if (Array.isArray(body.agencias)) {
    const ids = [...new Set(body.agencias.map(String))];
    await db.batch([db.prepare('DELETE FROM demanda_agencias WHERE demanda_id = ?').bind(id),
      ...ids.map((a) => db.prepare('INSERT OR IGNORE INTO demanda_agencias (demanda_id, agencia_id) SELECT ?, id FROM agencias WHERE id = ?').bind(id, a))]);
    if (!actual || actual.agencias.join() !== ids.join()) cambios.push(`agencies: ${ids.join(', ') || '—'}`);
  }
  if (Array.isArray(body.skills)) {
    const c = await guardaSkillsDemanda(db, id, body.skills, actual);
    if (c) cambios.push(c);
  }
  if (Array.isArray(body.personas)) {
    if (actual && !puede(rol, 'asignar')) return { error: 'Only the admin, directors and PMs can assign people. Estimate your own line from it' };
    const r = await guardaLineas(db, id, body.personas, user, titulo);
    cambios.push(...r);
  }
  for (const tipo of ['informar', 'otros']) {
    if (!Array.isArray(body[tipo])) continue;
    const t = tipo === 'otros' ? 'otro' : 'informar';
    const ids = [...new Set(body[tipo].map(Number).filter(Boolean))];
    await db.batch([db.prepare('DELETE FROM demanda_contactos WHERE demanda_id = ? AND tipo = ?').bind(id, t),
      ...ids.map((c) => db.prepare('INSERT OR IGNORE INTO demanda_contactos (demanda_id, contacto_id, tipo) VALUES (?,?,?)').bind(id, c, t))]);
  }
  return { cambios };
}

// Cliente y proyecto escritos a mano o detectados por la IA que no estaban en las listas: se dan de alta al crear la request
// y quedan guardados para siempre. Si ya existe uno con el mismo nombre (sin distinguir mayúsculas ni acentos), se usa ese.
const mismoNombre = (a, b) => String(a || '').trim().toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  === String(b || '').trim().toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
async function buscaOCrea(db, { tabla, candidatos, nombre, insert, valores, user }) {
  const ya = candidatos.find((x) => mismoNombre(x.nombre, nombre));
  if (ya) return ya.id;
  const r = await db.prepare(insert).bind(...valores).first();
  await log(db, tabla.replace(/s$/, ''), r.id, 'creada', `${nombre} (from a new request)`, user);
  return r.id;
}
async function altasDesdeDemanda(db, d, body, user) {
  const cn = body.cliente_nuevo && typeof body.cliente_nuevo === 'object' ? body.cliente_nuevo : null;
  const nombreCli = txt(cn?.nombre, 200);
  if (!d.cliente_id && nombreCli) {
    d.cliente_id = await buscaOCrea(db, { tabla: 'clientes', nombre: nombreCli, user,
      candidatos: (await db.prepare('SELECT id, nombre FROM clientes').all()).results,
      insert: `INSERT INTO clientes (nombre, sector, client_family, pais, origen) VALUES (?,?,?,?, 'app') RETURNING id`,
      valores: [nombreCli, txt(cn.sector, 200), txt(cn.client_family, 200), txt(cn.pais, 100)] });
  }
  const nombrePro = txt(body.proyecto_nuevo, 200);
  if (d.cliente_id && !d.proyecto_id && nombrePro) {
    d.proyecto_id = await buscaOCrea(db, { tabla: 'proyectos', nombre: nombrePro, user,
      candidatos: (await db.prepare('SELECT id, nombre FROM proyectos WHERE cliente_id = ?').bind(d.cliente_id).all()).results,
      insert: 'INSERT INTO proyectos (cliente_id, nombre) VALUES (?,?) RETURNING id', valores: [d.cliente_id, nombrePro] });
  }
}
async function createDemanda(db, body, user, rol) {
  const { d, error } = limpiaDemanda({ estado: 'new', tipo: 'poc', ...body });
  if (error) return err(error);
  if (!d.titulo) return err('The title is required');
  await altasDesdeDemanda(db, d, body, user);
  if (!['new', 'assigned'].includes(d.estado) && !puede(rol, 'editar')) d.estado = 'new';
  if (!d.prioridad) {
    const c = d.cliente_id ? await db.prepare('SELECT * FROM clientes WHERE id = ?').bind(d.cliente_id).first() : null;
    d.prioridad = prioridadSugerida(c, d.pais, await leeReglas(db)) || 'Media';
  }
  if (!d.fecha_solicitud) d.fecha_solicitud = new Date().toISOString().slice(0, 10);
  delete d.archivada;
  const cols = Object.keys(d);
  const r = await db.prepare(`INSERT INTO demandas (${cols.join(', ')}, creado_por) VALUES (${cols.map(() => '?').join(', ')}, ?) RETURNING id`)
    .bind(...cols.map((c) => d[c]), user).first();
  await log(db, 'demanda', r.id, 'creada', `“${d.titulo}”${body.origen_ia ? ' · from audio/notes with AI' : ''}${body.origen_api ? ' · via API' : ''}`, user);
  const rel = await guardaRelaciones(db, r.id, body, rol, null, user, d.titulo);
  await autoEstado(db, r.id, user);
  return json({ id: r.id, aviso: rel.error || null }, 201);
}

// Permisos de una edición, comprobados antes de escribir nada (un 403 no deja cambios a medias). Devuelve el mensaje o null.
function errorPermisoEdicion(d, body, antes, rol) {
  if ('prioridad' in d && (d.prioridad ?? null) !== (antes.prioridad ?? null) && !puede(rol, 'priorizar')) return 'Only the admin and directors can change the priority';
  if ('archivada' in d && Number(d.archivada) !== antes.archivada && !puede(rol, 'priorizar')) return 'Only the admin and directors can discard or archive requests';
  if (Array.isArray(body.personas) && !puede(rol, 'asignar')) return 'Only the admin, directors and PMs can assign people. Estimate your own line from it';
  return null;
}
async function updateDemanda(db, id, body, user, rol) {
  const antes = await db.prepare('SELECT * FROM demandas WHERE id = ?').bind(id).first();
  if (!antes) return err('Demand not found', 404);
  if (!puede(rol, 'editar') && !(await esAsignado(db, id, user))) return err('You can only edit the requests you work on', 403);
  const { d, error } = limpiaDemanda(body);
  if (error) return err(error);
  const sinPermiso = errorPermisoEdicion(d, body, antes, rol);
  if (sinPermiso) return err(sinPermiso, 403);
  if (!puede(rol, 'costes')) delete d.importe;
  const cambios = Object.entries(d).filter(([k, v]) => distinto(antes[k], v))
    .map(([k, v]) => (TEXTOS_LARGOS.has(k) ? `${k} edited` : `${k}: ${antes[k] ?? '—'} → ${v ?? '—'}`));
  if (cambios.length) {
    const cols = Object.keys(d);
    await db.prepare(`UPDATE demandas SET ${cols.map((c) => `${c} = ?`).join(', ')}, actualizado = datetime('now') WHERE id = ?`).bind(...cols.map((c) => d[c]), id).run();
  }
  const actual = {
    agencias: (await db.prepare('SELECT agencia_id FROM demanda_agencias WHERE demanda_id = ? ORDER BY rowid').bind(id).all()).results.map((x) => x.agencia_id),
    skills: (await db.prepare('SELECT skill_id FROM demanda_skills WHERE demanda_id = ?').bind(id).all()).results.map((x) => x.skill_id),
  };
  const rel = await guardaRelaciones(db, id, body, rol, actual, user, d.titulo || antes.titulo);
  if (rel.error) return err(rel.error, 403);
  await registraEdicion(db, id, d, antes, cambios, rel.cambios, user);
  return json({ ok: true });
}
// Historial y avisos tras editar: un evento con todos los cambios; si cambia el estado se avisa al equipo, si no se recalcula
async function registraEdicion(db, id, d, antes, cambios, cambiosRel, user) {
  const todo = [...cambios, ...cambiosRel];
  const cambiaEstado = 'estado' in d && d.estado !== antes.estado;
  if (todo.length) {
    if (!cambios.length) await db.prepare(`UPDATE demandas SET actualizado = datetime('now') WHERE id = ?`).bind(id).run();
    await log(db, 'demanda', id, cambiaEstado ? 'estado' : 'editada', todo.join('; '), user);
  }
  if (cambiaEstado) await avisaEquipo(db, id, `“${d.titulo || antes.titulo}” moved to ${d.estado}`, user);
  else await autoEstado(db, id, user);
}

// ---------- Adjuntos ----------
const MAX_R2 = 25 * 1024 * 1024;
const MAX_D1 = 1.5 * 1024 * 1024;
async function subeAdjunto(db, env, id, body, user) {
  if (!(await db.prepare('SELECT 1 FROM demandas WHERE id = ?').bind(id).first())) return err('Demand not found', 404);
  const nombre = txt(body.nombre, 200);
  const b64 = String(body.datos || '').replace(/^data:[^,]*,/, '');
  if (!nombre || !b64) return err('No file received');
  const tamano = Math.floor(b64.length * 3 / 4);
  const tipo_doc = TIPOS_DOC.includes(body.tipo_doc) ? body.tipo_doc : 'Otro';
  const mime = txt(body.mime, 120) || 'application/octet-stream';
  let clave = null, datos = null;
  if (env.ADJUNTOS) {
    if (tamano > MAX_R2) return err('File too large: up to 25 MB');
    clave = `demandas/${id}/${Date.now()}-${nombre.replace(/[^\w.\- ]+/g, '_')}`;
    const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    await env.ADJUNTOS.put(clave, bin, { httpMetadata: { contentType: mime } });
  } else {
    if (tamano > MAX_D1) return err('File too large: without file storage (R2) the limit is 1.5 MB. Ask the admin to enable R2');
    datos = b64;
  }
  const r = await db.prepare('INSERT INTO adjuntos (demanda_id, nombre, tipo_doc, mime, tamano, clave_r2, datos, subido_por) VALUES (?,?,?,?,?,?,?,?) RETURNING id')
    .bind(id, nombre, tipo_doc, mime, tamano, clave, datos, user).first();
  await db.prepare(`UPDATE demandas SET actualizado = datetime('now') WHERE id = ?`).bind(id).run();
  await log(db, 'demanda', id, 'adjunto', `${tipo_doc}: ${nombre}`, user);
  return json({ id: r.id }, 201);
}
async function bajaAdjunto(db, env, id) {
  const a = await db.prepare('SELECT * FROM adjuntos WHERE id = ?').bind(id).first();
  if (!a) return err('File not found', 404);
  let cuerpo;
  if (a.clave_r2) {
    if (!env.ADJUNTOS) return err('File storage (R2) is not connected', 503);
    const o = await env.ADJUNTOS.get(a.clave_r2);
    if (!o) return err('File not found in storage', 404);
    cuerpo = o.body;
  } else cuerpo = Uint8Array.from(atob(a.datos || ''), (c) => c.charCodeAt(0));
  // Siempre como descarga y sin que el navegador reinterprete el tipo (el mime lo envía quien sube el fichero)
  return new Response(cuerpo, { headers: { ...CABECERAS_SEG, 'content-type': a.mime || 'application/octet-stream',
    'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(a.nombre)}`, 'content-security-policy': "default-src 'none'; sandbox" } });
}
// Borra quien lo subió, quien puede editar requests (admin, directores, architect, PM) o una persona asignada a la request
async function borraAdjunto(db, env, id, user, rol) {
  const a = await db.prepare('SELECT * FROM adjuntos WHERE id = ?').bind(id).first();
  if (!a) return err('File not found', 404);
  if (a.subido_por !== user && !puede(rol, 'editar') && !(await esAsignado(db, a.demanda_id, user))) return err('You can only delete files you uploaded or from requests you work on', 403);
  if (a.clave_r2 && env.ADJUNTOS) await env.ADJUNTOS.delete(a.clave_r2);
  await db.prepare('DELETE FROM adjuntos WHERE id = ?').bind(id).run();
  await log(db, 'demanda', a.demanda_id, 'adjunto', `Deleted: ${a.nombre}`, user);
  return json({ ok: true });
}

// ---------- Catalogue of tools built by the team (own table, independent from the agencies list) ----------
const ficha = (b) => {
  const v = {};
  for (const c of CAMPOS_CATALOGO) if (c in b) v[c] = typeof b[c] === 'string' && b[c].trim() ? b[c].trim().slice(0, 4000) : null;
  return v;
};
async function rutaCatalogo({ db, m, id, body, user, rol }) {
  if (m === 'GET') {
    const cols = `id, nombre, ${CAMPOS_CATALOGO.join(', ')}, creado, actualizado`;
    return json((await db.prepare(`SELECT ${cols} FROM catalogo ORDER BY nombre COLLATE NOCASE`).all()).results);
  }
  if (!puede(rol, 'maestros')) return err('You do not have permission to change the catalogue', 403);
  const nombre = typeof body.nombre === 'string' ? body.nombre.trim().slice(0, 200) : '';
  const v = ficha(body);
  if (v.madurez && !MADUREZ.includes(v.madurez)) return err('Unknown maturity');
  if (v.enlace && !/^https?:\/\//i.test(v.enlace)) return err('The link must start with http:// or https://');
  if (m === 'POST') {
    if (!nombre) return err('The name is required');
    const cols = ['nombre', ...Object.keys(v), 'creado_por'];
    const r = await db.prepare(`INSERT INTO catalogo (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')}) RETURNING id`).bind(nombre, ...Object.values(v), user).first();
    await log(db, 'catalogo', r.id, 'creada', nombre, user);
    return json({ id: r.id }, 201);
  }
  if (!Number.isInteger(Number(id))) return err('Route not found', 404);
  if (m === 'PUT') {
    if ('nombre' in body && !nombre) return err('The name is required');
    const cols = [...('nombre' in body ? ['nombre'] : []), ...Object.keys(v)];
    if (cols.length) {
      const vals = cols.map((c) => (c === 'nombre' ? nombre : v[c]));
      const r = await db.prepare(`UPDATE catalogo SET ${cols.map((c) => `${c} = ?`).join(', ')}, actualizado = datetime('now') WHERE id = ?`).bind(...vals, Number(id)).run();
      if (!r.meta?.changes) return err('Tool not found', 404);
      await log(db, 'catalogo', id, 'editada', cols.join(', '), user);
    }
    return json({ ok: true });
  }
  if (m === 'DELETE') {
    await db.prepare('DELETE FROM catalogo WHERE id = ?').bind(Number(id)).run();
    await log(db, 'catalogo', id, 'borrada', '', user);
    return json({ ok: true });
  }
}

// ---------- Import of Jira epics as requests: POST {filas, tipo, aplicar}. Without «aplicar» it only returns the plan (preview) ----------
const CLAVE_JIRA = /^[A-Z][A-Z0-9_]*-\d+$/;
function filasJira(lista) {
  return (Array.isArray(lista) ? lista : []).slice(0, 500).map((f) => ({
    clave: String(f?.clave ?? '').trim().toUpperCase(), resumen: txt(f?.resumen, 300) || '', asignado: txt(f?.asignado, 80) || '', prioridad: txt(f?.prioridad, 40) || '',
    resolucion: txt(f?.resolucion, 80) || '', creada: fechaOk(f?.creada) ? (f?.creada || '') : '', horas: Number(f?.horas) || 0, estado: txt(f?.estado, 80) || '',
  })).filter((f) => CLAVE_JIRA.test(f.clave));
}
async function rutaJira({ db, m, body, user, rol }) {
  if (m !== 'POST') return;
  if (!puede(rol, 'editar')) return err('Only the admin, directors, architects and PMs can import from Jira', 403);
  const filas = filasJira(body.filas);
  if (!filas.length) return err('There are no epics to import');
  const tipo = TIPOS.includes(body.tipo) ? body.tipo : 'implementacion';
  const existentes = (await db.prepare('SELECT id, titulo, estado, jira_clave FROM demandas').all()).results;
  const plan = planifica(filas, existentes);
  if (!body.aplicar) return json({ plan, resumen: resumenPlan(plan) });
  const hoy = new Date().toISOString().slice(0, 10);
  const evento = (clave, id, accion, detalle) => (id != null
    ? db.prepare('INSERT INTO eventos (entidad, entidad_id, accion, detalle, usuario) VALUES (?,?,?,?,?)').bind('demanda', String(id), accion, detalle, user)
    : db.prepare('INSERT INTO eventos (entidad, entidad_id, accion, detalle, usuario) SELECT ?, CAST(id AS TEXT), ?, ?, ? FROM demandas WHERE jira_clave = ?').bind('demanda', accion, detalle, user, clave));
  const sentencias = [];
  for (const p of plan) {
    const f = filas.find((x) => x.clave === p.clave);
    if (p.accion === 'crear') {
      const notas = `Imported from Jira ${f.clave}.${f.asignado ? ` Assignee: ${f.asignado}.` : ''}${f.horas ? ` Hours logged: ${f.horas}.` : ''}`;
      sentencias.push(db.prepare('INSERT INTO demandas (titulo, tipo, estado, prioridad, fecha_solicitud, notas, jira_clave, creado_por) VALUES (?,?,?,?,?,?,?,?)')
        .bind(f.resumen, tipo, ESTADOS.includes(p.estadoNuevo) ? p.estadoNuevo : 'new', PRIORIDADES.includes(p.prioridad) ? p.prioridad : 'Media', f.creada || hoy, notas, f.clave, user),
      evento(f.clave, null, 'creada', `“${f.resumen}” · from Jira ${f.clave}`));
    } else if (p.accion === 'actualizar') {
      sentencias.push(db.prepare("UPDATE demandas SET estado = ?, jira_clave = COALESCE(jira_clave, ?), actualizado = datetime('now') WHERE id = ?").bind(p.estadoNuevo, f.clave, p.id),
        evento(f.clave, p.id, 'estado', `estado: ${p.estadoActual} → ${p.estadoNuevo} (Jira ${f.clave}: ${f.estado})`),
        db.prepare(`INSERT INTO avisos (email, demanda_id, texto) SELECT DISTINCT lower(p.email), dp.demanda_id, ? FROM demanda_personas dp JOIN personas p ON p.id = dp.persona_id
          WHERE dp.demanda_id = ? AND p.email IS NOT NULL AND p.email <> '' AND lower(p.email) <> ?`).bind(`“${p.titulo}” moved to ${p.estadoNuevo} (Jira)`, p.id, String(user).toLowerCase()));
    } else if (p.accion === 'vincular') {
      sentencias.push(db.prepare('UPDATE demandas SET jira_clave = ? WHERE id = ? AND jira_clave IS NULL').bind(f.clave, p.id), evento(f.clave, p.id, 'editada', `Jira key ${f.clave} linked`));
    }
  }
  try {
    for (let i = 0; i < sentencias.length; i += 40) await db.batch(sentencias.slice(i, i + 40));
  } catch (e) {
    if (/UNIQUE/.test(e.message)) return err('Someone imported the same epics at the same time. Review the requests and try again', 409);
    throw e;
  }
  return json({ plan, resumen: resumenPlan(plan), aplicado: true });
}

// ---------- Adoption: one tab per client (slides built from this data). Any employee can fill it in; deleting needs the lists permission ----------
const filaAdopcion = (r) => {
  let datos = {};
  try { datos = JSON.parse(r.datos); } catch { /* datos corruptos: se muestran los valores por defecto */ }
  return { id: r.id, cliente: r.cliente, datos: normalizaAdopcion(datos), actualizado: r.actualizado, actualizado_por: r.actualizado_por };
};
// Monthly report: merged into the stored data on the server, so two people reporting different months or projects do not overwrite each other
async function informeMensual(db, id, informe, user) {
  for (let intento = 0; intento < 3; intento++) {
    const fila = await db.prepare('SELECT datos, actualizado FROM adopcion WHERE id = ?').bind(Number(id)).first();
    if (!fila) return err('Client not found', 404);
    let actual = {};
    try { actual = JSON.parse(fila.datos); } catch { /* datos corruptos: se parte de cero */ }
    const r = aplicaInforme(actual, informe);
    if (r.error) return err(r.error);
    const guardado = await db.prepare("UPDATE adopcion SET datos = ?, actualizado = datetime('now'), actualizado_por = ? WHERE id = ? AND actualizado = ?")
      .bind(JSON.stringify(r.datos), user, Number(id), fila.actualizado).run();
    if (guardado.meta?.changes) {
      await log(db, 'adopcion', id, 'informe mensual', `${informe?.mes || ''}${informe?.proyecto ? ` · ${String(informe.proyecto).slice(0, 80)}` : ''}`, user);
      return json({ ok: true });
    }
  }
  return err('Someone else saved this client at the same time. Try again', 409);
}
async function rutaAdopcion({ db, m, id, sub, body, user, rol }) {
  if (m === 'POST' && sub === 'informe') return Number.isInteger(Number(id)) ? informeMensual(db, id, body.informe, user) : err('Route not found', 404);
  if (m === 'GET') return json((await db.prepare('SELECT id, cliente, datos, actualizado, actualizado_por FROM adopcion ORDER BY cliente COLLATE NOCASE').all()).results.map(filaAdopcion));
  const cliente = typeof body.cliente === 'string' ? body.cliente.trim().slice(0, 120) : '';
  const datos = 'datos' in body ? JSON.stringify(normalizaAdopcion(body.datos)) : null;
  if (m === 'POST') {
    if (!cliente) return err('The client name is required');
    try {
      const r = await db.prepare('INSERT INTO adopcion (cliente, datos, actualizado_por) VALUES (?, ?, ?) RETURNING id').bind(cliente, datos ?? JSON.stringify(normalizaAdopcion({})), user).first();
      await log(db, 'adopcion', r.id, 'creada', cliente, user);
      return json({ id: r.id }, 201);
    } catch (e) {
      if (/UNIQUE/.test(e.message)) return err('That client already has a tab', 409);
      throw e;
    }
  }
  if (!Number.isInteger(Number(id))) return err('Route not found', 404);
  if (m === 'PUT') {
    if ('cliente' in body && !cliente) return err('The client name is required');
    try {
      const r = await db.prepare(`UPDATE adopcion SET ${cliente ? 'cliente = ?, ' : ''}${datos != null ? 'datos = ?, ' : ''}actualizado = datetime('now'), actualizado_por = ? WHERE id = ?`)
        .bind(...(cliente ? [cliente] : []), ...(datos != null ? [datos] : []), user, Number(id)).run();
      if (!r.meta?.changes) return err('Client not found', 404);
    } catch (e) {
      if (/UNIQUE/.test(e.message)) return err('That client already has a tab', 409);
      throw e;
    }
    await log(db, 'adopcion', id, 'editada', cliente ? `${cliente}` : 'data', user);
    return json({ ok: true });
  }
  if (m === 'DELETE') {
    if (!puede(rol, 'maestros')) return err('You do not have permission to delete a client tab', 403);
    await db.prepare('DELETE FROM adopcion WHERE id = ?').bind(Number(id)).run();
    await log(db, 'adopcion', id, 'borrada', '', user);
    return json({ ok: true });
  }
}

// ---------- Maestros: clientes, proyectos, agencias, personas, contactos ----------
const MAESTROS = {
  clientes: { campos: ['nombre', 'codigo', 'sector', 'client_family', 'pais', 'activo'], req: 'nombre', permiso: 'maestros' },
  proyectos: { campos: ['cliente_id', 'nombre', 'codigo', 'cuenta_cargo', 'activo'], req: 'nombre', permiso: 'maestros' },
  contactos: { campos: ['nombre', 'email', 'area', 'es_manager', 'activo'], req: 'nombre', permiso: 'maestros' },
  personas: { campos: ['nombre', 'email', 'rol', 'funcion', 'tarifa_dia', 'capacidad', 'activo'], req: 'nombre', permiso: 'admin' },
  agencias: { campos: ['id', 'nombre', 'dominio', 'madurez', 'resumen', 'activo'], req: 'nombre', permiso: 'admin' },
  skills: { campos: ['nombre', 'activo'], req: 'nombre', permiso: 'admin' },
};
// Valores del cuerpo limitados a los campos de la lista: '' → null y textos recortados
function valoresMaestro(def, body) {
  const v = {};
  for (const c of def.campos) {
    if (!(c in body)) continue;
    const x = body[c];
    v[c] = x === '' ? null : typeof x === 'string' ? x.trim().slice(0, 2000) : x;
  }
  if (v.email) v.email = String(v.email).toLowerCase();
  return v;
}
const slug = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
function errorMaestro(res, v) {
  if (res === 'personas' && v.rol && !ROLES.includes(v.rol)) return 'Unknown role';
  if (res === 'agencias' && v.madurez && !MADUREZ.includes(v.madurez)) return 'Unknown maturity';
  return null;
}
async function creaMaestro(db, res, def, v, user) {
  if (res === 'proyectos' && !(await db.prepare('SELECT 1 FROM clientes WHERE id = ?').bind(Number(v.cliente_id)).first())) return err('Choose the client first');
  if (res === 'agencias') v.id = slug(v.id || v.nombre);
  if (!v[def.req]) return err('The name is required');
  if (res === 'clientes') v.origen = 'app';
  const cols = Object.keys(v);
  try {
    const r = await db.prepare(`INSERT INTO ${res} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')}) RETURNING id`).bind(...cols.map((c) => v[c])).first();
    await log(db, res.replace(/s$/, ''), r.id, 'creada', v.nombre, user);
    return json({ id: r.id }, 201);
  } catch (e) {
    if (/UNIQUE/.test(e.message)) return err('It already exists', 409);
    console.error('maestro', res, e);
    return err('The record could not be saved', 409);
  }
}
async function editaMaestro(db, res, id, v, user) {
  delete v.id;
  if (res === 'proyectos') delete v.cliente_id;
  const cols = Object.keys(v);
  if (!cols.length) return json({ ok: true });
  if ('nombre' in v && !v.nombre) return err('The name is required');
  await db.prepare(`UPDATE ${res} SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).bind(...cols.map((c) => v[c]), res === 'agencias' ? id : Number(id)).run();
  await log(db, res.replace(/s$/, ''), id, 'editada', cols.map((c) => `${c}: ${c === 'tarifa_dia' ? '***' : v[c] ?? '—'}`).join('; '), user);
  return json({ ok: true });
}
// res siempre es una clave de MAESTROS (tabla y columnas en lista blanca), nunca texto del usuario
async function maestro(db, res, m, id, body, user, rol) {
  const def = MAESTROS[res];
  if (def.permiso === 'admin' ? rol !== 'admin' : !puede(rol, def.permiso)) return err('You do not have permission to change this list', 403);
  const v = valoresMaestro(def, body);
  const error = errorMaestro(res, v);
  if (error) return err(error);
  if (m === 'POST') return creaMaestro(db, res, def, v, user);
  if (m === 'PUT' && id) return editaMaestro(db, res, id, v, user);
  return err('Route not found', 404);
}

// ---------- IA: audio a texto (Whisper en Workers AI) y texto a demanda ----------
// Sin clave de Anthropic se usa un modelo abierto de Workers AI (gratis dentro del cupo diario de Cloudflare).
const MODELO_IA = 'claude-haiku-5-5';
const MODELO_CF = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const proveedorIA = (env) => (env.ANTHROPIC_API_KEY ? 'claude' : env.AI ? 'cloudflare' : null);
async function workersIA(env, { system, content, schema, max_tokens }) {
  const opts = { messages: [{ role: 'system', content: system }, { role: 'user', content }], max_tokens: Math.min(max_tokens, 8000), temperature: 0.2 };
  if (schema) opts.response_format = { type: 'json_schema', json_schema: schema };
  let r;
  try { r = await env.AI.run(MODELO_CF, opts); } catch (x0) {
    let x = x0;
    if (opts.response_format && !/limit|quota|neuron|429/i.test(x0.message)) { delete opts.response_format; try { r = await env.AI.run(MODELO_CF, opts); x = null; } catch (x1) { x = x1; } }
    if (x) { const e = new Error(/limit|quota|neuron|429/i.test(x.message) ? 'Today\'s free AI allowance in Cloudflare is used up. Try again tomorrow' : `AI error: ${x.message}`); e.status = 502; throw e; }
  }
  const out = r?.response;
  if (out == null) { const e = new Error('The AI returned no answer'); e.status = 502; throw e; }
  return typeof out === 'string' ? out : JSON.stringify(out);
}
async function llamaIA(env, { system, content, schema, max_tokens = 3000 }) {
  if (!env.ANTHROPIC_API_KEY && env.AI) return workersIA(env, { system, content, schema, max_tokens });
  if (!env.ANTHROPIC_API_KEY) { const e = new Error('AI is not set up: the Workers AI binding is missing'); e.status = 503; throw e; }
  const body = { model: MODELO_IA, max_tokens, system, messages: [{ role: 'user', content }], output_config: { effort: 'low' } };
  if (schema) body.output_config.format = { type: 'json_schema', schema };
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST', headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2026-10-21', 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(`AI error ${r.status}: ${d.error?.message || 'no details'}`); e.status = 502; throw e; }
  // El modelo puede declinar (stop_reason "refusal"): sin esto se devolvería un texto vacío y fallaría el JSON
  if (d.stop_reason === 'refusal') { const e = new Error('The AI declined to process this text. Fill in the form by hand'); e.status = 502; throw e; }
  return (d.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
}
const jsonDe = (t) => {
  const s = String(t).trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try { return JSON.parse(s); } catch {
    const m = s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1);
    return JSON.parse(m.replace(/"(?:[^"\\]|\\.)*"/g, (x) => x.replace(/\r/g, '').replace(/\n/g, '\\n')));
  }
};

const CAMPOS_IA = ['titulo', 'tipo', 'prioridad', 'criticidad', 'cliente_id', 'proyecto', 'manager_id', 'pais', 'sponsor', 'descripcion', 'beneficio', 'tecnologias',
  'cuenta_cargo', 'importe', 'esfuerzo_estimado', 'fecha_inicio', 'fecha_fin', 'notas'];
// Además de los campos: cliente y proyecto que no están en las listas (se proponen como alta) y el resumen de los adjuntos
const CAMPOS_IA_EXTRA = ['cliente_nuevo', 'cliente_nuevo_family', 'cliente_nuevo_sector', 'cliente_nuevo_pais', 'resumen_adjuntos'];
const ESQUEMA_DEMANDA = {
  type: 'object',
  properties: { ...Object.fromEntries([...CAMPOS_IA, ...CAMPOS_IA_EXTRA].map((k) => [k, { type: 'string' }])), agencias: { type: 'array', items: { type: 'string' } },
    lineas: { type: 'array', items: { type: 'object', properties: { persona_id: { type: 'string' }, agencia_id: { type: 'string' }, funcion: { type: 'string' } },
      required: ['persona_id', 'agencia_id', 'funcion'], additionalProperties: false } } },
  required: [...CAMPOS_IA, ...CAMPOS_IA_EXTRA, 'agencias', 'lineas'],
  additionalProperties: false,
};
const MAX_VARIAS = 15;
const ESQUEMA_VARIAS = { type: 'object', properties: { demandas: { type: 'array', items: ESQUEMA_DEMANDA } }, required: ['demandas'], additionalProperties: false };
// Texto de entrada para la IA: lo escrito más el texto de los adjuntos (cada uno marcado con su nombre)
async function entradaIA(env, body) {
  const texto = String(body.texto || '').trim();
  const docs = (Array.isArray(body.documentos) ? body.documentos : []).slice(0, MAX_DOCS);
  const leidos = await Promise.all(docs.map((d) => textoDocumento(env, d)));
  const conTexto = leidos.filter((d) => d.texto);
  const partes = [texto && `<text>\n${texto.slice(0, 40000)}\n</text>`, ...conTexto.map((d) => `<attachment name="${d.nombre.replace(/"/g, "'")}">\n${d.texto}\n</attachment>`)].filter(Boolean);
  return { contenido: partes.join('\n\n'), largo: texto.length + conTexto.reduce((s, d) => s + d.texto.length, 0),
    adjuntos: leidos.map((d) => ({ nombre: d.nombre, leido: !!d.texto, recortado: !!d.recortado, error: d.error || null })) };
}
function promptDemanda(c, varias) {
  const hoy = new Date().toISOString().slice(0, 10);
  return `You help a cross-cutting AI innovation team at a consulting firm (NTT DATA, Quality Engineering) register new requests: PoCs of an AI agency, implementations, research, demos, agency showcases, improvements, support to a team that builds something, trainings, adoption advisory, talks or the newsletter.
You receive a voice-note transcription, meeting notes, an email and/or the text of attached documents (each inside <attachment>). ${varias
    ? `The input may contain SEVERAL different requests (for example a list of demands from the same client). Reply ONLY with a JSON object {"demandas": [...]} with one object per distinct request (at most ${MAX_VARIAS}); do not split one request into several. Each object has these keys`
    : 'Extract the demand and reply ONLY with a JSON object with these keys'} (all strings except "agencias" and "lineas"; use "" when the text does not say it, never invent):
- titulo: short title (max 80 chars), in the input language.
- tipo: one of ${TIPOS.join(', ')} (poc = proof of concept of an agency; implementacion = roll-out at a client; investigacion = researching a technology; demo = preparing a demo; ensenar_agencia = showing an existing agency; mejora = improving an existing capability; soporte = helping a team that is building something on its own; formacion = a training (e.g. GitHub Copilot); asesoria = advising projects on AI adoption; charla = a talk; boletin = the newsletter).
- prioridad: one of ${PRIORIDADES.join(', ')} or "".
- criticidad: one of ${CRITICIDADES.join(', ')} or "".
- cliente_id: the id of the client from the CLIENTS list below that the text refers to, or "" if none or unsure.
- cliente_nuevo: ONLY if the text clearly names a client that is NOT in the CLIENTS list (e.g. a new country subsidiary), its name as written; else "".
- cliente_nuevo_family, cliente_nuevo_sector, cliente_nuevo_pais: for that new client, the most likely client family and sector taken from the CLIENTS list (e.g. the same group) and its country; else "".
- proyecto: project name inside that client, if mentioned.
- manager_id: id from the MANAGERS list if the responsible manager is mentioned, else "".
- sponsor: person or area sponsoring it at the client, if mentioned.
- descripcion: 2-6 sentences with what is asked, scope and context.
- beneficio: expected benefit or value, if mentioned.
- tecnologias: comma-separated technologies or tools mentioned.
- cuenta_cargo: charge account / cost centre code, if mentioned.
- importe: amount in euros as digits only (e.g. "220000"), if mentioned.
- esfuerzo_estimado: estimated effort in person-days as digits, if mentioned (convert weeks x5, months x20).
- fecha_inicio, fecha_fin: YYYY-MM-DD if dates are mentioned (today is ${hoy}; resolve relative dates).
- pais: country if the request does not come from Spain (one of ${c.paises.join(', ')}), else "".
- notas: anything else useful (people to inform, risks, open questions).
- resumen_adjuntos: if there are attachments, a summary of 3-8 bullet lines ("- ...") of what they contain that matters for this request; else "".
- agencias: ids from the AGENCIES list that the demand would use or show, or [].
- lineas: who will do what, if said: [{persona_id from TEAM, agencia_id from AGENCIES or "", funcion: what that person does}], else [].
CLIENTS (id|name|client family|sector):
${c.clientes.filter((x) => x.activo).map((x) => `${x.id}|${x.nombre}|${x.client_family || ''}|${x.sector || ''}`).join('\n')}
AGENCIES (id|name):
${c.agencias.filter((x) => x.activo).map((x) => `${x.id}|${x.nombre}`).join('\n')}
MANAGERS (id|name):
${c.contactos.filter((x) => x.activo && x.es_manager).map((x) => `${x.id}|${x.nombre}`).join('\n') || '(none yet)'}
TEAM (id|name|role):
${c.personas.filter((x) => x.activo).map((x) => `${x.id}|${x.nombre}|${x.funcion || x.rol || ''}`).join('\n')}`;
}
async function demandaIA(db, env, body, varias = false) {
  const e = await entradaIA(env, body);
  if (e.largo < 20) return err(e.adjuntos.length ? `The attachments could not be read (${e.adjuntos.map((a) => `${a.nombre}: ${a.error}`).join('; ')}). Paste the text instead` : 'Paste, dictate or upload a bit more first');
  const c = await catalogos(db, 'builder');
  const system = promptDemanda(c, varias);
  const r = jsonDe(await llamaIA(env, { system, content: e.contenido, schema: varias ? ESQUEMA_VARIAS : ESQUEMA_DEMANDA, max_tokens: varias ? 8000 : 3000 }));
  if (!varias) return json({ ...normalizaIA(r, c), adjuntos_leidos: e.adjuntos });
  const lista = (Array.isArray(r?.demandas) ? r.demandas : Array.isArray(r) ? r : []).slice(0, MAX_VARIAS).map((x) => normalizaIA(x || {}, c)).filter((x) => x.titulo);
  return json({ demandas: lista, adjuntos_leidos: e.adjuntos });
}

// Importes y días que dicta la IA ("220.000", "12,5") → número, o '' si no lo es
function numeroIA(t) {
  const limpio = String(t).replace(/[.\s](?=\d{3}\b)/g, '').replace(',', '.');
  return /^\d+(\.\d+)?$/.test(limpio) ? Number(limpio) : '';
}
// La respuesta del modelo nunca se usa tal cual: solo valores de los catálogos, ids existentes y formatos válidos
function normalizaIA(r, c) {
  const out = {};
  for (const k of CAMPOS_IA) out[k] = r[k] == null ? '' : String(r[k]).trim();
  for (const [k, lista] of [['tipo', TIPOS], ['prioridad', PRIORIDADES], ['criticidad', CRITICIDADES]]) if (!lista.includes(out[k])) out[k] = '';
  out.cliente_id = c.clientes.some((x) => String(x.id) === out.cliente_id) ? Number(out.cliente_id) : '';
  out.manager_id = c.contactos.some((x) => String(x.id) === out.manager_id && x.es_manager) ? Number(out.manager_id) : '';
  out.proyecto_id = '';
  if (out.cliente_id && out.proyecto) {
    const p = c.proyectos.find((x) => x.cliente_id === out.cliente_id && x.nombre.toLowerCase() === out.proyecto.toLowerCase());
    if (p) out.proyecto_id = p.id;
  }
  for (const k of ['importe', 'esfuerzo_estimado']) out[k] = numeroIA(out[k]);
  for (const k of ['fecha_inicio', 'fecha_fin']) if (!/^\d{4}-\d{2}-\d{2}$/.test(out[k])) out[k] = '';
  out.pais = paisIA(out.pais, c);
  const nuevo = clienteNuevoIA(r, out, c);   // puede completar out.cliente_id si el nombre ya existe
  return { ...out, ...nuevo, resumen_adjuntos: String(r.resumen_adjuntos || '').trim().slice(0, 4000), ...relacionesIA(r, c) };
}
const paisIA = (p, c) => (c.paises.includes(p) && p !== 'España' ? p : '');
// Cliente que la IA ve en el texto y no está en la lista: se propone darlo de alta (queda guardado para siempre)
function clienteNuevoIA(r, out, c) {
  const nombre = String(r.cliente_nuevo || '').trim().slice(0, 200);
  if (out.cliente_id || !nombre) return { cliente_nuevo: null };
  const existe = c.clientes.find((x) => x.nombre.toLowerCase() === nombre.toLowerCase());
  if (existe) { out.cliente_id = existe.id; return { cliente_nuevo: null }; }
  const s = (k) => String(r[k] || '').trim().slice(0, 200);
  return { cliente_nuevo: { nombre, client_family: s('cliente_nuevo_family'), sector: c.sectores.includes(s('cliente_nuevo_sector')) ? s('cliente_nuevo_sector') : '', pais: s('cliente_nuevo_pais') } };
}
// Agencias y líneas propuestas por la IA: solo ids de agencias y personas que existen
function relacionesIA(r, c) {
  const out = {};
  out.agencias = (Array.isArray(r.agencias) ? r.agencias : []).map(String).filter((a) => c.agencias.some((x) => x.id === a));
  out.lineas = (Array.isArray(r.lineas) ? r.lineas : []).map((l) => ({ persona_id: Number(l.persona_id), agencia_id: c.agencias.some((x) => x.id === l.agencia_id) ? l.agencia_id : '', funcion: String(l.funcion || '').slice(0, 400) }))
    .filter((l) => c.personas.some((x) => x.id === l.persona_id));
  for (const l of out.lineas) if (l.agencia_id && !out.agencias.includes(l.agencia_id)) out.agencias.push(l.agencia_id);
  return out;
}

async function transcribir(env, body) {
  if (!env.AI) return err('Audio transcription is not set up (Workers AI binding missing)', 503);
  const audio = String(body.audio || '').replace(/^data:[^,]*,/, '');
  if (!audio) return err('No audio received');
  if (audio.length > 34_000_000) return err('Audio too long: keep it under 25 MB (about 25 minutes)');
  const opts = { audio, task: 'transcribe', vad_filter: true };
  if (['es', 'en'].includes(body.idioma)) opts.language = body.idioma;
  const r = await env.AI.run('@cf/openai/whisper-large-v3-turbo', opts);
  return json({ texto: String(r?.text || '').trim() });
}

async function compruebaCuota(db, user) {
  const aj = await leeAjustes(db);
  const r = await db.prepare(`SELECT SUM(CASE WHEN usuario = ?1 AND fecha >= date('now') THEN 1 ELSE 0 END) AS yo_dia, COUNT(*) AS total_mes
    FROM uso_ia WHERE fecha >= date('now', 'start of month')`).bind(user).first();
  const e = (msg) => { const x = new Error(msg); x.status = 429; return x; };
  if (!aj.ia_activa) throw e('The AI assistant is switched off by the administrator (Settings)');
  if (aj.ia_usuario_dia && (r?.yo_dia || 0) >= aj.ia_usuario_dia) throw e(`You have used your ${aj.ia_usuario_dia} AI uses for today. You can still fill in the form by hand`);
  if (aj.ia_total_mes && (r?.total_mes || 0) >= aj.ia_total_mes) throw e(`The team has reached this month's AI limit (${aj.ia_total_mes} uses)`);
  return { aj, yo_dia: r?.yo_dia || 0 };
}

async function rutaIA(db, env, m, id, body, user) {
  if (m === 'GET' && id === 'estado') {
    const aj = await leeAjustes(db);
    const r = await db.prepare(`SELECT COUNT(*) AS n FROM uso_ia WHERE usuario = ? AND fecha >= date('now')`).bind(user).first();
    const prov = proveedorIA(env);
    return json({ texto: !!prov && !!aj.ia_activa, audio: !!env.AI && !!aj.ia_activa, activa: !!aj.ia_activa, proveedor: prov, quedan: aj.ia_usuario_dia ? Math.max(0, aj.ia_usuario_dia - (r?.n || 0)) : null });
  }
  if (m !== 'POST') return err('Route not found', 404);
  try {
    await compruebaCuota(db, user);
    let r;
    if (id === 'transcribir') r = await transcribir(env, body);
    else if (id === 'demanda') r = await demandaIA(db, env, body);
    else if (id === 'demandas') r = await demandaIA(db, env, body, true);
    else return err('Route not found', 404);
    if (r.ok) await db.prepare('INSERT INTO uso_ia (usuario, tipo) VALUES (?, ?)').bind(user, id).run();
    return r;
  } catch (e) { return err(e.message, e.status || 500); }
}

// ---------- Login propio (como Charlize) ----------
// Solo el primer administrador (ADMIN_EMAIL) entra con su email y 1111, y debe cambiarla al entrar.
// Al resto se le invita con un enlace o se le da acceso con una contraseña temporal aleatoria que ve el admin una sola vez.
const PASS_INICIAL = '1111';
const MIN_PASS = 8;
const ERROR_MIN_PASS = `Password must be at least ${MIN_PASS} characters`;
// Sin caracteres que se confunden al dictarlos (0/O, 1/l/I). 12 caracteres de 55 posibles: unos 69 bits
const ALFABETO_TEMP = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function passTemporal() {
  const limite = 256 - (256 % ALFABETO_TEMP.length); // sin sesgo de módulo
  const out = [];
  while (out.length < 12) {
    for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < limite && out.length < 12) out.push(ALFABETO_TEMP[b % ALFABETO_TEMP.length]);
  }
  return `${out.slice(0, 4).join('')}-${out.slice(4, 8).join('')}-${out.slice(8).join('')}`;
}
// v1.4.1 (auditoría 10/12): la sesión dura como mucho 14 días y caduca tras 24 h sin usar la app
const DIAS_SESION = 14;
const HORAS_INACTIVIDAD = 24;
const ITER = 20000;
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
async function hashPass(pass, saltHex) {
  const salt = Uint8Array.from(saltHex.match(/../g).map((h) => parseInt(h, 16)));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITER }, key, 256));
}
const sha256 = async (s) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const nuevoSalt = () => hex(crypto.getRandomValues(new Uint8Array(16)));
const nuevoToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const cookieSesion = (token, maxAge) => `sesion_nicole=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
const tokenCookie = (request) => (request.headers.get('Cookie') || '').match(/(?:^|;\s*)sesion_nicole=([a-f0-9]{64})/)?.[1];

// Una vez por instancia del worker (como ensureSchema): antes eran una consulta por admin en cada petición
let adminsOk = false;
async function asegurarAdmin(db, env) {
  if (adminsOk) return;
  const admins = String(env.ADMIN_EMAIL || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);
  for (const email of admins) {
    if (await db.prepare('SELECT 1 FROM usuarios WHERE email = ?').bind(email).first()) continue;
    const salt = nuevoSalt();
    // ON CONFLICT: dos peticiones simultáneas en una base de datos nueva daban un 500 por clave duplicada
    await db.prepare(`INSERT INTO usuarios (email, hash, salt, rol) VALUES (?,?,?, 'admin') ON CONFLICT(email) DO NOTHING`).bind(email, await hashPass(PASS_INICIAL, salt), salt).run();
  }
  adminsOk = true;
}
// Salt fijo para calcular un hash aunque el usuario no exista: misma duración de respuesta, no revela qué usuarios hay
const SALT_FICTICIO = '00'.repeat(16);
async function login(db, body) {
  const id = String(body.login || '').trim().toLowerCase();
  const u = await db.prepare('SELECT * FROM usuarios WHERE email = ? OR lower(usuario) = ?').bind(id, id).first();
  if (!u) { await hashPass(String(body.password || ''), SALT_FICTICIO); return err('Incorrect username or password', 401); }
  if (u.bloqueado_hasta && u.bloqueado_hasta > new Date().toISOString()) return err('Too many attempts. Wait 15 minutes or ask the admin to reset your password.', 429);
  if (!igualSeguro(await hashPass(String(body.password || ''), u.salt), u.hash)) {
    const n = u.intentos + 1;
    await db.prepare('UPDATE usuarios SET intentos = ?, bloqueado_hasta = ? WHERE email = ?')
      .bind(n >= 5 ? 0 : n, n >= 5 ? new Date(Date.now() + 15 * 60000).toISOString() : null, u.email).run();
    return err('Incorrect username or password', 401);
  }
  const token = nuevoToken();
  await db.prepare(`INSERT INTO sesiones (token, email, expira, ultimo_uso) VALUES (?, ?, datetime('now', '+${DIAS_SESION} days'), datetime('now'))`).bind(token, u.email).run();
  await db.prepare(`UPDATE usuarios SET intentos = 0, bloqueado_hasta = NULL, ultimo_acceso = datetime('now') WHERE email = ?`).bind(u.email).run();
  await db.prepare(`DELETE FROM sesiones WHERE expira < datetime('now')`).run();
  return json({ ok: true, debe_cambiar: !!u.debe_cambiar }, 200, { 'set-cookie': cookieSesion(token, DIAS_SESION * 86400) });
}
async function cambiarPassword(db, u, body, token) {
  const nueva = String(body.nueva || '');
  if (nueva.length < MIN_PASS) return err(ERROR_MIN_PASS);
  if (nueva === PASS_INICIAL || igualSeguro(await hashPass(nueva, u.salt), u.hash)) return err('Choose a password different from the current one');
  if (!u.debe_cambiar && !igualSeguro(await hashPass(String(body.actual || ''), u.salt), u.hash)) return err('The current password is incorrect', 401);
  const usuario = String(body.usuario ?? u.usuario ?? '').trim();
  if (!/^[A-Za-z0-9._-]{3,30}$/.test(usuario)) return err('Username must be 3-30 letters, numbers, dots or dashes');
  if (await db.prepare('SELECT 1 FROM usuarios WHERE lower(usuario) = ? AND email != ?').bind(usuario.toLowerCase(), u.email).first()) return err('That username is taken');
  const salt = nuevoSalt();
  await db.prepare('UPDATE usuarios SET usuario = ?, nombre = COALESCE(?, nombre), hash = ?, salt = ?, debe_cambiar = 0 WHERE email = ?')
    .bind(usuario, txt(body.nombre, 120), await hashPass(nueva, salt), salt, u.email).run();
  // v1.4.1: al cambiar la contraseña se cierran las demás sesiones (otros navegadores)
  await db.prepare('DELETE FROM sesiones WHERE email = ? AND token <> ?').bind(u.email, token || '').run();
  return json({ ok: true });
}
const EMAIL_NTT = /^[^@\s]+@([a-z0-9-]+\.)*nttdata\.com$/i;
async function registro(db, body) {
  const inv = await db.prepare(`SELECT * FROM invitaciones WHERE token = ? AND usado_por IS NULL AND expira > datetime('now')`).bind(String(body.token || '')).first();
  if (!inv) return err('This invite link has expired or was already used. Ask for a new one.', 410);
  const email = String(body.email || '').trim().toLowerCase();
  const usuario = String(body.usuario || '').trim();
  const pass = String(body.password || '');
  if (!EMAIL_NTT.test(email)) return err('Use your NTT DATA email address');
  if (!/^[A-Za-z0-9._-]{3,30}$/.test(usuario)) return err('Username: 3-30 characters, letters, numbers, dot, dash or underscore');
  if (pass.length < MIN_PASS) return err(ERROR_MIN_PASS);
  if (await db.prepare('SELECT 1 FROM usuarios WHERE email = ?').bind(email).first()) return err('That email already has an account. Sign in instead.', 409);
  if (await db.prepare('SELECT 1 FROM usuarios WHERE lower(usuario) = lower(?)').bind(usuario).first()) return err('That username is taken', 409);
  const salt = nuevoSalt();
  await db.prepare('INSERT INTO usuarios (email, usuario, nombre, rol, hash, salt, debe_cambiar) VALUES (?,?,?,?,?,?,0)')
    .bind(email, usuario, txt(body.nombre, 120), ROLES.includes(inv.rol) ? inv.rol : 'builder', await hashPass(pass, salt), salt).run();
  await db.prepare('UPDATE invitaciones SET usado_por = ? WHERE token = ?').bind(email, inv.token).run();
  await log(db, 'usuario', email, 'alta', `Account created with invite from ${inv.creado_por} (role ${inv.rol})`, email);
  return login(db, { login: email, password: pass });
}
async function altaUsuario(db, body, actor) {
  const email = String(body.email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return err('Invalid email');
  const rol = ROLES.includes(body.rol) ? body.rol : 'builder';
  const salt = nuevoSalt();
  const temporal = passTemporal();
  const r = await db.prepare('INSERT INTO usuarios (email, rol, hash, salt) VALUES (?,?,?,?) ON CONFLICT DO NOTHING RETURNING email').bind(email, rol, await hashPass(temporal, salt), salt).first();
  if (!r) return err('That email already has access', 409);
  await log(db, 'usuario', email, 'alta', `Role ${rol} · temporary password`, actor);
  // La contraseña temporal solo viaja en esta respuesta: no se guarda en claro ni en el historial
  return json({ ok: true, temporal }, 201);
}
async function cambiaRol(db, id, body, actor) {
  if (!ROLES.includes(body.rol)) return err('Unknown role');
  if (id === actor && body.rol !== 'admin') return err('You cannot remove your own admin role');
  await db.prepare('UPDATE usuarios SET rol = ? WHERE email = ?').bind(body.rol, id).run();
  await log(db, 'usuario', id, 'rol', body.rol, actor);
  return json({ ok: true });
}
async function resetPassword(db, id, actor) {
  const salt = nuevoSalt();
  const temporal = passTemporal();
  const r = await db.prepare('UPDATE usuarios SET hash = ?, salt = ?, debe_cambiar = 1, intentos = 0, bloqueado_hasta = NULL WHERE email = ? RETURNING email').bind(await hashPass(temporal, salt), salt, id).first();
  if (!r) return err('Not found', 404);
  await db.prepare('DELETE FROM sesiones WHERE email = ?').bind(id).run();
  await log(db, 'usuario', id, 'reset', 'Temporary password issued', actor);
  return json({ ok: true, temporal });
}
async function bajaUsuario(db, id, actor) {
  if (id === actor) return err('You cannot remove your own access');
  await db.batch([db.prepare('DELETE FROM sesiones WHERE email = ?').bind(id), db.prepare('DELETE FROM avisos WHERE email = ?').bind(id), db.prepare('DELETE FROM usuarios WHERE email = ?').bind(id)]);
  await log(db, 'usuario', id, 'baja', null, actor);
  return json({ ok: true });
}
async function gestionUsuarios(db, m, id, sub, body, actor) {
  if (m === 'GET') return json((await db.prepare('SELECT email, usuario, nombre, rol, debe_cambiar, ultimo_acceso, creado FROM usuarios ORDER BY email').all()).results);
  if (m === 'POST' && !id) return altaUsuario(db, body, actor);
  if (m === 'PUT' && id) return cambiaRol(db, id, body, actor);
  if (m === 'POST' && sub === 'reset') return resetPassword(db, id, actor);
  if (m === 'DELETE' && id) return bajaUsuario(db, id, actor);
  return err('Route not found', 404);
}

async function backup(db) {
  const out = { app: 'nicole', version: APP_VERSION, fecha: new Date().toISOString() };
  for (const t of ['demandas', 'demanda_agencias', 'demanda_personas', 'demanda_contactos', 'demanda_skills', 'clientes', 'proyectos', 'agencias', 'personas', 'contactos', 'skills', 'persona_skills', 'ausencias', 'eventos', 'avisos', 'catalogo', 'adopcion']) {
    out[t] = (await db.prepare(`SELECT * FROM ${t}`).all()).results;
  }
  out.adjuntos = (await db.prepare('SELECT id, demanda_id, nombre, tipo_doc, mime, tamano, clave_r2, subido_por, fecha FROM adjuntos').all()).results;
  return json(out, 200, { 'content-disposition': `attachment; filename="nicole-backup-${out.fecha.slice(0, 10)}.json"` });
}

// ---------- Historial: lo que cada rol puede ver ----------
// Los cambios de ajustes (tarifas por rol) y de usuarios solo los ve el admin; los importes, quien puede ver costes.
const ENTIDADES_SOLO_ADMIN = new Set(['ajustes', 'usuario']);
const RE_IMPORTE = /(^|; )importe: [^;]*/g;
function filtraEventos(eventos, rol) {
  const visibles = rol === 'admin' ? eventos : eventos.filter((e) => !ENTIDADES_SOLO_ADMIN.has(e.entidad));
  if (puede(rol, 'costes')) return visibles;
  return visibles.map((e) => (e.detalle?.includes('importe:') ? { ...e, detalle: e.detalle.replace(RE_IMPORTE, '$1importe edited') } : e));
}

// ---------- Límites de peticiones por IP (v1.4.1, auditoría 10/12) ----------
// Rutas sin sesión (login, registro, invitación): 10 por minuto y 60 por hora por IP. Resto: tope suave por instancia.
const LIMITES = [[60, 10], [3600, 60]];
async function limitaIP(db, request) {
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  const ahora = Math.floor(Date.now() / 1000);
  for (const [seg, max] of LIMITES) {
    const ventana = Math.floor(ahora / seg);
    const r = await db.prepare('INSERT INTO limites (clave, ventana, n) VALUES (?, ?, 1) ON CONFLICT(clave, ventana) DO UPDATE SET n = n + 1 RETURNING n')
      .bind(`acceso:${seg}:${ip}`, ventana).first();
    if (r.n > max) return json({ error: 'Too many attempts from your connection. Wait a few minutes and try again.' }, 429, { 'retry-after': String((ventana + 1) * seg - ahora) });
  }
  if (Math.random() < 0.02) await db.prepare('DELETE FROM limites WHERE ventana < ?').bind(Math.floor(ahora / 3600) - 2).run().catch(() => null);
  return null;
}
const RAFAGA = new Map();
function rafagaExcedida(request) {
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  const min = Math.floor(Date.now() / 60000);
  const x = RAFAGA.get(ip);
  if (!x || x.min !== min) { if (RAFAGA.size > 5000) RAFAGA.clear(); RAFAGA.set(ip, { min, n: 1 }); return false; }
  return ++x.n > 600;
}

// ---------- Router ----------
// Rutas sin sesión: versión, login, invitaciones, registro y logout. Devuelve null si no es una de ellas.
async function rutaPublica(db, request, res, id, m, body) {
  if ((['login', 'registro'].includes(res) && m === 'POST') || (res === 'invitacion' && m === 'GET')) { const lim = await limitaIP(db, request); if (lim) return lim; }
  if (res === 'login' && m === 'POST') return login(db, body);
  if (res === 'invitacion' && m === 'GET') return json({ valida: !!(await db.prepare(`SELECT 1 FROM invitaciones WHERE token = ? AND usado_por IS NULL AND expira > datetime('now')`).bind(String(id || '')).first()) });
  if (res === 'registro' && m === 'POST') return registro(db, body);
  if (res === 'logout' && m === 'POST') {
    const t = tokenCookie(request);
    if (t) await db.prepare('DELETE FROM sesiones WHERE token = ?').bind(t).run();
    return json({ ok: true }, 200, { 'set-cookie': cookieSesion('', 0) });
  }
  return null;
}

// Cuenta de la sesión (cookie) o de la API key para Claude (Authorization: Bearer, generada por el admin en Settings; actúa con rol director)
async function cuentaDe(db, request) {
  const t = tokenCookie(request);
  const cuenta = t ? await db.prepare(`SELECT u.* FROM sesiones s JOIN usuarios u ON u.email = s.email WHERE s.token = ? AND s.expira > datetime('now')
    AND (s.ultimo_uso IS NULL OR s.ultimo_uso > datetime('now', ?))`).bind(t, `-${HORAS_INACTIVIDAD} hours`).first() : null;
  if (cuenta) {
    // Se apunta el uso como mucho cada 5 minutos
    await db.prepare(`UPDATE sesiones SET ultimo_uso = datetime('now') WHERE token = ? AND (ultimo_uso IS NULL OR ultimo_uso < datetime('now', '-5 minutes'))`).bind(t).run();
    return { ...cuenta, sesion_token: t };
  }
  const bearer = (request.headers.get('Authorization') || '').match(/^Bearer\s+([a-f0-9]{48})$/i)?.[1];
  if (!bearer) return null;
  const h = await db.prepare(`SELECT valor FROM ajustes WHERE clave = 'api_token_hash'`).first();
  if (h?.valor && igualSeguro(h.valor, await sha256(bearer.toLowerCase()))) return { email: 'api', usuario: 'api', nombre: 'API (Claude)', rol: 'director', debe_cambiar: 0, preferencias: '{}' };
  return null;
}

// Cada ruta recibe el contexto c = { db, env, url, m, id, sub, body, user, rol, isAdmin, prefs } y devuelve una Response o undefined (404)
async function rutaPreferencias({ db, m, body, prefs, user }) {
  if (m !== 'PUT') return;
  const clave = String(body.clave || '');
  if (!/^[a-zA-Z][\w.-]{0,40}$/.test(clave)) return err('Invalid preference key');
  if (body.valor === null || body.valor === undefined) delete prefs[clave]; else prefs[clave] = body.valor;
  const s = JSON.stringify(prefs);
  if (s.length > 60000) return err('Too many preferences saved', 413);
  await db.prepare('UPDATE usuarios SET preferencias = ? WHERE email = ?').bind(s, user).run();
  return json({ ok: true });
}

async function borraDemanda(db, env, id, user) {
  const d = await db.prepare('SELECT titulo FROM demandas WHERE id = ?').bind(id).first();
  if (!d) return err('Demand not found', 404);
  const adj = (await db.prepare('SELECT clave_r2 FROM adjuntos WHERE demanda_id = ? AND clave_r2 IS NOT NULL').bind(id).all()).results;
  if (env.ADJUNTOS) await Promise.all(adj.map((a) => env.ADJUNTOS.delete(a.clave_r2)));
  // v1.4.1: también las skills de la demanda y el detalle del historial (puede llevar datos del cliente)
  await db.batch(['demanda_agencias', 'demanda_personas', 'demanda_contactos', 'demanda_skills', 'adjuntos', 'avisos'].map((tb) => db.prepare(`DELETE FROM ${tb} WHERE demanda_id = ?`).bind(id))
    .concat(db.prepare(`UPDATE eventos SET detalle = '[deleted]' WHERE entidad = 'demanda' AND entidad_id = ?`).bind(String(id)), db.prepare('DELETE FROM demandas WHERE id = ?').bind(id)));
  await log(db, 'demanda', id, 'borrada', `“${d.titulo}”`, user);
  return json({ ok: true });
}

async function rutaDemandas({ db, env, url, m, id, sub, body, user, rol, isAdmin }) {
  if (!id) {
    if (m === 'GET') return listDemandas(db, url, rol);
    if (m === 'POST') return createDemanda(db, body, user, rol);
    return;
  }
  const n = idNum(id);
  if (n == null) return err('Invalid request id');
  if (m === 'POST' && sub === 'adjuntos') return subeAdjunto(db, env, n, body, user);
  if (m === 'GET') return getDemanda(db, n, rol);
  if (m === 'PUT') return updateDemanda(db, n, body, user, rol);
  if (m === 'DELETE') return isAdmin ? borraDemanda(db, env, n, user) : err('Only the admin can delete demands', 403);
}

async function rutaLineas({ db, m, id, body, user, rol }) {
  if (!id || m !== 'PUT') return;
  const n = idNum(id);
  return n == null ? err('Invalid line id') : estimaLinea(db, n, body, user, rol);
}

async function rutaAvisos({ db, m, id, user }) {
  if (m === 'GET') {
    const avisos = (await db.prepare(`SELECT a.*, d.titulo FROM avisos a LEFT JOIN demandas d ON d.id = a.demanda_id WHERE a.email = ? ORDER BY a.fecha DESC, a.id DESC LIMIT 60`).bind(user).all()).results;
    const pendientes = (await db.prepare(`SELECT dp.id, dp.demanda_id, dp.agencia_id, dp.funcion, d.titulo, d.prioridad, d.estado FROM demanda_personas dp JOIN personas p ON p.id = dp.persona_id
      JOIN demandas d ON d.id = dp.demanda_id WHERE lower(p.email) = ? AND dp.estimado = 0 AND d.archivada = 0 AND d.estado <> 'done' ORDER BY d.creado`).bind(user).all()).results;
    return json({ avisos, pendientes, sin_leer: avisos.filter((a) => !a.leido).length });
  }
  if (m === 'POST' && id === 'leer') {
    await db.prepare('UPDATE avisos SET leido = 1 WHERE email = ?').bind(user).run();
    return json({ ok: true });
  }
}

async function rutaToken({ db, m, user, isAdmin }) {
  if (!isAdmin) return;
  if (m === 'POST') {
    const tk = hex(crypto.getRandomValues(new Uint8Array(24)));
    await db.prepare(`INSERT INTO ajustes (clave, valor) VALUES ('api_token_hash', ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor`).bind(await sha256(tk)).run();
    await log(db, 'ajustes', 'api_token', 'editada', 'New API token created (the previous one stops working)', user);
    return json({ token: tk }, 201);
  }
  if (m === 'DELETE') {
    await db.prepare(`DELETE FROM ajustes WHERE clave = 'api_token_hash'`).run();
    await log(db, 'ajustes', 'api_token', 'editada', 'API token revoked', user);
    return json({ ok: true });
  }
}

async function rutaAdjuntos({ db, env, m, id, user, rol }) {
  if (!id) return;
  const n = idNum(id);
  if (n == null) return err('Invalid file id');
  if (m === 'GET') return bajaAdjunto(db, env, n);
  if (m === 'DELETE') return borraAdjunto(db, env, n, user, rol);
}

async function rutaEventos({ db, m, rol }) {
  if (m !== 'GET') return;
  const { results } = await db.prepare(`SELECT e.*, COALESCE(u.usuario, e.usuario) AS quien FROM eventos e LEFT JOIN usuarios u ON u.email = e.usuario ORDER BY e.fecha DESC, e.id DESC LIMIT 300`).all();
  return json(filtraEventos(results, rol));
}

async function rutaAjustes({ db, env, m, body, user, isAdmin }) {
  if (!isAdmin) return err('Only the admin can see and change the settings', 403);
  if (m === 'GET') return json({ ...(await leeAjustes(db)), reglas_prioridad: await leeReglas(db), r2: !!env.ADJUNTOS, ia: proveedorIA(env),
    api_token: !!(await db.prepare(`SELECT 1 FROM ajustes WHERE clave = 'api_token_hash'`).first()) });
  if (m === 'PUT') return guardaAjustes(db, body, user);
}

async function rutaInvitaciones({ db, m, body, user, isAdmin }) {
  if (m !== 'POST') return;
  if (!isAdmin) return err('Only the admin can invite people', 403);
  const token = nuevoToken().slice(0, 32);
  const r = ROLES.includes(body.rol) ? body.rol : 'builder';
  await db.prepare(`INSERT INTO invitaciones (token, rol, creado_por, expira) VALUES (?, ?, ?, datetime('now', '+7 days'))`).bind(token, r, user).run();
  await log(db, 'usuario', user, 'invitacion', `Invite link created (role ${r})`, user);
  return json({ token, expira_dias: 7 }, 201);
}

// ---------- Equipo: ausencias, skills del perfil y asignación automática ----------
// Cada persona (ficha de Lists › Team enlazada a su email) rellena sus ausencias y sus skills; el admin puede hacerlo por cualquiera.
const jsonSeguro = (t) => { try { const v = JSON.parse(t || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
const hoyISO = () => new Date().toISOString().slice(0, 10);

// Persona de la ficha del perfil, comprobando que quien llama puede cambiarla (la suya, o cualquiera si es admin). Devuelve { p } o { res } con el error.
async function personaEditable(db, id, user, isAdmin) {
  const n = idNum(id);
  if (n == null) return { res: err('Invalid person id') };
  const p = await db.prepare('SELECT id, nombre, lower(email) AS email FROM personas WHERE id = ?').bind(n).first();
  if (!p) return { res: err('Person not found', 404) };
  if (!isAdmin && p.email !== user) return { res: err('You can only change your own profile', 403) };
  return { p };
}

// Ausencias de un año. El tipo privado (sick leave) solo lo ven su dueño y el admin; el resto ve «Other».
async function listaAusencias(db, url, user, isAdmin) {
  const anio = Number(url.searchParams.get('anio')) || new Date().getUTCFullYear();
  if (!Number.isInteger(anio) || anio < 2000 || anio > 2100) return err('Invalid year');
  const persona = idNum(url.searchParams.get('persona'));
  const { results } = await db.prepare('SELECT a.persona_id, a.datos, lower(p.email) AS email FROM ausencias a JOIN personas p ON p.id = a.persona_id WHERE a.anio = ?').bind(anio).all();
  return json(results.filter((r) => persona == null || r.persona_id === persona).flatMap((r) => {
    const verTodo = isAdmin || r.email === user;
    return Object.entries(jsonSeguro(r.datos)).map(([dia, tipo]) => ({ persona_id: r.persona_id, dia, tipo: tipo === TIPO_PRIVADO && !verTodo ? TIPO_GENERICO : tipo }));
  }));
}
async function guardaAusencias(db, id, body, user, isAdmin) {
  const { p, res } = await personaEditable(db, id, user, isAdmin);
  if (res) return res;
  const anio = Number(body.anio);
  const { dias, error } = validaDias(anio, body.dias);
  if (error) return err(error);
  await db.prepare(`INSERT INTO ausencias (persona_id, anio, datos) VALUES (?,?,?) ON CONFLICT(persona_id, anio) DO UPDATE SET datos = excluded.datos, actualizado = datetime('now')`)
    .bind(p.id, anio, JSON.stringify(dias)).run();
  await log(db, 'persona', p.id, 'ausencias', `${p.nombre}: absences of ${anio} updated (${Object.keys(dias).length} days)`, user);
  return json({ ok: true, dias: Object.keys(dias).length });
}
function rutaAusencias({ db, url, m, id, body, user, isAdmin }) {
  if (m === 'GET') return listaAusencias(db, url, user, isAdmin);
  if (m === 'PUT' && id) return guardaAusencias(db, id, body, user, isAdmin);
}

// Id de una skill por id o por nombre; si el nombre no existe se crea (cualquiera puede añadir skills desde su perfil)
async function resuelveSkill(db, it, user) {
  if (it.skill_id) {
    const id = idNum(it.skill_id);
    return id != null && (await db.prepare('SELECT 1 FROM skills WHERE id = ?').bind(id).first()) ? id : null;
  }
  const nombre = txt(it.nombre, 40);
  if (!nombre) return null;
  const hay = await db.prepare('SELECT id FROM skills WHERE nombre = ?').bind(nombre).first();
  if (hay) return hay.id;
  const nueva = await db.prepare('INSERT INTO skills (nombre) VALUES (?) ON CONFLICT DO NOTHING RETURNING id').bind(nombre).first();
  if (nueva) await log(db, 'skill', nueva.id, 'creada', nombre, user);
  return nueva?.id ?? (await db.prepare('SELECT id FROM skills WHERE nombre = ?').bind(nombre).first())?.id ?? null;
}
async function guardaPerfilSkills(db, id, body, user, isAdmin) {
  const { p, res } = await personaEditable(db, id, user, isAdmin);
  if (res) return res;
  if (!Array.isArray(body.skills)) return err('skills must be a list');
  const elegidas = new Map();
  for (const it of body.skills.slice(0, 80)) {
    const sid = await resuelveSkill(db, it || {}, user);
    if (sid) elegidas.set(sid, [1, 2, 3].includes(Number(it.nivel)) ? Number(it.nivel) : 1);
  }
  await db.batch([db.prepare('DELETE FROM persona_skills WHERE persona_id = ?').bind(p.id),
    ...[...elegidas].map(([sid, nivel]) => db.prepare('INSERT INTO persona_skills (persona_id, skill_id, nivel) VALUES (?,?,?)').bind(p.id, sid, nivel))]);
  await log(db, 'persona', p.id, 'skills', `${p.nombre}: ${elegidas.size} skills`, user);
  return json({ ok: true, skills: elegidas.size });
}
function rutaPerfil({ db, m, id, body, user, isAdmin }) {
  if (m === 'PUT' && id) return guardaPerfilSkills(db, id, body, user, isAdmin);
}

// Requests abiertas con sus líneas (la carga actual), equipo, skills y ausencias: lo que necesita public/js/asignacion.js
async function datosAsignacion(db) {
  const aj = await leeAjustes(db);
  const { results } = await db.prepare(`${SQL_DEM} WHERE d.archivada = 0`).all();
  const rel = await relaciones(db, results.map((d) => d.id));
  const q = (s, ...b) => db.prepare(s).bind(...b).all().then((r) => r.results);
  const [personas, skills, personaSkills, filasAus] = await Promise.all([
    q('SELECT id, nombre, capacidad, activo FROM personas WHERE activo = 1'),
    q('SELECT id, nombre, activo FROM skills'),
    q('SELECT persona_id, skill_id, nivel FROM persona_skills'),
    q('SELECT persona_id, datos FROM ausencias WHERE anio >= ?', new Date().getUTCFullYear()),
  ]);
  const ausencias = {};
  for (const f of filasAus) Object.assign((ausencias[f.persona_id] ||= {}), jsonSeguro(f.datos));
  return { demandas: results.map((d) => componeDemanda(d, rel, aj, false)), personas, skills, personaSkills, ausencias, hoy: hoyISO() };
}
async function aplicaPropuesta(db, p, user) {
  await guardaLineas(db, p.demanda_id, lineasDePropuesta(p), user, p.titulo);
  await log(db, 'demanda', p.demanda_id, 'editada', `auto-assigned: ${p.lineas.map((l) => `${l.nombre} (${l.skills.join(', ')})`).join('; ')}`, user);
  await autoEstado(db, p.demanda_id, user);
}
// GET: propuestas para las requests sin asignar. POST { ids }: aplica las de esas requests (se recalculan en el servidor, no se fían del navegador).
async function rutaAutoasignar({ db, m, body, user, rol }) {
  if (!puede(rol, 'asignar')) return err('Only the admin, directors and PMs can assign people', 403);
  const propuestas = proponeAsignaciones(await datosAsignacion(db));
  if (m === 'GET') return json({ propuestas, hoy: hoyISO() });
  if (m !== 'POST') return;
  const ids = new Set((Array.isArray(body.ids) ? body.ids : []).map(Number));
  const aplicables = propuestas.filter((p) => ids.has(p.demanda_id) && p.lineas.length);
  for (const p of aplicables) await aplicaPropuesta(db, p, user);
  return json({ aplicadas: aplicables.map((p) => p.demanda_id), omitidas: [...ids].filter((i) => !aplicables.some((p) => p.demanda_id === i)) });
}

const RUTAS = {
  ausencias: rutaAusencias,
  perfil: rutaPerfil,
  autoasignar: rutaAutoasignar,
  preferencias: rutaPreferencias,
  catalogos: async ({ db, m, rol }) => (m === 'GET' ? json(await catalogos(db, rol)) : undefined),
  demandas: rutaDemandas,
  lineas: rutaLineas,
  avisos: rutaAvisos,
  token: rutaToken,
  adjuntos: rutaAdjuntos,
  ia: ({ db, env, m, id, body, user }) => rutaIA(db, env, m, id, body, user),
  catalogo: rutaCatalogo,
  adopcion: rutaAdopcion,
  jira: rutaJira,
  eventos: rutaEventos,
  ajustes: rutaAjustes,
  usuarios: ({ db, m, id, sub, body, user, isAdmin }) => (isAdmin ? gestionUsuarios(db, m, id, sub, body, user) : err('Only the admin can manage users', 403)),
  invitaciones: rutaInvitaciones,
  // Usuarios con cuenta, para enlazarlos con su ficha de persona
  'personas-app': async ({ db, m }) => (m === 'GET' ? json((await db.prepare('SELECT email, usuario, nombre, rol FROM usuarios ORDER BY usuario').all()).results) : undefined),
  backup: ({ db, m, isAdmin }) => (m !== 'GET' ? undefined : isAdmin ? backup(db) : err('Only the admin can download a backup', 403)),
};

// Rutas con sesión: perfil y contraseña siempre; el resto solo con la contraseña inicial ya cambiada
async function rutaPrivada(cuenta, { db, env, url, m, res, id, sub, body }) {
  const user = cuenta.email;
  const rol = ROLES.includes(cuenta.rol) ? cuenta.rol : 'builder';
  const isAdmin = rol === 'admin';
  let prefs = {};
  try { prefs = JSON.parse(cuenta.preferencias || '{}') || {}; } catch { /* preferencias corruptas: se empieza de cero */ }
  if (res === 'me') return json({ email: user, usuario: cuenta.usuario, nombre: cuenta.nombre, rol, admin: isAdmin, debe_cambiar: !!cuenta.debe_cambiar, preferencias: prefs,
    permisos: Object.fromEntries(Object.keys(PERMISOS).map((k) => [k, puede(rol, k)])) });
  if (res === 'password' && m === 'POST') return cambiarPassword(db, cuenta, body, cuenta.sesion_token);
  if (cuenta.debe_cambiar) return err('You must change your password before continuing', 403);
  const r = Object.hasOwn(RUTAS, res) ? await RUTAS[res]({ db, env, url, m, id, sub, body, user, rol, isAdmin, prefs }) : undefined;
  if (r) return r;
  if (Object.hasOwn(MAESTROS, res) && ['POST', 'PUT'].includes(m)) return maestro(db, res, m, id, body, user, rol);
  return err('Route not found', 404);
}

export async function onRequest({ request, env, params }) {
  const db = env.DB;
  if (!db) return err('Database not configured (DB binding)', 500);
  const url = new URL(request.url);
  const [res, id, sub] = (params.path || []).map(decodeURIComponent);
  const m = request.method;
  if (res === 'version') return json({ version: APP_VERSION });
  try {
    await ensureSchema(db);
    if (rafagaExcedida(request)) return err('Too many requests. Wait a minute and try again.', 429);
    await asegurarAdmin(db, env);
    const body = ['POST', 'PUT'].includes(m) ? await request.json().catch(() => ({})) : {};
    const publica = await rutaPublica(db, request, res, id, m, body);
    if (publica) return publica;

    const cuenta = await cuentaDe(db, request);
    if (!cuenta) return err('Not authenticated', 401);
    return await rutaPrivada(cuenta, { db, env, url, m, res, id, sub, body });
  } catch (e) {
    if (e.status) return err(e.message, e.status);
    console.error('API', m, url.pathname, e);
    return err('Internal error. Try again and, if it keeps happening, tell the admin', 500);
  }
}
