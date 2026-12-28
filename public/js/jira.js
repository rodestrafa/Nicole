// Nicole: import of Jira epics (CSV export) as requests. Pure functions shared by the browser (reading the file) and the API (planning and applying).
// Each epic is a request. Matching: by Jira key first, then by title for requests that do not have a key yet.

// ---------- CSV (RFC 4180: quotes, doubled quotes, line breaks inside quotes; , ; or tab as delimiter) ----------
export function parseCsv(texto) {
  const t = String(texto ?? '').replace(/^\uFEFF/, '');
  const primera = t.split(/\r?\n/, 1)[0] || '';
  const delim = [',', ';', '\t'].map((d) => [d, primera.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const filas = []; let fila = []; let campo = ''; let comillas = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (comillas) {
      if (c === '"') { if (t[i + 1] === '"') { campo += '"'; i++; } else comillas = false; } else campo += c;
    } else if (c === '"') comillas = true;
    else if (c === delim) { fila.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; fila.push(campo); campo = ''; if (fila.some((x) => x !== '')) filas.push(fila); fila = []; }
    else campo += c;
  }
  if (campo !== '' || fila.length) { fila.push(campo); if (fila.some((x) => x !== '')) filas.push(fila); }
  return filas;
}

const sinAcentos = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
// Header (Spanish or English Jira) → internal field
const CABECERAS = {
  tipo: ['tipo de incidencia', 'issue type', 'tipo de issue'],
  clave: ['clave de incidencia', 'issue key', 'clave', 'key'],
  resumen: ['resumen', 'summary'],
  asignado: ['persona asignada', 'assignee', 'asignado'],
  prioridad: ['prioridad', 'priority'],
  resolucion: ['resolucion', 'resolution'],
  creada: ['creada', 'created', 'fecha de creacion'],
  horas: ['campo personalizado (total horas incurridas)', 'total horas incurridas'],
  epica: ['campo personalizado (nombre de epica)', 'custom field (epic name)', 'nombre de epica', 'epic name'],
  estado: ['estado', 'status'],
};
const MESES = { ene: 1, jan: 1, feb: 2, mar: 3, abr: 4, apr: 4, may: 5, jun: 6, jul: 7, ago: 8, aug: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12, dec: 12 };

// "24/12/2026 02:24 PM", "24/Dec/26 2:24 PM", "2026-12-24T14:24" → "2026-12-24" ('' if unreadable)
export function fechaJira(v) {
  const s = String(v ?? '').trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})[/.-](\d{1,2}|[A-Za-z]{3})[/.-](\d{2,4})/.exec(s);
  if (!m) return '';
  const mes = /^\d+$/.test(m[2]) ? Number(m[2]) : MESES[m[2].toLowerCase()];
  const anio = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  const dia = Number(m[1]);
  if (!mes || mes > 12 || dia < 1 || dia > 31) return '';
  return `${anio}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

const ESTADO_JIRA = [
  ['done', /^(finalizad|cerrad|resuelt|hecho|done|closed|resolved|complet|terminad|entregad|released)/],
  ['rejected', /^(cancelad|rechazad|descartad|won'?t|no se hara|rejected|declined|abandonad)/],
  ['progress', /^(en curso|en progreso|in progress|en desarrollo|en revision|in review|en pruebas|testing|en test|en proceso)/],
  ['standby', /^(en espera|pausad|on hold|bloquead|blocked|waiting|detenid|suspendid)/],
  ['new', /^(abierta|abierto|por hacer|to do|open|backlog|nueva|nuevo|new|reabierta|reopened|pendiente|en cola|selected for development)/],
];
// Jira status (+ resolution) → Nicole status, or null when it is not recognised
export function estadoDeJira(estado, resolucion = '') {
  const e = sinAcentos(estado);
  const hit = ESTADO_JIRA.find(([, re]) => re.test(e));
  if (hit) return hit[0];
  const r = sinAcentos(resolucion);
  if (r) return /(won'?t|rechaz|descart|duplic|cancel|no se hara|declined)/.test(r) ? 'rejected' : 'done';
  return null;
}
const PRIORIDAD_JIRA = [['Crítica', /^(mas alta|highest|critic|blocker|bloquea)/], ['Alta', /^(alta|high|mayor|major)/], ['Baja', /^(mas baja|lowest|baja|low|menor|minor|trivial)/], ['Media', /^(media|medium|normal)/]];
export const prioridadDeJira = (p) => (PRIORIDAD_JIRA.find(([, re]) => re.test(sinAcentos(p))) || [null])[0];

// Text of the file → { filas, ignoradas, error }. Only epics are kept when the file has an issue-type column.
export function leeJira(texto) {
  const crudo = parseCsv(texto);
  if (!crudo.length) return { filas: [], ignoradas: 0, error: 'The file is empty' };
  const cab = crudo[0].map(sinAcentos);
  const col = (campo) => cab.findIndex((h) => CABECERAS[campo].includes(h));
  const idx = Object.fromEntries(Object.keys(CABECERAS).map((k) => [k, col(k)]));
  const faltan = ['clave', 'resumen', 'estado'].filter((k) => idx[k] < 0);
  if (faltan.length) return { filas: [], ignoradas: 0, error: `Missing columns: ${faltan.map((k) => CABECERAS[k][0]).join(', ')}. Export the epics from Jira as CSV with those columns.` };
  const val = (r, k) => (idx[k] >= 0 ? String(r[idx[k]] ?? '').trim() : '');
  const filas = []; let ignoradas = 0;
  for (const r of crudo.slice(1)) {
    if (idx.tipo >= 0 && !/^(epica|epic)$/.test(sinAcentos(val(r, 'tipo')))) { ignoradas++; continue; }
    const clave = val(r, 'clave').toUpperCase();
    if (!clave) { ignoradas++; continue; }
    filas.push({ clave, resumen: val(r, 'resumen') || val(r, 'epica'), asignado: val(r, 'asignado'), prioridad: val(r, 'prioridad'), resolucion: val(r, 'resolucion'),
      creada: fechaJira(val(r, 'creada')), horas: Number(String(val(r, 'horas')).replace(',', '.')) || 0, estado: val(r, 'estado') });
  }
  return { filas, ignoradas, error: null };
}

// ---------- Plan: what each epic would do against the existing requests ----------
const TERMINAL = ['done', 'rejected'];
export const normalizaTitulo = (t) => sinAcentos(t).replace(/[^a-z0-9]+/g, ' ').trim();
const sinEtiqueta = (t) => normalizaTitulo(String(t ?? '').replace(/^\s*\[[^\]]*\]\s*/, ''));

// Status change rule: Jira drives completion (done / rejected); Nicole keeps its finer states (assigned, planned) while Jira only says "open"
export function decideEstado(actual, deJira) {
  if (!deJira) return { cambia: false, motivo: 'Jira status not recognised' };
  if (actual === deJira) return { cambia: false };
  if (TERMINAL.includes(actual)) return { cambia: false, conflicto: true, motivo: `Nicole has it as ${actual} and Jira says ${deJira}` };
  if (deJira === 'new') return { cambia: false };
  return { cambia: true };
}

// filas: from leeJira · existentes: [{id, titulo, estado, jira_clave}] · returns one action per epic
export function planifica(filas, existentes) {
  const porClave = new Map(existentes.filter((e) => e.jira_clave).map((e) => [String(e.jira_clave).toUpperCase(), e]));
  const sinClave = existentes.filter((e) => !e.jira_clave);
  const vistas = new Set(); const usadas = new Set();
  return filas.map((f) => {
    const base = { clave: f.clave, resumen: f.resumen, estadoJira: f.estado };
    if (vistas.has(f.clave)) return { ...base, accion: 'error', motivo: 'Repeated key in the file' };
    vistas.add(f.clave);
    if (!f.resumen) return { ...base, accion: 'error', motivo: 'The epic has no title' };
    const nuevo = estadoDeJira(f.estado, f.resolucion);
    let e = porClave.get(f.clave); let porTitulo = false;
    if (!e) {
      const t1 = normalizaTitulo(f.resumen); const t2 = sinEtiqueta(f.resumen);
      const cand = sinClave.filter((x) => !usadas.has(x.id) && (normalizaTitulo(x.titulo) === t1 || (t2 && sinEtiqueta(x.titulo) === t2)));
      if (cand.length > 1) return { ...base, accion: 'error', motivo: `Matches ${cand.length} requests by title (${cand.map((x) => `#${x.id}`).join(', ')}). Add the Jira key to the right one` };
      if (cand.length === 1) { e = cand[0]; porTitulo = true; usadas.add(e.id); }
    }
    if (!e) return { ...base, accion: 'crear', estadoNuevo: nuevo || 'new', prioridad: prioridadDeJira(f.prioridad) || 'Media', motivo: nuevo ? '' : `Status “${f.estado}” not recognised: created as New` };
    const d = decideEstado(e.estado, nuevo);
    const r = { ...base, id: e.id, titulo: e.titulo, estadoActual: e.estado, porTitulo };
    if (d.conflicto) return { ...r, accion: 'conflicto', motivo: d.motivo, vincula: porTitulo };
    if (d.cambia) return { ...r, accion: 'actualizar', estadoNuevo: nuevo, vincula: porTitulo };
    if (porTitulo) return { ...r, accion: 'vincular', motivo: d.motivo || 'Same request found by title: the Jira key is saved' };
    return { ...r, accion: 'sin_cambios', motivo: d.motivo || '' };
  });
}
export const resumenPlan = (plan) => plan.reduce((o, p) => ({ ...o, [p.accion]: (o[p.accion] || 0) + 1 }), { crear: 0, actualizar: 0, vincular: 0, sin_cambios: 0, conflicto: 0, error: 0 });
