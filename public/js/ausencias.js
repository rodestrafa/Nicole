// Absences (vacation, sick leave...) shared by the browser and the API: types, date helpers and the range toggle logic.
// No browser dependencies, so it is covered by `node --test` (tests/ausencias.test.mjs).

// [key, English label]. The key is what is stored; colours live in styles.css (--a-<key>).
export const TIPOS_AUSENCIA = [
  ['vacaciones', 'Vacation'], ['baja', 'Sick leave'], ['formacion', 'Training'], ['permiso', 'Permission'], ['sin_sueldo', 'Unpaid leave'],
  ['asuntos_propios', 'Personal days'], ['compensado', 'Compensatory'], ['ausencia_legal', 'Legal absence'], ['otros', 'Other'],
];
export const CLAVES_AUSENCIA = TIPOS_AUSENCIA.map(([k]) => k);
export const tipoAusencia = (k) => (TIPOS_AUSENCIA.find((x) => x[0] === k) || [k, k || '—'])[1];
// Sick leave is private: only its owner and the admin see it; everyone else sees a generic «Other»
export const TIPO_PRIVADO = 'baja';
export const TIPO_GENERICO = 'otros';

const utc = (iso) => new Date(`${iso}T00:00:00Z`);
export const esFechaIso = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s)) && utc(s).toISOString().slice(0, 10) === s;
export const esLaborableIso = (iso) => { const d = utc(iso).getUTCDay(); return d !== 0 && d !== 6; };
export function sumaDiasIso(iso, n) { const d = utc(iso); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

// Working days (Mon-Fri) between two dates, both included, in any order
export function rangoLaborable(a, b) {
  const [x, y] = a <= b ? [a, b] : [b, a];
  const out = [];
  for (let d = x; d <= y; d = sumaDiasIso(d, 1)) if (esLaborableIso(d)) out.push(d);
  return out;
}

// Applies a type to the working days of a range. If every day of the range already has that type, the range is cleared instead (toggle).
export function aplicaRango(dias, tipo, a, b) {
  const rango = rangoLaborable(a, b);
  const quitar = rango.length > 0 && rango.every((d) => dias[d] === tipo);
  const out = { ...dias };
  for (const d of rango) { if (quitar) delete out[d]; else out[d] = tipo; }
  return out;
}

// { vacaciones: 22, baja: 2 } for a { day: type } map
export function resumenPorTipo(dias) {
  const out = {};
  for (const t of Object.values(dias)) out[t] = (out[t] || 0) + 1;
  return out;
}

// Rows [{ persona_id, dia, tipo }] → { [persona_id]: { [dia]: tipo } }
export function indexaAusencias(filas) {
  const out = {};
  for (const f of filas || []) (out[f.persona_id] ||= {})[f.dia] = f.tipo;
  return out;
}

// API side: validates the { day: type } map of one year. Weekends are ignored. Returns { dias } or { error }.
export function validaDias(anio, dias) {
  if (!Number.isInteger(anio) || anio < 2000 || anio > 2100) return { error: 'Invalid year' };
  if (!dias || typeof dias !== 'object' || Array.isArray(dias)) return { error: 'Days must be an object { date: type }' };
  const entradas = Object.entries(dias);
  if (entradas.length > 400) return { error: 'Too many days' };
  const out = {};
  for (const [dia, tipo] of entradas) {
    if (!esFechaIso(dia) || !dia.startsWith(`${anio}-`)) return { error: `Invalid date for ${anio}: ${String(dia).slice(0, 12)}` };
    if (!CLAVES_AUSENCIA.includes(tipo)) return { error: `Unknown absence type: ${String(tipo).slice(0, 20)}` };
    if (esLaborableIso(dia)) out[dia] = tipo;
  }
  return { dias: out };
}
