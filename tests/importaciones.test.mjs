// Pruebas de la API: datos iniciales de Adoption, informe mensual e importación de épicas de Jira.
// Se ejecutan con el resto (scripts/probar.sh) o a mano: BASE=http://127.0.0.1:8788 ADMIN_EMAIL=admin@test.local node --test tests/importaciones.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leeJira } from '../public/js/jira.js';

const BASE = process.env.BASE || 'http://127.0.0.1:8788';
const ADMIN = process.env.ADMIN_EMAIL || 'admin@test.local';
let cookie = '';
async function llama(path, { method = 'GET', body } = {}) {
  const r = await fetch(`${BASE}/api/${path}`, { method, headers: { 'cf-connecting-ip': '10.1.0.1', ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  return { status: r.status, data: (r.headers.get('content-type') || '').includes('json') ? await r.json() : null };
}
const ctx = {};
const sufijo = Date.now();
const csv = (filas) => `Tipo de Incidencia,Clave de incidencia,ID de la incidencia,Resumen,Persona asignada,Prioridad,Resolución,Creada,Campo personalizado (Total horas incurridas),Campo personalizado (Nombre de épica),Estado\n${filas.map(([clave, resumen, estado, prio = 'Media']) => `Épica,${clave},1,${resumen},,${prio},,24/12/2026 02:24 PM,0.0,,${estado}`).join('\n')}\n`;
const importa = (texto, aplicar, tipo) => llama('jira', { method: 'POST', body: { filas: leeJira(texto).filas, aplicar, tipo } });
const clave = (n) => `TST${sufijo % 100000}-${n}`;

test('login del admin', async () => {
  let l = await llama('login', { method: 'POST', body: { login: ADMIN, password: '1111' } });
  if (l.status !== 200) l = await llama('login', { method: 'POST', body: { login: ADMIN, password: 'Clave-segura-1' } });
  assert.equal(l.status, 200);
  if (l.data.debe_cambiar) assert.equal((await llama('password', { method: 'POST', body: { nueva: 'Clave-segura-1', usuario: 'admin' } })).status, 200);
});

test('Adoption: los 25 clientes del dashboard se cargan una sola vez con sus datos', async () => {
  const r = await llama('adopcion');
  assert.equal(r.status, 200);
  assert.ok(r.data.length >= 25);
  const bbva = r.data.find((c) => c.cliente === 'BBVA');
  assert.ok(bbva.datos.historico.length >= 3 && bbva.datos.eficiencia.length >= 5);
  assert.equal(bbva.datos.sector, 'Banca');
  assert.equal(bbva.datos.plan.fases.length, 4, 'el plan sale completo aunque no esté guardado');
  ctx.ada = r.data.find((c) => c.cliente === 'ADA');
  assert.deepEqual(ctx.ada.datos.historico, []);
});

test('Adoption: informe mensual, corrección del mismo mes y proyecto, y validaciones', async () => {
  const id = ctx.ada.id;
  const informe = { mes: '2026-11', historico: { identificadas: 4, implantadas: 2, equipo: 8, usuarios: 3 }, eficiencia: [{ iniciativa: 'Agente QA', horasSin: 10, horasCon: 4, artefactos: 5, artefactosIA: 3 }], instantanea: { fase: 'Piloto' } };
  assert.equal((await llama(`adopcion/${id}/informe`, { method: 'POST', body: { informe } })).status, 200);
  let a = (await llama('adopcion')).data.find((c) => c.id === id);
  assert.equal(a.datos.historico.length, 1); assert.equal(a.datos.eficiencia.length, 1); assert.equal(a.datos.fase, 'Piloto');
  assert.equal((await llama(`adopcion/${id}/informe`, { method: 'POST', body: { informe: { ...informe, historico: { ...informe.historico, implantadas: 3 }, eficiencia: [] } } })).status, 200);
  a = (await llama('adopcion')).data.find((c) => c.id === id);
  assert.equal(a.datos.historico.length, 1); assert.equal(a.datos.historico[0].implantadas, 3); assert.equal(a.datos.eficiencia.length, 1, 'sin filas nuevas no se borra la eficiencia');
  await llama(`adopcion/${id}/informe`, { method: 'POST', body: { informe: { mes: '2026-11', proyecto: 'Core', historico: { equipo: 5, usuarios: 1 } } } });
  a = (await llama('adopcion')).data.find((c) => c.id === id);
  assert.equal(a.datos.historico.length, 2);
  assert.equal((await llama(`adopcion/${id}/informe`, { method: 'POST', body: { informe: { mes: '2026-11', historico: { equipo: 1, usuarios: 5 } } } })).status, 400);
  assert.equal((await llama(`adopcion/${id}/informe`, { method: 'POST', body: { informe: { mes: 'x' } } })).status, 400);
  assert.equal((await llama('adopcion/99999/informe', { method: 'POST', body: { informe } })).status, 404);
});

test('Adoption: alta de cliente duplicado y borrado', async () => {
  const nombre = `Cliente prueba ${sufijo}`;
  const c = await llama('adopcion', { method: 'POST', body: { cliente: nombre } });
  assert.equal(c.status, 201);
  assert.equal((await llama('adopcion', { method: 'POST', body: { cliente: nombre.toUpperCase() } })).status, 409);
  assert.equal((await llama(`adopcion/${c.data.id}`, { method: 'DELETE' })).status, 200);
});

test('Jira: sin sesión no se puede importar', async () => {
  const guardada = cookie; cookie = '';
  const r = await llama('jira', { method: 'POST', body: { filas: [{ clave: 'A-1', resumen: 'x', estado: 'Abierta' }] } });
  cookie = guardada;
  assert.equal(r.status, 401);
});

test('Jira: la vista previa no escribe nada y la importación crea las épicas', async () => {
  const texto = csv([[clave(1), `Épica uno ${sufijo}`, 'Abierta'], [clave(2), `Épica dos ${sufijo}`, 'En curso', 'Alta'], [clave(3), `Épica tres ${sufijo}`, 'Finalizada']]);
  const antes = (await llama('demandas')).data.length;
  const v = await importa(texto, false);
  assert.equal(v.status, 200); assert.equal(v.data.resumen.crear, 3);
  assert.equal((await llama('demandas')).data.length, antes, 'la vista previa no crea nada');
  const r = await importa(texto, true, 'mejora');
  assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.aplicado, true);
  const l = (await llama('demandas')).data;
  assert.equal(l.length, antes + 3);
  const dos = l.find((d) => d.jira_clave === clave(2));
  assert.equal(dos.estado, 'progress'); assert.equal(dos.prioridad, 'Alta'); assert.equal(dos.tipo, 'mejora'); assert.equal(dos.fecha_solicitud, '2026-12-24');
  assert.equal(l.find((d) => d.jira_clave === clave(3)).estado, 'done');
  ctx.dos = dos.id; ctx.uno = l.find((d) => d.jira_clave === clave(1)).id; ctx.tres = l.find((d) => d.jira_clave === clave(3)).id;
  const ficha = (await llama(`demandas/${ctx.dos}`)).data;
  assert.ok(ficha.eventos.some((e) => e.accion === 'creada' && /Jira/.test(e.detalle || '')));
});

test('Jira: importar de nuevo no duplica ni cambia nada', async () => {
  const texto = csv([[clave(1), `Épica uno ${sufijo}`, 'Abierta'], [clave(2), `Épica dos ${sufijo}`, 'En curso', 'Alta'], [clave(3), `Épica tres ${sufijo}`, 'Finalizada']]);
  const antes = (await llama('demandas')).data.length;
  const r = await importa(texto, true);
  assert.deepEqual([r.data.resumen.sin_cambios, r.data.resumen.crear, r.data.resumen.actualizar], [3, 0, 0]);
  assert.equal((await llama('demandas')).data.length, antes);
});

test('Jira: cuando la épica se finaliza en Jira, la request pasa a Done (con historial)', async () => {
  const texto = csv([[clave(1), `Épica uno ${sufijo}`, 'Cerrada'], [clave(2), `Épica dos ${sufijo}`, 'En curso']]);
  const v = await importa(texto, false);
  assert.deepEqual(v.data.plan.map((p) => p.accion), ['actualizar', 'sin_cambios']);
  assert.equal(v.data.plan[0].estadoActual, 'new'); assert.equal(v.data.plan[0].estadoNuevo, 'done');
  assert.equal((await importa(texto, true)).status, 200);
  const ficha = (await llama(`demandas/${ctx.uno}`)).data;
  assert.equal(ficha.estado, 'done');
  assert.ok(ficha.eventos.some((e) => e.accion === 'estado' && /new → done/.test(e.detalle)));
});

test('Jira: una request existente sin clave se enlaza por título y conserva sus datos', async () => {
  const titulo = `Request manual ${sufijo}`;
  const m = await llama('demandas', { method: 'POST', body: { titulo, tipo: 'poc', prioridad: 'Baja' } });
  assert.equal(m.status, 201);
  const texto = csv([[clave(4), titulo.toUpperCase(), 'En curso']]);
  const v = await importa(texto, false);
  assert.equal(v.data.plan[0].accion, 'actualizar'); assert.equal(v.data.plan[0].porTitulo, true);
  await importa(texto, true);
  const f = (await llama(`demandas/${m.data.id}`)).data;
  assert.equal(f.jira_clave, clave(4)); assert.equal(f.estado, 'progress'); assert.equal(f.tipo, 'poc'); assert.equal(f.prioridad, 'Baja'); assert.equal(f.titulo, titulo);
});

test('Jira: Nicole terminada y Jira reabierta es un conflicto: no se toca', async () => {
  const texto = csv([[clave(3), `Épica tres ${sufijo}`, 'Abierta']]);
  const r = await importa(texto, true);
  assert.equal(r.data.plan[0].accion, 'conflicto');
  assert.equal((await llama(`demandas/${ctx.tres}`)).data.estado, 'done');
});

test('Jira: validaciones de entrada', async () => {
  assert.equal((await llama('jira', { method: 'POST', body: { filas: [] } })).status, 400);
  assert.equal((await llama('jira', { method: 'POST', body: { filas: [{ clave: 'no es clave', resumen: 'x' }] } })).status, 400);
  assert.equal((await llama('jira')).status, 404);
});

test('borrar las requests de prueba de Jira', async () => {
  const l = (await llama('demandas')).data.filter((d) => d.jira_clave && d.jira_clave.startsWith(`TST${sufijo % 100000}-`) || /Request manual/.test(d.titulo) && d.titulo.endsWith(String(sufijo)));
  for (const d of l) assert.equal((await llama(`demandas/${d.id}`, { method: 'DELETE' })).status, 200);
});
