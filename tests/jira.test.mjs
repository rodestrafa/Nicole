// Pruebas de la importación de épicas de Jira (public/js/jira.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, leeJira, fechaJira, estadoDeJira, prioridadDeJira, decideEstado, planifica, resumenPlan } from '../public/js/jira.js';

const CAB = 'Tipo de Incidencia,Clave de incidencia,ID de la incidencia,Resumen,Persona asignada,Prioridad,Resolución,Creada,Campo personalizado (Total horas incurridas),Campo personalizado (Nombre de épica),Estado';
const CSV = `\uFEFF${CAB}
Épica,QSAGI1-272,18118919,Genoma,,Media,,24/12/2026 02:24 PM,0.0,[AI-Native-QS] Genoma,Abierta
Épica,QSAGI1-231,18074180,"[Rules Engine] Epic - Comparación, y ""Data Quality""",jgagalla,Alta,,17/12/2026 12:46 PM,2.5,x,En curso
Historia,QSAGI1-300,1,Una historia,,Media,,01/01/2026 10:00 AM,0.0,,Abierta
Épica,QSAGI1-9,9,Terminada,,Baja,Hecho,01/02/2026 10:00 AM,0.0,,Finalizada
`;

test('parseCsv: comillas, comas dentro del campo, comillas dobles y saltos de línea', () => {
  const r = parseCsv('a,b,c\r\n1,"x, y","dice ""hola"""\r\n"línea 1\nlínea 2",2,3\r\n');
  assert.deepEqual(r, [['a', 'b', 'c'], ['1', 'x, y', 'dice "hola"'], ['línea 1\nlínea 2', '2', '3']]);
  assert.deepEqual(parseCsv('a;b\n1;2'), [['a', 'b'], ['1', '2']]);
  assert.deepEqual(parseCsv(''), []);
});
test('fechaJira: formatos de Jira en español e inglés', () => {
  assert.equal(fechaJira('24/12/2026 02:24 PM'), '2026-12-24'); assert.equal(fechaJira('24/Dec/26 2:24 PM'), '2026-12-24');
  assert.equal(fechaJira('2026-12-24T14:24:00'), '2026-12-24'); assert.equal(fechaJira('basura'), '');
});
test('estado y prioridad de Jira se traducen; lo desconocido es null', () => {
  for (const [j, n] of [['Abierta', 'new'], ['Por hacer', 'new'], ['En curso', 'progress'], ['In Progress', 'progress'], ['Finalizada', 'done'], ['Cerrada', 'done'], ['Done', 'done'], ['En espera', 'standby'], ['Cancelada', 'rejected']]) assert.equal(estadoDeJira(j), n, j);
  assert.equal(estadoDeJira('Raro'), null); assert.equal(estadoDeJira('Raro', 'Hecho'), 'done'); assert.equal(estadoDeJira('Raro', "Won't Do"), 'rejected');
  assert.equal(prioridadDeJira('Alta'), 'Alta'); assert.equal(prioridadDeJira('Más alta'), 'Crítica'); assert.equal(prioridadDeJira('Highest'), 'Crítica');
  assert.equal(prioridadDeJira('Media'), 'Media'); assert.equal(prioridadDeJira('Más baja'), 'Baja'); assert.equal(prioridadDeJira('???'), null);
});
test('leeJira: solo épicas, con BOM, acentos y comillas', () => {
  const r = leeJira(CSV);
  assert.equal(r.error, null); assert.equal(r.filas.length, 3); assert.equal(r.ignoradas, 1);
  assert.equal(r.filas[1].resumen, '[Rules Engine] Epic - Comparación, y "Data Quality"'); assert.equal(r.filas[1].horas, 2.5); assert.equal(r.filas[1].creada, '2026-12-17');
  assert.equal(r.filas[2].resolucion, 'Hecho');
});
test('leeJira: errores claros si falta una columna o el archivo está vacío', () => {
  assert.match(leeJira('a,b\n1,2').error, /Missing columns/); assert.match(leeJira('').error, /empty/);
});
test('decideEstado: Jira manda en lo terminado y Nicole conserva sus estados intermedios', () => {
  assert.deepEqual(decideEstado('planned', 'done'), { cambia: true });
  assert.deepEqual(decideEstado('assigned', 'new'), { cambia: false });
  assert.deepEqual(decideEstado('progress', 'new'), { cambia: false });
  assert.equal(decideEstado('new', 'progress').cambia, true); assert.equal(decideEstado('standby', 'progress').cambia, true);
  assert.equal(decideEstado('done', 'new').conflicto, true); assert.equal(decideEstado('done', 'progress').conflicto, true); assert.equal(decideEstado('done', 'rejected').conflicto, true);
  assert.equal(decideEstado('done', 'done').cambia, false); assert.equal(decideEstado('new', null).cambia, false);
});
test('planifica: crea lo que no existe, actualiza por clave, vincula por título y no toca lo demás', () => {
  const filas = leeJira(CSV).filas;
  const existentes = [
    { id: 1, titulo: 'Genoma', estado: 'planned', jira_clave: null },                 // por título → vincular
    { id: 2, titulo: 'Regla', estado: 'progress', jira_clave: 'QSAGI1-231' },          // por clave, Jira En curso: sin cambios
    { id: 3, titulo: 'Terminada', estado: 'progress', jira_clave: 'qsagi1-9' },        // clave en minúsculas, Jira Finalizada → actualizar
  ];
  const plan = planifica(filas, existentes);
  assert.deepEqual(plan.map((p) => p.accion), ['vincular', 'sin_cambios', 'actualizar']);
  assert.equal(plan[2].estadoNuevo, 'done'); assert.equal(plan[2].estadoActual, 'progress');
  const r = resumenPlan(planifica(filas, []));
  assert.equal(r.crear, 3);
});
test('planifica: conflicto si Nicole ya lo dio por terminado y Jira lo reabre; títulos ambiguos y claves repetidas son error', () => {
  const f = (clave, resumen, estado) => ({ clave, resumen, estado, resolucion: '' });
  const p1 = planifica([f('A-1', 'Algo', 'Abierta')], [{ id: 5, titulo: 'Algo', estado: 'done', jira_clave: 'A-1' }]);
  assert.equal(p1[0].accion, 'conflicto');
  const p2 = planifica([f('A-2', 'Duplicada', 'Abierta')], [{ id: 6, titulo: 'Duplicada', estado: 'new', jira_clave: null }, { id: 7, titulo: 'duplicada', estado: 'new', jira_clave: null }]);
  assert.equal(p2[0].accion, 'error');
  const p3 = planifica([f('A-3', 'X', 'Abierta'), f('A-3', 'X', 'Abierta')], []);
  assert.deepEqual(p3.map((p) => p.accion), ['crear', 'error']);
  const p4 = planifica([f('A-4', 'Con etiqueta', 'Abierta')], [{ id: 8, titulo: '[AI-Native-QS] Con etiqueta', estado: 'new', jira_clave: null }]);
  assert.equal(p4[0].accion, 'vincular');
});
test('planifica: estado de Jira desconocido crea como New y avisa', () => {
  const p = planifica([{ clave: 'B-1', resumen: 'Algo', estado: 'Rarísimo', resolucion: '' }], []);
  assert.equal(p[0].estadoNuevo, 'new'); assert.match(p[0].motivo, /not recognised/);
});
