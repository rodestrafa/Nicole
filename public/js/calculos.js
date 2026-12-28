// Cálculos del frontal sin interfaz: filtros, carga del equipo y resumen de Inicio.
// Sin dependencias del navegador, para probarlos con `node --test` (tests/calculos.test.mjs).

export const sinT = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// Requests que ocupan al equipo: ni terminadas ni aparcadas (Standby no consume capacidad hasta que se retome)
export const ocupa = (d) => d.estado !== 'done' && d.estado !== 'standby' && d.estado !== 'rejected';

// ---------- Filtros de requests ----------
// Filtros que comparan un valor de la request con el elegido
const FILTRO_IGUAL = {
  estado: (d) => d.estado,
  tipo: (d) => d.tipo,
  sector: (d) => d.sector,
  family: (d) => d.client_family,
  cliente: (d) => String(d.cliente_id),
  manager: (d) => String(d.manager_id),
  prioridad: (d) => d.prioridad,
  pais: (d) => d.pais || 'España',
};
// Filtros sobre listas o texto
const FILTRO_CONTIENE = {
  agencia: (d, v) => d.agencias.includes(v),
  persona: (d, v) => d.personas.some((p) => String(p.persona_id) === v),
  tecnologia: (d, v) => sinT(d.tecnologias).split(/\s*,\s*/).includes(sinT(v)),
  q: (d, v) => sinT(`${d.titulo} ${d.descripcion} ${d.cliente} ${d.proyecto} ${d.tecnologias} ${d.sponsor} ${d.id}`).includes(sinT(v)),
};
function cumple(d, k, v) {
  if (!v) return true;
  if (Object.hasOwn(FILTRO_IGUAL, k)) return FILTRO_IGUAL[k](d) === v;
  if (Object.hasOwn(FILTRO_CONTIENE, k)) return FILTRO_CONTIENE[k](d, v);
  return true; // claves desconocidas (vistas guardadas antiguas) no filtran
}
export const pasa = (d, f) => Object.entries(f).every(([k, v]) => cumple(d, k, v));

// ---------- Fechas ----------
export const isoD = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const aFecha = (s) => new Date(`${s}T00:00:00`);
// Fechas de una línea: las suyas o, si no tiene, las de la request
export const fechasLinea = (dp, d) => ({ a: dp.inicio || d.fecha_inicio, b: dp.fin || d.fecha_fin });
const laborables = (a, b) => { let n = 0; for (let d = new Date(a); d <= b; d.setDate(d.getDate() + 1)) if (d.getDay() % 6) n++; return n; };

// ---------- Capacidad ----------
// Carga mensual de cada persona = Σ dedicación × (días laborables de la línea en ese mes / días laborables del mes).
// Dedicación: la indicada en la línea o, si no, jornadas / días laborables de la línea. Cuentan las requests no Done.
function dedicacion(dp, totalLab) {
  if (dp.dedicacion != null) return dp.dedicacion;
  return dp.jornadas ? Math.min(100, (dp.jornadas / totalLab) * 100) : 0;
}
function repartePorMeses(fila, d, a, b, ded, meses) {
  meses.forEach((mi, i) => {
    const mf = new Date(mi.getFullYear(), mi.getMonth() + 1, 0);
    const ia = a > mi ? a : mi, ib = b < mf ? b : mf;
    if (ia > ib) return;
    const pct = ded * (laborables(ia, ib) / Math.max(1, laborables(mi, mf)));
    fila[i].pct += pct;
    fila[i].demandas.push(`${d.titulo} (${Math.round(pct)}%)`);
  });
}
export function cargaPersonas(demandas, personas, meses) {
  const out = {};
  for (const p of personas) out[p.id] = meses.map(() => ({ pct: 0, demandas: [] }));
  const sinPlan = {};
  for (const d of demandas.filter(ocupa)) {
    for (const dp of d.personas.filter((x) => out[x.persona_id])) {
      const fl = fechasLinea(dp, d);
      if (!fl.a || !fl.b) { sinPlan[dp.persona_id] = (sinPlan[dp.persona_id] || 0) + (Number(dp.jornadas) || 0); continue; }
      const a = aFecha(fl.a), b = aFecha(fl.b);
      const ded = dedicacion(dp, Math.max(1, laborables(a, b)));
      if (ded) repartePorMeses(out[dp.persona_id], d, a, b, ded, meses);
    }
  }
  return { out, sinPlan };
}
// Carga media del equipo en un mes (índice i), en % de su capacidad total; null si nadie tiene capacidad
export function cargaEquipo(personas, out, i) {
  const cap = personas.reduce((s, p) => s + (p.capacidad || 0), 0);
  return cap ? Math.round((personas.reduce((s, p) => s + Math.min(out[p.id][i].pct, 999), 0) / cap) * 100) : null;
}

// ---------- Weekly capacity ----------
// Load of a person in a week = Σ line dedication × (working days of the line in that week / 5), in % of a full-time week.
// Capacity of the week = person capacity × (5 − days off) / 5. Days off come from the absences ({ [persona_id]: { [day]: type } }).
export const lunesDe = (d) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
export const semanasDesde = (lunes, n) => Array.from({ length: n }, (_, i) => new Date(lunes.getFullYear(), lunes.getMonth(), lunes.getDate() + 7 * i));
export const diasLaborablesSemana = (lunes) => Array.from({ length: 5 }, (_, i) => isoD(new Date(lunes.getFullYear(), lunes.getMonth(), lunes.getDate() + i)));
// ISO 8601 week number of the week that starts on `lunes`
export function numeroSemana(lunes) {
  const jueves = new Date(Date.UTC(lunes.getFullYear(), lunes.getMonth(), lunes.getDate() + 3));
  const enero4 = new Date(Date.UTC(jueves.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((jueves - enero4) / 864e5 - 3 + ((enero4.getUTCDay() + 6) % 7)) / 7);
}
function celdaSemana(p, dias, aus) {
  const tipos = dias.map((d) => aus?.[d]).filter(Boolean);
  return { pct: 0, demandas: [], ausentes: tipos.length, tipos: [...new Set(tipos)], capacidad: (p.capacidad || 0) * ((5 - tipos.length) / 5), libre: 0 };
}
// % of a full-time week that a line takes in the week made of `dias` (0 when it does not touch it)
function cargaLineaSemana(dp, fl, dias) {
  const n = dias.filter((x) => x >= fl.a && x <= fl.b).length;
  if (!n) return 0;
  return (dedicacion(dp, Math.max(1, laborables(aFecha(fl.a), aFecha(fl.b)))) * n) / 5;
}
export function cargaSemanal(demandas, personas, semanas, ausencias = {}) {
  const dias = semanas.map(diasLaborablesSemana);
  const out = {};
  const sinPlan = {};
  for (const p of personas) out[p.id] = dias.map((d) => celdaSemana(p, d, ausencias[p.id]));
  for (const d of demandas.filter(ocupa)) {
    for (const dp of d.personas.filter((x) => out[x.persona_id])) {
      const fl = fechasLinea(dp, d);
      if (!fl.a || !fl.b) { sinPlan[dp.persona_id] = (sinPlan[dp.persona_id] || 0) + (Number(dp.jornadas) || 0); continue; }
      dias.forEach((ds, i) => {
        const pct = cargaLineaSemana(dp, fl, ds);
        if (!pct) return;
        out[dp.persona_id][i].pct += pct;
        out[dp.persona_id][i].demandas.push(`${d.titulo} (${Math.round(pct)}%)`);
      });
    }
  }
  for (const celdas of Object.values(out)) for (const c of celdas) c.libre = Math.max(0, c.capacidad - c.pct);
  return { out, sinPlan };
}
// Team load in week i, in % of the team capacity of that week (days off included); null when nobody has capacity
export function cargaEquipoSemana(personas, out, i) {
  const cap = personas.reduce((s, p) => s + out[p.id][i].capacidad, 0);
  return cap ? Math.round((personas.reduce((s, p) => s + out[p.id][i].pct, 0) / cap) * 100) : null;
}

// ---------- Inicio ----------
// Cifras de la portada a partir de las requests (sin archivar), el equipo y las líneas pendientes de estimar del usuario
export function resumenInicio(l, personas, pendientes, hoy, ahora = new Date()) {
  const vivas = l.filter((d) => d.estado !== 'done');
  const en30 = new Date(ahora.getTime() + 30 * 864e5).toISOString().slice(0, 10);
  const acaban = vivas.filter((d) => ocupa(d) && d.fecha_fin && d.fecha_fin <= en30).sort((a, b) => a.fecha_fin.localeCompare(b.fecha_fin));
  const curso = l.filter((d) => d.estado === 'progress');
  const per = personas.filter((p) => p.activo);
  const { out } = cargaPersonas(l, per, [new Date(ahora.getFullYear(), ahora.getMonth(), 1)]);
  return {
    vivas, acaban, curso,
    pocs: vivas.filter((d) => d.tipo === 'poc').length,
    nuevas: l.filter((d) => d.estado === 'new'),
    porEstimar: l.filter((d) => d.estado === 'assigned'),
    coste: curso.reduce((s, d) => s + (d.coste?.total || 0), 0),
    vencidas: acaban.some((d) => d.fecha_fin < hoy),
    personas: per.length,
    carga: cargaEquipo(per, out, 0),
    pendientes: pendientes.length,
  };
}
const nivelCarga = (c) => (c > 100 ? 'bad' : c > 85 ? 'warn' : 'ok');
// Tarjetas de indicadores: [título, número, subtítulo, enlace, color]
export function kpisInicio(r, permisos, eur) {
  return [
    ['Open requests', r.vivas.length, `${r.pocs} PoCs`, '#/demandas'],
    ['New to assign', r.nuevas.length, permisos.asignar ? 'waiting for you to assign' : 'not assigned yet', '#/kanban', r.nuevas.length ? 'warn' : ''],
    ['To estimate', r.porEstimar.length, r.pendientes ? `${r.pendientes} lines are yours` : 'assigned, pending estimate', '#/kanban', r.pendientes ? 'warn' : ''],
    ['In progress', r.curso.length, permisos.costes && r.coste ? `${eur(r.coste)} estimated cost` : 'being built', '#/gantt', 'ok'],
    ['Ending in 30 days', r.acaban.length, r.vencidas ? 'some are overdue' : 'by end date', '#/gantt', r.vencidas ? 'bad' : ''],
    ...(r.carga != null ? [['Team load this month', `${r.carga}%`, `${r.personas} people`, '#/capacidad', nivelCarga(r.carga)]] : []),
  ];
}
