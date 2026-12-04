// Unit tests of the automatic assignment (public/js/asignacion.js): skills needed, window, capacity, absences and batch order.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { skillsRequeridas, ventana, evalua, proponeAsignaciones, lineasDePropuesta } from '../public/js/asignacion.js';

const HOY = '2027-01-04'; // Monday
const SKILLS = [{ id: 1, nombre: 'Playwright', activo: 1 }, { id: 2, nombre: 'GenAI', activo: 1 }, { id: 3, nombre: 'Tosca', activo: 1 }, { id: 4, nombre: 'AI', activo: 1 }];
const PERSONAS = [{ id: 1, nombre: 'Ana', activo: 1, capacidad: 100 }, { id: 2, nombre: 'Beto', activo: 1, capacidad: 100 }, { id: 3, nombre: 'Cris', activo: 1, capacidad: 50 }];
const PS = [
  { persona_id: 1, skill_id: 1, nivel: 3 }, { persona_id: 1, skill_id: 2, nivel: 1 },
  { persona_id: 2, skill_id: 2, nivel: 3 },
  { persona_id: 3, skill_id: 3, nivel: 2 },
];
// 20 working days: 10 days of effort = 50% of one person
const D = (o) => ({ id: 1, titulo: 'Request', estado: 'new', prioridad: 'Media', skills: [], personas: [], tecnologias: '', esfuerzo_estimado: 10, fecha_inicio: '2027-01-04', fecha_fin: '2027-01-29', ...o });
const base = { personas: PERSONAS, skills: SKILLS, personaSkills: PS, ausencias: {}, hoy: HOY };
const propone = (demandas, o = {}) => proponeAsignaciones({ demandas, ...base, ...o });

test('skillsRequeridas: las elegidas y las nombradas en tecnologías o título, sin falsos positivos por trozos', () => {
  assert.deepEqual(skillsRequeridas(D({ skills: [3] }), SKILLS).map((s) => s.id), [3]);
  assert.deepEqual(skillsRequeridas(D({ tecnologias: 'Playwright, GenAI' }), SKILLS).map((s) => s.id), [1, 2]);
  assert.deepEqual(skillsRequeridas(D({ titulo: 'PoC con Playwright' }), SKILLS).map((s) => s.id), [1]);
  assert.deepEqual(skillsRequeridas(D({ tecnologias: 'GenAI' }), SKILLS).map((s) => s.id), [2], '«AI» no se detecta dentro de «GenAI»');
  assert.deepEqual(skillsRequeridas(D({ skills: [1, 2], tecnologias: 'Playwright' }), SKILLS).map((s) => s.id), [1, 2]);
});

test('ventana: fechas de la request, supuestos y fecha de fin pasada', () => {
  const v = ventana(D(), HOY);
  assert.equal(v.a, '2027-01-04');
  assert.equal(v.b, '2027-01-29');
  assert.equal(Math.round(v.necesaria), 50);
  assert.deepEqual(v.supuestos, []);
  const sin = ventana(D({ esfuerzo_estimado: null, fecha_inicio: null, fecha_fin: null }), HOY);
  assert.equal(sin.esfuerzo, 5);
  assert.equal(sin.supuestos.length, 2, 'esfuerzo y fecha de fin supuestos');
  assert.equal(sin.b, '2027-01-18', '10 días laborables desde el lunes 4');
  assert.ok(ventana(D({ fecha_inicio: '2026-12-01', fecha_fin: '2026-12-31' }), HOY).error);
});

test('asigna a quien tiene la skill y capacidad libre', () => {
  const [p] = propone([D({ skills: [1] })]);
  assert.equal(p.estado, 'asignable');
  assert.deepEqual(p.lineas.map((l) => l.nombre), ['Ana']);
  assert.equal(p.lineas[0].dedicacion, 50);
  assert.match(lineasDePropuesta(p)[0].funcion, /Auto-assigned: Playwright/);
});

test('cubre varias skills con la persona que más aporta (por nivel)', () => {
  const [p] = propone([D({ skills: [1, 2] })]);
  assert.equal(p.estado, 'asignable');
  assert.deepEqual(p.lineas.map((l) => l.nombre), ['Ana'], 'Ana tiene las dos');
});

test('reparte entre dos personas cuando ninguna tiene las dos skills', () => {
  const [p] = propone([D({ skills: [2, 3], esfuerzo_estimado: 20 })]);
  // 20 días en 20 días laborables = 100%: Cris (50% de capacidad) no llega sola, pero 2 personas a 50% cada una sí
  assert.equal(p.estado, 'asignable');
  assert.deepEqual(p.lineas.map((l) => l.nombre).sort(), ['Beto', 'Cris']);
  assert.ok(p.lineas.every((l) => l.dedicacion === 50));
});

test('la carga ya planificada reduce la capacidad: propuesta parcial si falta una skill', () => {
  const ocupada = D({ id: 9, estado: 'progress', skills: [], personas: [{ persona_id: 1, dedicacion: 80, inicio: '2027-01-04', fin: '2027-01-29' }] });
  const [p] = propone([ocupada, D({ skills: [1, 2] })]);
  assert.equal(p.estado, 'parcial', 'Ana solo tiene 20% libre; Beto cubre GenAI pero nadie con capacidad cubre Playwright');
  assert.deepEqual(p.lineas.map((l) => l.nombre), ['Beto']);
  assert.deepEqual(p.faltan, ['Playwright']);
  assert.match(p.motivos[0], /Playwright/);
});

test('las ausencias restan capacidad: toda la ventana de vacaciones deja a la persona fuera', () => {
  const dias = {};
  for (const d of ['04', '05', '06', '07', '08', '11', '12', '13', '14', '15', '18', '19', '20', '21', '22', '25', '26', '27', '28', '29']) dias[`2027-01-${d}`] = 'vacaciones';
  const [p] = propone([D({ skills: [1] })], { ausencias: { 1: dias } });
  assert.equal(p.estado, 'no');
  assert.match(p.motivos[0], /Ana has 0% free/);
});

test('sin skills, sin nadie con la skill o con la fecha pasada no se asigna', () => {
  assert.match(propone([D()])[0].motivos[0], /No skills defined/);
  assert.match(propone([D({ skills: [3], esfuerzo_estimado: 20 })])[0].motivos[0], /Cris has 50% free/);
  assert.match(propone([D({ skills: [3] }), D({ id: 2, skills: [3] })], { personaSkills: [] })[0].motivos[0], /Nobody in the team has: Tosca/);
  assert.match(propone([D({ skills: [1], fecha_inicio: '2026-12-01', fecha_fin: '2026-12-31' })])[0].motivos[0], /already passed/);
});

test('lote: por prioridad y lo propuesto cuenta como carga para las siguientes', () => {
  const lote = [D({ id: 1, skills: [1], prioridad: 'Baja' }), D({ id: 2, skills: [1], prioridad: 'Crítica' }), D({ id: 3, skills: [1], prioridad: 'Alta' })];
  const r = propone(lote);
  assert.deepEqual(r.map((p) => p.demanda_id), [2, 3, 1], 'Crítica, Alta, Baja');
  assert.equal(r[0].estado, 'asignable');
  assert.equal(r[1].estado, 'asignable', 'Ana aún tiene 50% libre');
  assert.equal(r[2].estado, 'no', 'Ana ya está completa con las dos anteriores');
});

test('solo propone requests nuevas, sin líneas y no archivadas', () => {
  const r = propone([D({ id: 1, skills: [1], estado: 'assigned' }), D({ id: 2, skills: [1], archivada: 1 }), D({ id: 3, skills: [1], personas: [{ persona_id: 2 }] }), D({ id: 4, skills: [1] })]);
  assert.deepEqual(r.map((p) => p.demanda_id), [4]);
  assert.equal(evalua(D({ skills: [1] }), { trabajo: [], ...base }).estado, 'asignable');
});
