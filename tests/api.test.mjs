// Pruebas de la API de Nicole contra una instancia local (scripts/probar.sh la arranca con una base de datos vacía).
// Uso directo: BASE=http://127.0.0.1:8788 ADMIN_EMAIL=admin@test.local node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';

const BASE = process.env.BASE || 'http://127.0.0.1:8788';
const ADMIN = process.env.ADMIN_EMAIL || 'admin@test.local';

// Cliente mínimo con su propia cookie de sesión
function cliente() {
  let cookie = '';
  return async function llama(path, { method = 'GET', body, headers = {} } = {}) {
    const r = await fetch(`${BASE}/api/${path}`, {
      method,
      headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    const tipo = r.headers.get('content-type') || '';
    const data = tipo.includes('json') ? await r.json() : await r.arrayBuffer();
    return { status: r.status, data, headers: r.headers };
  };
}

const admin = cliente();
const builder = cliente();
const anonimo = cliente();
const EMAIL_B = `builder${Date.now()}@test.local`;
const ctx = {};

test('versión pública y rutas protegidas', async () => {
  const v = await anonimo('version');
  assert.equal(v.status, 200);
  assert.match(v.data.version, /^\d+\.\d+\.\d+$/);
  assert.equal((await anonimo('demandas')).status, 401);
  assert.equal((await anonimo('me')).status, 401);
});

test('cabeceras de seguridad en las respuestas de la API', async () => {
  const v = await anonimo('version');
  assert.equal(v.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(v.headers.get('cache-control'), 'no-store');
});

test('login del admin inicial y cambio obligatorio de contraseña', async () => {
  assert.equal((await admin('login', { method: 'POST', body: { login: ADMIN, password: 'mal' } })).status, 401);
  const l = await admin('login', { method: 'POST', body: { login: ADMIN, password: '1111' } });
  assert.equal(l.status, 200);
  if (l.data.debe_cambiar) {
    assert.equal((await admin('catalogos')).status, 403);
    const c = await admin('password', { method: 'POST', body: { nueva: 'Clave-segura-1', usuario: 'admin' } });
    assert.equal(c.status, 200, JSON.stringify(c.data));
  }
  const me = await admin('me');
  assert.equal(me.data.rol, 'admin');
  assert.equal(me.data.debe_cambiar, false);
});

test('catálogos cargados en el primer acceso', async () => {
  const c = await admin('catalogos');
  assert.equal(c.status, 200);
  assert.ok(c.data.clientes.length >= 90, 'clientes del budget');
  assert.ok(c.data.agencias.length >= 10, 'agencias');
  assert.ok(c.data.personas.length >= 1, 'equipo');
  ctx.cat = c.data;
});

test('alta de un builder y su persona del equipo', async () => {
  const alta = await admin('usuarios', { method: 'POST', body: { email: EMAIL_B, rol: 'builder' } });
  assert.equal(alta.status, 201);
  assert.match(alta.data.temporal, /^[A-Za-z2-9]{4}-[A-Za-z2-9]{4}-[A-Za-z2-9]{4}$/, 'contraseña temporal aleatoria');
  const p = await admin('personas', { method: 'POST', body: { nombre: 'Persona Prueba', email: EMAIL_B, rol: 'builder', tarifa_dia: 400 } });
  assert.equal(p.status, 201);
  ctx.personaB = p.data.id;
  assert.equal((await builder('login', { method: 'POST', body: { login: EMAIL_B, password: '1111' } })).status, 401, '1111 ya no sirve');
  const l = await builder('login', { method: 'POST', body: { login: EMAIL_B, password: alta.data.temporal } });
  assert.equal(l.status, 200);
  assert.equal(l.data.debe_cambiar, true);
  const usuario = `b${Date.now() % 1e6}`;
  assert.equal((await builder('password', { method: 'POST', body: { nueva: 'corta12', usuario } })).status, 400, 'mínimo 8 caracteres');
  assert.equal((await builder('password', { method: 'POST', body: { nueva: alta.data.temporal, usuario } })).status, 400, 'no puede repetir la temporal');
  assert.equal((await builder('password', { method: 'POST', body: { nueva: 'Otra-clave-2', usuario } })).status, 200);
});

test('crear, leer, listar y editar una request', async () => {
  const cli = ctx.cat.clientes.find((c) => /BBVA/i.test(c.client_family || ''));
  const r = await admin('demandas', { method: 'POST', body: { titulo: 'PoC de prueba', tipo: 'poc', cliente_id: cli?.id, importe: 1000, agencias: [ctx.cat.agencias[0].id] } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  ctx.dem = r.data.id;
  const d = await admin(`demandas/${ctx.dem}`);
  assert.equal(d.data.titulo, 'PoC de prueba');
  assert.equal(d.data.estado, 'new');
  if (cli) assert.equal(d.data.prioridad, 'Crítica', 'prioridad sugerida por reglas');
  assert.deepEqual(d.data.agencias, [ctx.cat.agencias[0].id]);
  const l = await admin('demandas');
  assert.ok(l.data.some((x) => x.id === ctx.dem));
  const u = await admin(`demandas/${ctx.dem}`, { method: 'PUT', body: { titulo: 'PoC de prueba editada', esfuerzo_estimado: 10 } });
  assert.equal(u.status, 200);
  assert.equal((await admin(`demandas/${ctx.dem}`)).data.titulo, 'PoC de prueba editada');
});

test('validaciones de entrada', async () => {
  assert.equal((await admin('demandas', { method: 'POST', body: { tipo: 'poc' } })).status, 400);
  assert.equal((await admin('demandas', { method: 'POST', body: { titulo: 'x', tipo: 'nada' } })).status, 400);
  assert.equal((await admin('demandas', { method: 'POST', body: { titulo: 'x', fecha_inicio: '2026-13' } })).status, 400);
  assert.equal((await admin('demandas/abc')).status, 400, 'id no numérico');
  assert.equal((await admin('demandas/999999')).status, 404);
});

test('asignar una línea: aviso, estimación y avance automático de estado', async () => {
  const u = await admin(`demandas/${ctx.dem}`, { method: 'PUT', body: { personas: [{ persona_id: ctx.personaB, agencia_id: ctx.cat.agencias[0].id }] } });
  assert.equal(u.status, 200, JSON.stringify(u.data));
  let d = (await admin(`demandas/${ctx.dem}`)).data;
  assert.equal(d.estado, 'assigned');
  const av = await builder('avisos');
  assert.ok(av.data.pendientes.some((p) => p.demanda_id === ctx.dem), 'el builder tiene la línea pendiente');
  const lid = d.personas[0].id;
  assert.equal((await builder(`lineas/${lid}`, { method: 'PUT', body: { jornadas: 5, inicio: '2027-01-01', fin: '2027-01-31' } })).status, 200);
  d = (await admin(`demandas/${ctx.dem}`)).data;
  assert.equal(d.estado, 'planned');
  assert.equal(d.coste.total, 2000, '5 días × 400 €');
});

test('permisos del builder', async () => {
  const d = (await builder(`demandas/${ctx.dem}`)).data;
  assert.equal(d.coste, undefined, 'el builder no ve costes');
  assert.equal(d.importe, undefined, 'el builder no ve el importe');
  assert.equal((await builder(`demandas/${ctx.dem}`, { method: 'PUT', body: { prioridad: 'Baja' } })).status, 403);
  assert.equal((await builder(`demandas/${ctx.dem}`, { method: 'DELETE' })).status, 403);
  assert.equal((await builder('ajustes')).status, 403);
  assert.equal((await builder('usuarios')).status, 403);
  assert.equal((await builder('backup')).status, 403);
  const c = (await builder('catalogos')).data;
  assert.ok(c.personas.every((p) => !('tarifa_dia' in p)), 'el builder no ve tarifas');
});

test('un 403 por asignar personas no deja cambios a medias', async () => {
  const r = await builder(`demandas/${ctx.dem}`, { method: 'PUT', body: { titulo: 'No debería guardarse', personas: [] } });
  assert.equal(r.status, 403);
  assert.equal((await admin(`demandas/${ctx.dem}`)).data.titulo, 'PoC de prueba editada');
});

test('adjuntos: subir, descargar y borrar con permisos', async () => {
  const datos = Buffer.from('hola nicole').toString('base64');
  const s = await admin(`demandas/${ctx.dem}/adjuntos`, { method: 'POST', body: { nombre: 'nota.txt', mime: 'text/html', tipo_doc: 'Alcance', datos } });
  assert.equal(s.status, 201, JSON.stringify(s.data));
  const b = await builder(`adjuntos/${s.data.id}`);
  assert.equal(b.status, 200);
  assert.equal(Buffer.from(b.data).toString(), 'hola nicole');
  assert.equal(b.headers.get('x-content-type-options'), 'nosniff');
  assert.match(b.headers.get('content-disposition'), /^attachment/);
  // Un builder sin relación con la request no borra adjuntos de otros
  const otra = await admin('demandas', { method: 'POST', body: { titulo: 'Otra request' } });
  const s2 = await admin(`demandas/${otra.data.id}/adjuntos`, { method: 'POST', body: { nombre: 'b.txt', datos } });
  assert.equal((await builder(`adjuntos/${s2.data.id}`, { method: 'DELETE' })).status, 403);
  // Quien lo sube sí puede borrarlo
  const s3 = await builder(`demandas/${otra.data.id}/adjuntos`, { method: 'POST', body: { nombre: 'c.txt', datos } });
  assert.equal((await builder(`adjuntos/${s3.data.id}`, { method: 'DELETE' })).status, 200);
  assert.equal((await admin(`adjuntos/${s.data.id}`, { method: 'DELETE' })).status, 200);
  assert.equal((await admin(`adjuntos/${s.data.id}`)).status, 404);
});

test('el historial no muestra tarifas ni importes a quien no debe verlos', async () => {
  assert.equal((await admin('ajustes', { method: 'PUT', body: { tarifa_builder: 321 } })).status, 200);
  const evA = (await admin('eventos')).data;
  assert.ok(evA.some((e) => e.entidad === 'ajustes'), 'el admin ve los cambios de ajustes');
  const evB = (await builder('eventos')).data;
  assert.ok(!evB.some((e) => e.entidad === 'ajustes' || e.entidad === 'usuario'), 'el builder no ve ajustes ni usuarios');
  assert.ok(!evB.some((e) => /importe:/.test(e.detalle || '')), 'el builder no ve importes');
  const evDem = (await builder(`demandas/${ctx.dem}`)).data.eventos;
  assert.ok(!evDem.some((e) => /importe:/.test(e.detalle || '')));
});

test('API key para Claude', async () => {
  const t = await admin('token', { method: 'POST' });
  assert.equal(t.status, 201);
  const api = cliente();
  const auth = { authorization: `Bearer ${t.data.token}` };
  assert.equal((await api('catalogos', { headers: auth })).status, 200);
  const r = await api('demandas', { method: 'POST', headers: auth, body: { titulo: 'Desde la API', origen_api: 1 } });
  assert.equal(r.status, 201);
  assert.equal((await api('catalogos', { headers: { authorization: `Bearer ${'0'.repeat(48)}` } })).status, 401);
  assert.equal((await admin('token', { method: 'DELETE' })).status, 200);
  assert.equal((await api('catalogos', { headers: auth })).status, 401);
});

test('bloqueo tras 5 intentos fallidos', async () => {
  const x = cliente();
  for (let i = 0; i < 5; i++) await x('login', { method: 'POST', body: { login: EMAIL_B, password: 'mal' } });
  assert.equal((await x('login', { method: 'POST', body: { login: EMAIL_B, password: 'Otra-clave-2' } })).status, 429);
});

test('reset de contraseña: nueva temporal, desbloquea y cierra sesiones', async () => {
  const x = cliente();
  assert.equal((await builder('me')).status, 200, 'el builder sigue con su sesión abierta');
  const r1 = await admin(`usuarios/${encodeURIComponent(EMAIL_B)}/reset`, { method: 'POST' });
  const r2 = await admin(`usuarios/${encodeURIComponent(EMAIL_B)}/reset`, { method: 'POST' });
  assert.equal(r2.status, 200);
  assert.notEqual(r1.data.temporal, r2.data.temporal);
  assert.equal((await builder('me')).status, 401, 'sesión anterior cerrada');
  assert.equal((await x('login', { method: 'POST', body: { login: EMAIL_B, password: r1.data.temporal } })).status, 401);
  assert.equal((await x('login', { method: 'POST', body: { login: EMAIL_B, password: r2.data.temporal } })).status, 200);
  assert.equal((await x('password', { method: 'POST', body: { nueva: 'Otra-clave-2b', usuario: `c${Date.now() % 1e6}` } })).status, 200);
  assert.equal((await admin('usuarios/nadie%40test.local/reset', { method: 'POST' })).status, 404);
  const ev = await admin('eventos');
  assert.ok(!JSON.stringify(ev.data).includes(r2.data.temporal), 'la temporal no queda en el historial');
});

test('borrar una request (solo admin) y cerrar sesión', async () => {
  assert.equal((await admin(`demandas/${ctx.dem}`, { method: 'DELETE' })).status, 200);
  assert.equal((await admin(`demandas/${ctx.dem}`)).status, 404);
  assert.equal((await admin('logout', { method: 'POST' })).status, 200);
  assert.equal((await admin('me')).status, 401);
});

test('backup del admin', async () => {
  const a = cliente();
  await a('login', { method: 'POST', body: { login: ADMIN, password: 'Clave-segura-1' } });
  const b = await a('backup');
  assert.equal(b.status, 200);
  assert.equal(b.data.app, 'nicole');
  assert.ok(Array.isArray(b.data.demandas));
});
