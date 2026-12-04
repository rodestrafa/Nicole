// Automatic assignment of unassigned requests (status New, no lines) from the skills of the team and their free capacity.
// Pure functions: the API (functions/api) uses them to propose and apply, and tests/asignacion.test.mjs covers them.
//
// How a request is evaluated:
//  1. Skills needed = the ones chosen on the request + any active skill named in its technologies or title.
//  2. Window = the request dates (start never before today). Without end date: the effort at 50% dedication. Without effort: 5 days.
//  3. For each person with at least one needed skill: free capacity = average over the window weeks of
//     (capacity − days off − load of the lines already planned), in % of a full-time week.
//  4. Looks for the smallest team (1 to 3 people) that covers every needed skill, where each person has free capacity
//     for an equal share of the effort. If nobody covers everything, it proposes the best partial team.
//  5. Requests are handled by priority, and what is proposed for one counts as load for the next ones.
import { cargaSemanal, lunesDe, semanasDesde, isoD, aFecha, sinT } from './calculos.js';
import { esLaborableIso, sumaDiasIso } from './ausencias.js';

export const NIVELES = [[1, 'Basic'], [2, 'Intermediate'], [3, 'Expert']];
export const nivelNombre = (n) => (NIVELES.find((x) => x[0] === Number(n)) || NIVELES[0])[1];
export const AJUSTE = { esfuerzoPorDefecto: 5, dedicacionSupuesta: 50, maxPersonas: 3, maxSemanas: 26 };
const ORDEN_PRIO = { 'Crítica': 0, Alta: 1, Media: 2, Baja: 3 };

// ---------- Skills needed ----------
const escapa = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function nombrada(nombre, texto) {
  const n = sinT(nombre).trim();
  return n.length >= 2 && new RegExp(`(^|[^a-z0-9])${escapa(n)}($|[^a-z0-9])`).test(texto);
}
export function skillsRequeridas(d, skills) {
  const elegidas = new Set((d.skills || []).map(Number));
  const texto = sinT(`${d.tecnologias || ''} ${d.titulo || ''}`);
  return skills.filter((s) => elegidas.has(s.id) || (s.activo && nombrada(s.nombre, texto)));
}

// ---------- Window and effort ----------
function sumaLaborables(iso, n) {
  let d = iso;
  for (let left = n; left > 0;) { d = sumaDiasIso(d, 1); if (esLaborableIso(d)) left--; }
  return d;
}
export function laborablesEntre(a, b) {
  let n = 0;
  for (let d = a; d <= b; d = sumaDiasIso(d, 1)) if (esLaborableIso(d)) n++;
  return n;
}
// { a, b, esfuerzo, necesaria (% of a full-time week for one person), supuestos } or { error }
export function ventana(d, hoy) {
  const supuestos = [];
  let esfuerzo = Number(d.esfuerzo_estimado);
  if (!(esfuerzo > 0)) { esfuerzo = AJUSTE.esfuerzoPorDefecto; supuestos.push(`no estimate: ${esfuerzo} days assumed`); }
  const a = d.fecha_inicio && d.fecha_inicio > hoy ? d.fecha_inicio : hoy;
  let b = d.fecha_fin;
  if (!b) {
    const dias = Math.ceil(esfuerzo / (AJUSTE.dedicacionSupuesta / 100));
    b = sumaLaborables(a, dias);
    supuestos.push(`no end date: ${dias} working days assumed (${AJUSTE.dedicacionSupuesta}% dedication)`);
  }
  if (b < a) return { error: 'The end date has already passed' };
  return { a, b, esfuerzo, necesaria: Math.min(100, (esfuerzo / Math.max(1, laborablesEntre(a, b))) * 100), supuestos };
}

// ---------- Availability and candidates ----------
const media = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);
// Average free capacity (% of a full-time week) of each person during the window
function disponibilidad(trabajo, personas, v, ausencias) {
  const lunes = lunesDe(aFecha(v.a));
  const dias = Math.round((aFecha(v.b) - lunes) / 864e5);
  const n = Math.min(AJUSTE.maxSemanas, Math.floor(dias / 7) + 1);
  const { out } = cargaSemanal(trabajo, personas, semanasDesde(lunes, n), ausencias);
  return Object.fromEntries(personas.map((p) => [p.id, media(out[p.id].map((c) => c.libre))]));
}
function candidatas(personas, requeridas, personaSkills) {
  return personas.filter((p) => p.activo).map((persona) => {
    const mias = personaSkills.filter((x) => x.persona_id === persona.id);
    const cubre = requeridas.filter((r) => mias.some((x) => x.skill_id === r.id))
      .map((r) => ({ id: r.id, nombre: r.nombre, nivel: Number(mias.find((x) => x.skill_id === r.id).nivel) || 1 }));
    return { persona, cubre, libre: 0 };
  }).filter((c) => c.cubre.length);
}

// ---------- Choosing the team ----------
// Greedy cover: each step takes the person who adds the most (level-weighted) uncovered skills, then the one with more free capacity
function cubre(cands, requeridas, max) {
  const pendientes = new Set(requeridas.map((r) => r.id));
  const elegidas = [];
  while (pendientes.size && elegidas.length < max) {
    const ganancia = (c) => c.cubre.filter((s) => pendientes.has(s.id)).reduce((t, s) => t + s.nivel, 0);
    const mejor = cands.filter((c) => !elegidas.includes(c) && ganancia(c) > 0).sort((x, y) => ganancia(y) - ganancia(x) || y.libre - x.libre)[0];
    if (!mejor) break;
    elegidas.push(mejor);
    mejor.cubre.forEach((s) => pendientes.delete(s.id));
  }
  return { elegidas, faltan: requeridas.filter((r) => pendientes.has(r.id)) };
}
// Smallest team of exactly k people where everyone has room for 1/k of the effort; if none covers everything, the one that covers the most
function mejorEquipo(cands, requeridas, necesaria) {
  let mejor = { elegidas: [], faltan: requeridas };
  for (let k = 1; k <= AJUSTE.maxPersonas; k++) {
    const r = cubre(cands.filter((c) => c.libre >= necesaria / k), requeridas, k);
    if (r.elegidas.length !== k) continue; // the share assumes exactly k people
    if (!r.faltan.length) return r;
    if (r.faltan.length < mejor.faltan.length) mejor = r;
  }
  return mejor;
}

// ---------- One request ----------
function motivosSinEquipo(cands, requeridas, necesaria) {
  if (!cands.length) return [`Nobody in the team has: ${requeridas.map((r) => r.nombre).join(', ')}`];
  const mejor = [...cands].sort((a, b) => b.libre - a.libre)[0];
  return [`Nobody with these skills has enough free capacity: ${mejor.persona.nombre} has ${Math.round(mejor.libre)}% free and about ${Math.round(necesaria)}% is needed`];
}
function motivosParciales(faltan, cands) {
  return faltan.map((s) => (cands.some((c) => c.cubre.some((x) => x.id === s.id))
    ? `${s.nombre}: the people who have it do not have enough free capacity`
    : `${s.nombre}: nobody in the team has it`));
}
export function evalua(d, { trabajo, personas, skills, personaSkills, ausencias, hoy }) {
  const base = { demanda_id: d.id, titulo: d.titulo, prioridad: d.prioridad, estado: 'no', skills: [], lineas: [], faltan: [], motivos: [], supuestos: [], ventana: null };
  const requeridas = skillsRequeridas(d, skills);
  base.skills = requeridas.map((r) => r.nombre);
  if (!requeridas.length) return { ...base, motivos: ['No skills defined: choose the skills needed on the request (or name them in its technologies)'] };
  const v = ventana(d, hoy);
  if (v.error) return { ...base, motivos: [v.error] };
  const cands = candidatas(personas, requeridas, personaSkills);
  const libre = disponibilidad(trabajo, cands.map((c) => c.persona), v, ausencias);
  cands.forEach((c) => { c.libre = libre[c.persona.id]; });
  const equipo = mejorEquipo(cands, requeridas, v.necesaria);
  const ventanaOut = { a: v.a, b: v.b, esfuerzo: v.esfuerzo };
  if (!equipo.elegidas.length) return { ...base, supuestos: v.supuestos, ventana: ventanaOut, faltan: base.skills, motivos: motivosSinEquipo(cands, requeridas, v.necesaria) };
  const share = v.necesaria / equipo.elegidas.length;
  return { ...base, estado: equipo.faltan.length ? 'parcial' : 'asignable', supuestos: v.supuestos, ventana: ventanaOut, faltan: equipo.faltan.map((s) => s.nombre),
    motivos: motivosParciales(equipo.faltan, cands),
    lineas: equipo.elegidas.map((c) => ({ persona_id: c.persona.id, nombre: c.persona.nombre, skills: c.cubre.map((s) => s.nombre), libre: Math.round(c.libre), dedicacion: Math.round(share) })) };
}

// ---------- All unassigned requests ----------
const porPrioridad = (a, b) => (ORDEN_PRIO[a.prioridad] ?? 9) - (ORDEN_PRIO[b.prioridad] ?? 9) || (a.fecha_fin || '9').localeCompare(b.fecha_fin || '9') || a.id - b.id;
export const sinAsignar = (d) => d.estado === 'new' && !d.archivada && !d.personas.length;

// demandas: every open request with its lines (they are the current load). Returns one proposal per unassigned request.
export function proponeAsignaciones({ demandas, personas, skills, personaSkills, ausencias = {}, hoy = isoD(new Date()) }) {
  const trabajo = [...demandas];
  const out = [];
  for (const d of demandas.filter(sinAsignar).sort(porPrioridad)) {
    const p = evalua(d, { trabajo, personas, skills, personaSkills, ausencias, hoy });
    out.push(p);
    // What is proposed counts as load for the next requests
    if (p.lineas.length) trabajo.push({ ...d, estado: 'assigned', personas: p.lineas.map((l) => ({ persona_id: l.persona_id, dedicacion: l.dedicacion, inicio: p.ventana.a, fin: p.ventana.b, jornadas: null })) });
  }
  return out;
}

// Lines to save for a proposal. Days and dates stay empty: each person estimates their own line.
export const lineasDePropuesta = (p) => p.lineas.map((l) => ({ persona_id: l.persona_id, agencia_id: '', funcion: `Auto-assigned: ${l.skills.join(', ')}`.slice(0, 400), jornadas: null, dedicacion: null, inicio: '', fin: '' }));
