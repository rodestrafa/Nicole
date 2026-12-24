// Pruebas de la API de Nicole contra una instancia local (scripts/probar.sh la arranca con una base de datos vacía).
// Uso directo: BASE=http://127.0.0.1:8788 ADMIN_EMAIL=admin@test.local node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';

const BASE = process.env.BASE || 'http://127.0.0.1:8788';
const ADMIN = process.env.ADMIN_EMAIL || 'admin@test.local';

// Cliente mínimo con su propia cookie de sesión
// Cada cliente simula su propia IP (CF-Connecting-IP): el límite de intentos de acceso por IP (v1.4.1) no mezcla clientes
let ipN = 0;
function cliente() {
  let cookie = '';
  const ip = `10.0.0.${++ipN}`;
  return async function llama(path, { method = 'GET', body, headers = {} } = {}) {
    const r = await fetch(`${BASE}/api/${path}`, {
      method,
      headers: { 'cf-connecting-ip': ip, ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...headers },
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

test('estado Standby: se aparca y se retoma', async () => {
  assert.ok(ctx.cat.estados.includes('standby'));
  const u = await admin(`demandas/${ctx.dem}`, { method: 'PUT', body: { estado: 'standby' } });
  assert.equal(u.status, 200, JSON.stringify(u.data));
  assert.equal((await admin(`demandas/${ctx.dem}`)).data.estado, 'standby');
  assert.equal((await admin(`demandas/${ctx.dem}`, { method: 'PUT', body: { estado: 'new' } })).status, 200);
});

test('cliente y proyecto nuevos al crear una request: quedan guardados y no se duplican', async () => {
  const nombre = `Orange Belgium ${Date.now()}`;
  const r = await builder('demandas', { method: 'POST', body: { titulo: 'Accessibility en Orange Belgium', cliente_nuevo: { nombre, client_family: 'CEL Grupo ORANGE', sector: 'Telco & Media', pais: 'Benelux' }, proyecto_nuevo: 'App móvil' } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  const d = (await admin(`demandas/${r.data.id}`)).data;
  assert.equal(d.cliente, nombre);
  assert.equal(d.client_family, 'CEL Grupo ORANGE');
  assert.equal(d.proyecto, 'App móvil');
  const cat = (await admin('catalogos')).data;
  const cli = cat.clientes.filter((c) => c.nombre === nombre);
  assert.equal(cli.length, 1);
  assert.equal(cli[0].origen, 'app');
  assert.equal(d.prioridad, 'Baja', 'reglas por país (fuera de España)');
  // Otra request con el mismo nombre (en otras mayúsculas) reutiliza el cliente y el proyecto
  const r2 = await admin('demandas', { method: 'POST', body: { titulo: 'Segunda', cliente_nuevo: { nombre: nombre.toUpperCase() }, proyecto_nuevo: 'app MÓVIL' } });
  const d2 = (await admin(`demandas/${r2.data.id}`)).data;
  assert.equal(d2.cliente_id, d.cliente_id);
  assert.equal(d2.proyecto_id, d.proyecto_id);
  // Si ya viene un cliente elegido, el «nuevo» se ignora
  const r3 = await admin('demandas', { method: 'POST', body: { titulo: 'Tercera', cliente_id: d.cliente_id, cliente_nuevo: { nombre: 'No debe crearse' } } });
  assert.equal((await admin(`demandas/${r3.data.id}`)).data.cliente_id, d.cliente_id);
  assert.ok(!(await admin('catalogos')).data.clientes.some((c) => c.nombre === 'No debe crearse'));
  for (const id of [r.data.id, r2.data.id, r3.data.id]) await admin(`demandas/${id}`, { method: 'DELETE' });
});

test('IA de varias requests sin IA configurada: error claro, sin 500', async () => {
  const r = await admin('ia/demandas', { method: 'POST', body: { texto: 'corto' } });
  assert.ok([400, 429, 503].includes(r.status), `${r.status} ${JSON.stringify(r.data)}`);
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

test('ausencias: cada persona las suya, el admin las de todos, y la baja solo la ve su dueño', async () => {
  const dias = { '2027-03-01': 'baja', '2027-03-02': 'vacaciones', '2027-03-06': 'vacaciones' }; // el 6 es sábado: se ignora
  const ok = await builder(`ausencias/${ctx.personaB}`, { method: 'PUT', body: { anio: 2027, dias } });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal(ok.data.dias, 2);
  const otra = await admin('personas', { method: 'POST', body: { nombre: 'Persona Ajena', rol: 'builder' } });
  assert.equal((await builder(`ausencias/${otra.data.id}`, { method: 'PUT', body: { anio: 2027, dias: {} } })).status, 403, 'no las de otra persona');
  assert.equal((await admin(`ausencias/${otra.data.id}`, { method: 'PUT', body: { anio: 2027, dias: { '2027-03-03': 'permiso' } } })).status, 200, 'el admin sí');
  assert.equal((await builder(`ausencias/${ctx.personaB}`, { method: 'PUT', body: { anio: 2027, dias: { '2027-03-01': 'inventado' } } })).status, 400);
  assert.equal((await builder(`ausencias/${ctx.personaB}`, { method: 'PUT', body: { anio: 2027, dias: { '2026-03-02': 'baja' } } })).status, 400, 'fecha de otro año');
  const mias = (await builder('ausencias?anio=2027')).data.filter((r) => r.persona_id === ctx.personaB);
  assert.deepEqual(mias.map((r) => [r.dia, r.tipo]).sort(), [['2027-03-01', 'baja'], ['2027-03-02', 'vacaciones']]);
  assert.equal((await admin('ausencias?anio=2027')).data.find((r) => r.dia === '2027-03-01').tipo, 'baja', 'el admin ve la baja');
  // Un tercer usuario ve la baja como «otros»
  const otro = cliente();
  const email = `otro${Date.now()}@test.local`;
  const alta = await admin('usuarios', { method: 'POST', body: { email, rol: 'builder' } });
  assert.equal((await otro('login', { method: 'POST', body: { login: email, password: alta.data.temporal } })).status, 200);
  assert.equal((await otro('password', { method: 'POST', body: { nueva: 'Otra-clave-3', usuario: `o${Date.now() % 1e6}` } })).status, 200);
  const vistas = (await otro('ausencias?anio=2027')).data.filter((r) => r.persona_id === ctx.personaB);
  assert.equal(vistas.find((r) => r.dia === '2027-03-01').tipo, 'otros', 'la baja se muestra como Other');
  assert.equal(vistas.find((r) => r.dia === '2027-03-02').tipo, 'vacaciones');
});

test('skills: catálogo inicial, perfil propio, altas por nombre y solo el admin las desactiva', async () => {
  const cat0 = (await builder('catalogos')).data;
  assert.ok(cat0.skills.length >= 10, 'catálogo inicial');
  const pw = cat0.skills.find((s) => s.nombre === 'Playwright');
  assert.ok(pw);
  ctx.skillPw = pw.id;
  assert.equal((await builder(`perfil/${ctx.personaB}`, { method: 'PUT', body: { skills: [{ nombre: 'playwright', nivel: 3 }, { nombre: 'Skill nueva de prueba', nivel: 2 }] } })).status, 200);
  const cat = (await builder('catalogos')).data;
  assert.equal(cat.skills.filter((s) => s.nombre.toLowerCase() === 'playwright').length, 1, 'sin duplicados por mayúsculas');
  assert.ok(cat.skills.some((s) => s.nombre === 'Skill nueva de prueba'), 'se crea la nueva');
  assert.deepEqual(cat.persona_skills.filter((x) => x.persona_id === ctx.personaB).map((x) => [x.skill_id === pw.id, x.nivel]).sort(), [[false, 2], [true, 3]]);
  assert.equal((await builder(`perfil/${ctx.personaB + 999}`, { method: 'PUT', body: { skills: [] } })).status, 404);
  const ajena = cat.personas.find((p) => p.nombre === 'Persona Ajena');
  assert.equal((await builder(`perfil/${ajena.id}`, { method: 'PUT', body: { skills: [] } })).status, 403);
  const nueva = cat.skills.find((s) => s.nombre === 'Skill nueva de prueba');
  assert.equal((await builder(`skills/${nueva.id}`, { method: 'PUT', body: { activo: 0 } })).status, 403);
  assert.equal((await admin(`skills/${nueva.id}`, { method: 'PUT', body: { activo: 0 } })).status, 200);
  assert.equal((await admin('catalogos')).data.skills.find((s) => s.id === nueva.id).activo, 0);
});

test('asignación automática: propone por skills y capacidad, solo la aplica quien asigna', async () => {
  const r = await admin('demandas', { method: 'POST', body: { titulo: 'Pendiente de asignar', esfuerzo_estimado: 5, fecha_inicio: '2030-01-07', fecha_fin: '2030-02-01', skills: [ctx.skillPw] } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  const id = r.data.id;
  assert.deepEqual((await admin(`demandas/${id}`)).data.skills, [ctx.skillPw]);
  assert.equal((await builder('autoasignar')).status, 403, 'un builder no asigna');
  const prop = (await admin('autoasignar')).data.propuestas.find((p) => p.demanda_id === id);
  assert.equal(prop.estado, 'asignable', JSON.stringify(prop));
  assert.deepEqual(prop.lineas.map((l) => l.persona_id), [ctx.personaB]);
  assert.equal((await admin(`demandas/${id}`)).data.estado, 'new', 'proponer no asigna');
  assert.equal((await builder('autoasignar', { method: 'POST', body: { ids: [id] } })).status, 403);
  const ap = await admin('autoasignar', { method: 'POST', body: { ids: [id, 999999] } });
  assert.deepEqual(ap.data.aplicadas, [id]);
  assert.deepEqual(ap.data.omitidas, [999999]);
  const d = (await admin(`demandas/${id}`)).data;
  assert.equal(d.estado, 'assigned');
  assert.equal(d.personas[0].persona_id, ctx.personaB);
  assert.match(d.personas[0].funcion, /Auto-assigned: Playwright/);
  assert.ok((await builder('avisos')).data.pendientes.some((p) => p.demanda_id === id), 'la persona asignada tiene la línea por estimar');
  assert.ok(!(await admin('autoasignar')).data.propuestas.some((p) => p.demanda_id === id), 'ya no está sin asignar');
  assert.equal((await admin(`demandas/${id}`, { method: 'DELETE' })).status, 200);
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

// ---------- v1.4.1 (auditoría 10/12) ----------
test('cambiar la contraseña cierra las demás sesiones del usuario', async () => {
  const a = cliente(), b = cliente();
  assert.equal((await a('login', { method: 'POST', body: { login: ADMIN, password: 'Clave-segura-1' } })).status, 200);
  assert.equal((await b('login', { method: 'POST', body: { login: ADMIN, password: 'Clave-segura-1' } })).status, 200);
  assert.equal((await a('password', { method: 'POST', body: { actual: 'Clave-segura-1', nueva: 'Clave-segura-2', usuario: 'admin' } })).status, 200);
  assert.equal((await b('me')).status, 401, 'la otra sesión se cierra');
  assert.equal((await a('me')).status, 200, 'la actual sigue');
  assert.equal((await a('password', { method: 'POST', body: { actual: 'Clave-segura-2', nueva: 'Clave-segura-1', usuario: 'admin' } })).status, 200);
});

test('borrar una request no deja el detalle en el historial', async () => {
  const a = cliente();
  await a('login', { method: 'POST', body: { login: ADMIN, password: 'Clave-segura-1' } });
  const d = await a('demandas', { method: 'POST', body: { titulo: 'Dato sensible de cliente', tipo: 'poc' } });
  assert.equal(d.status, 201, JSON.stringify(d.data));
  assert.equal((await a(`demandas/${d.data.id}`, { method: 'DELETE' })).status, 200);
  const ev = (await a('eventos')).data;
  // Solo queda el apunte de quién la borró (trazabilidad), no el resto del detalle
  assert.ok(!JSON.stringify(ev.filter((e) => e.accion !== 'borrada')).includes('Dato sensible de cliente'));
});

test('límite por IP en el acceso: a partir del 11.º intento en un minuto, 429', async () => {
  const x = cliente();
  const estados = [];
  // La ventana es el minuto del reloj: si faltan menos de 5 s para que cambie, los 12 intentos se repartirían entre dos ventanas
  const s = new Date().getSeconds();
  if (s >= 55) await new Promise((ok) => setTimeout(ok, (61 - s) * 1000));
  for (let i = 0; i < 12; i++) estados.push((await x('login', { method: 'POST', body: { login: `nadie${i}@nttdata.com`, password: 'x' } })).status);
  assert.equal(estados[0], 401);
  assert.ok(estados.includes(429), estados.join(','));
  assert.equal((await cliente()('login', { method: 'POST', body: { login: 'nadie@nttdata.com', password: 'x' } })).status, 401, 'otra IP no se ve afectada');
});
