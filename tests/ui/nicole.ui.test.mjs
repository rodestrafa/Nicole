// Pruebas de interfaz: recorren Nicole en un navegador real (Chromium) contra una base de datos vacía.
// Cubren cada pantalla y los flujos principales para poder simplificar el código del frontal sin romperlo.
// Se lanzan con `npm run test:ui` (scripts/probar.sh ui), que arranca Nicole en local.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.BASE || 'http://localhost:8788';
const ADMIN = process.env.ADMIN_EMAIL || 'admin@test.local';
const CLAVE_ADMIN = 'Clave-ui-admin-1';
const EMAIL_B = 'builder.ui@nttdata.com';
const PERSONA = 'Ana Prueba';
const TITULO = 'PoC de la prueba de interfaz';

let navegador, ctx, page;
const errores = [];
// 401: la primera llamada a /api/me sin sesión y el login fallido; 400: la contraseña corta rechazada a propósito
const ESPERADOS = [/status of 40[01]/, /Not authenticated/i];

function vigila(p) {
  p.on('console', (m) => { if (m.type() === 'error' && !ESPERADOS.some((r) => r.test(m.text()))) errores.push(m.text()); });
  p.on('pageerror', (e) => errores.push(`pageerror: ${e.message}`));
  p.on('dialog', (d) => d.accept(d.type() === 'prompt' ? 'Vista de prueba' : undefined));
}
async function nuevaPagina() {
  const c = await navegador.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-GB' });
  c.setDefaultTimeout(8000); // un fallo se ve en segundos, no a los 30 s por defecto
  const p = await c.newPage();
  vigila(p);
  return { c, p };
}
const ir = async (hash) => { await page.goto(`${BASE}/${hash}`); await page.locator('main').first().waitFor(); };
const h1 = () => page.locator('main h1').first();
// Repite la comprobación hasta que se cumple (la interfaz se actualiza tras cada render) o se agota el tiempo
async function hasta(fn, msg, ms = 6000) {
  const fin = Date.now() + ms;
  for (;;) {
    if (await fn()) return;
    if (Date.now() > fin) assert.fail(msg);
    await new Promise((r) => setTimeout(r, 150));
  }
}

before(async () => {
  navegador = await chromium.launch();
  ({ c: ctx, p: page } = await nuevaPagina());
});
after(async () => { await navegador?.close(); });

test('login: credenciales incorrectas muestran error', async () => {
  await page.goto(BASE);
  await page.getByLabel('Email or username').fill(ADMIN);
  await page.getByLabel('Password', { exact: true }).fill('mal');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('alert').filter({ hasText: 'Incorrect username or password' }).waitFor();
});

test('primer acceso del admin: obliga a elegir usuario y contraseña de 8 o más', async () => {
  await page.getByLabel('Password', { exact: true }).fill('1111');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('heading', { name: /First sign-in/ }).waitFor();
  await page.getByLabel('Full name').fill('Admin Pruebas');
  await page.getByLabel('Username').fill('adminui');
  await page.getByLabel('New password (at least 8 characters)').fill('corta');
  await page.getByLabel('Repeat the new password').fill('corta');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('alert').filter({ hasText: 'at least 8' }).waitFor();
  await page.getByLabel('New password (at least 8 characters)').fill(CLAVE_ADMIN);
  await page.getByLabel('Repeat the new password').fill(CLAVE_ADMIN);
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('heading', { name: /Hello/ }).waitFor();
  assert.match(await h1().innerText(), /Admin Pruebas/);
});

test('menú del admin con todas las secciones', async () => {
  const nav = page.getByRole('navigation', { name: 'Main' });
  for (const n of ['Home', 'Requests', 'Kanban', 'Gantt', 'Capacity', 'Lists', 'History', 'Users', 'Settings', 'Help']) {
    assert.equal(await nav.getByRole('link', { name: n, exact: true }).count(), 1, n);
  }
});

test('inicio: indicadores y paneles vacíos', async () => {
  await ir('#/inicio');
  const kpis = page.locator('.kpis .kpi');
  assert.ok(await kpis.count() >= 5);
  assert.match(await page.locator('.kpis').innerText(), /Open requests/);
  await page.getByText('Nothing pending for you.').waitFor();
  await page.getByText('Nothing ends in the next 30 days.').waitFor();
});

test('listas: alta de una persona del equipo con tarifa', async () => {
  await ir('#/maestros/personas');
  await page.getByRole('button', { name: '+ New person' }).click();
  const m = page.getByRole('dialog', { name: 'Person' });
  await m.getByLabel('Name').fill(PERSONA);
  await m.getByLabel(/User email/).fill(EMAIL_B);
  await m.getByLabel('Rate (€/day)').fill('400');
  await m.getByRole('button', { name: 'Save' }).click();
  await page.locator('table').getByText(PERSONA).waitFor();
  for (const t of ['Clients and projects', 'Agencies', 'Managers and contacts']) {
    await page.getByRole('tab', { name: t }).click();
    await page.locator('table').first().waitFor();
  }
});

test('alta de una request desde inicio, con cliente, agencia y línea', async () => {
  await ir('#/inicio');
  await page.getByRole('button', { name: '+ New request' }).click();
  const m = page.getByRole('dialog', { name: 'New request' });
  await m.getByLabel('Title').fill(TITULO);
  await m.getByLabel('Sector').selectOption({ index: 1 });
  await m.getByLabel('Client / account').selectOption({ index: 1 });
  await hasta(async () => (await m.getByLabel('Priority').inputValue()) !== '', 'prioridad sugerida por las reglas');
  await m.getByLabel('Start').first().fill('2026-12-01');
  await m.getByLabel('End').first().fill('2027-02-26');
  await m.locator('.agencias-sel .chip').first().click();
  await m.getByRole('button', { name: '+ Add a line' }).click();
  await m.getByLabel('Person', { exact: true }).selectOption({ label: PERSONA });
  await m.getByLabel('Days', { exact: true }).fill('5');
  await m.getByRole('button', { name: 'Create request' }).click();
  await page.waitForURL(/#\/demanda\/\d+/);
  assert.equal(await page.getByLabel('Title').inputValue(), TITULO);
  assert.equal(await page.getByLabel('Status').inputValue(), 'planned', 'con la línea ya estimada pasa a Planned');
});

test('ficha: líneas, coste y guardado con barra de cambios', async () => {
  const fila = page.locator('table.equipo-t tbody tr').first();
  assert.equal(await fila.getByLabel('Days', { exact: true }).inputValue(), '5');
  assert.match(await page.locator('.coste-panel').innerText(), /2K€/, '5 días × 400 €');
  assert.equal(await page.getByRole('button', { name: 'Saved' }).count(), 1);
  await page.getByLabel('Description').fill('Descripción desde la prueba de interfaz');
  await page.locator('.barra-guardar').waitFor();
  await page.locator('.barra-guardar').getByRole('button', { name: 'Discard' }).click();
  assert.equal(await page.locator('.barra-guardar').count(), 0);
  assert.equal(await page.getByLabel('Description').inputValue(), '');
  await page.getByLabel('Description').fill('Descripción guardada');
  await fila.getByLabel('Days', { exact: true }).fill('6');
  await page.locator('.barra-guardar').getByRole('button', { name: 'Save changes' }).click();
  await page.getByRole('button', { name: 'Saved' }).waitFor();
  await hasta(async () => /6 d from the team estimate/.test(await page.locator('.coste-panel').innerText()), 'coste recalculado con 6 días');
  assert.match(await page.locator('section', { hasText: 'History' }).last().innerText(), /edited|line|created/i);
});

test('ficha: contactos y agencias', async () => {
  const chips = page.locator('.agencias-sel .chip.on');
  assert.equal(await chips.count(), 1);
  await page.getByLabel('Add to people to inform').fill('zzzz nadie');
  await page.getByText('No matches').waitFor();
  await page.getByLabel('Add to people to inform').fill('');
  await chips.first().click(); // quitar la agencia marca cambios pendientes
  await page.locator('.barra-guardar').waitFor();
  await page.locator('.barra-guardar').getByRole('button', { name: 'Discard' }).click();
  assert.equal(await page.locator('.agencias-sel .chip.on').count(), 1);
});

test('lista: buscar, filtrar, ordenar y guardar una vista', async () => {
  await ir('#/demandas');
  await page.getByRole('link', { name: TITULO }).waitFor();
  await page.getByLabel('Search requests').fill('no existe nada así');
  await page.getByText('No requests with these filters.').waitFor();
  await page.getByRole('button', { name: /Clear filters/ }).click();
  await page.getByRole('link', { name: TITULO }).waitFor();
  await page.getByLabel('Status').selectOption('planned');
  await page.getByRole('link', { name: TITULO }).waitFor();
  await page.getByLabel('Sort by').selectOption('coste');
  await page.getByRole('button', { name: '+ Save current filters as a view' }).click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Vista de prueba' }).waitFor();
  await page.getByLabel('Status').selectOption('done');
  await page.getByText('No requests with these filters.').waitFor();
  await page.getByRole('group', { name: 'Saved views' }).getByRole('button', { name: 'Vista de prueba', exact: true }).click();
  await page.getByRole('link', { name: TITULO }).waitFor();
  await page.getByRole('button', { name: 'Delete view Vista de prueba' }).click();
  await page.getByRole('button', { name: /Clear filters/ }).click();
});

test('kanban: la tarjeta está en su columna y se mueve con el selector', async () => {
  await ir('#/kanban');
  const col = (n) => page.locator('.kanban .col', { has: page.locator('h3', { hasText: n }) });
  await col('Planned').getByText(TITULO).waitFor();
  await page.getByLabel(`Move “${TITULO}” to`).selectOption('progress');
  await col('In progress').getByText(TITULO).waitFor();
  assert.equal(await col('Planned').getByText(TITULO).count(), 0);
});

test('gantt: por persona y por request', async () => {
  await ir('#/gantt');
  await page.locator('.gantt').getByText(PERSONA).waitFor();
  await page.locator('.gantt .g-barra').first().waitFor();
  await page.getByRole('button', { name: 'By request' }).click();
  await page.locator('.gantt').getByRole('link', { name: TITULO }).first().waitFor();
  await page.getByRole('button', { name: '3 months later' }).click();
  await page.getByRole('button', { name: 'Today' }).click();
  await page.getByLabel('Months shown').selectOption('12');
  await page.getByRole('button', { name: 'By person' }).click();
});

test('capacidad: carga de la persona en los meses de su línea', async () => {
  await ir('#/capacidad');
  const fila = page.locator('table.capacidad tr', { hasText: PERSONA });
  await fila.waitFor();
  const cargas = await fila.locator('.carga').allInnerTexts();
  assert.ok(cargas.some((c) => c !== '0%'), `alguna carga > 0: ${cargas}`);
  await page.getByLabel('Months').selectOption('12');
});

test('historial, ayuda, ajustes y mi cuenta se abren', async () => {
  await ir('#/historial');
  assert.equal(await h1().innerText(), 'History');
  await ir('#/ayuda');
  assert.equal(await h1().innerText(), 'Help');
  await ir('#/ajustes');
  assert.equal(await h1().innerText(), 'Settings');
  await page.getByText('Rates by role (€/day)').waitFor();
  await ir('#/cuenta');
  await page.getByRole('heading', { name: 'My account' }).waitFor();
  await ir('#/no-existe');
  await page.getByText('Page not found').waitFor();
});

let temporal;
test('usuarios: dar acceso muestra una contraseña temporal una sola vez', async () => {
  await ir('#/usuarios');
  await page.getByLabel('Email', { exact: true }).fill(EMAIL_B);
  await page.getByLabel('Role', { exact: true }).selectOption('builder');
  await page.getByRole('button', { name: 'Grant access' }).click();
  const caja = page.locator('.aviso-temporal');
  await caja.waitFor();
  temporal = (await caja.locator('.pass-temporal').innerText()).trim();
  assert.match(temporal, /^[A-Za-z2-9]{4}-[A-Za-z2-9]{4}-[A-Za-z2-9]{4}$/);
  assert.match(await caja.innerText(), new RegExp(EMAIL_B.replace('.', '\\.')));
  await page.locator('tr', { hasText: EMAIL_B }).locator('.badge', { hasText: 'temporary password' }).waitFor();
  await caja.getByRole('button', { name: 'Done' }).click();
  assert.equal(await caja.count(), 0);
  await page.locator('tr', { hasText: EMAIL_B }).getByRole('button', { name: 'New temporary password' }).click();
  await caja.waitFor();
  const otra = (await caja.locator('.pass-temporal').innerText()).trim();
  assert.notEqual(otra, temporal);
  temporal = otra;
});

test('el builder entra con la temporal, la cambia y solo ve lo suyo', async () => {
  const { c, p } = await nuevaPagina();
  try {
    await p.goto(BASE);
    await p.getByLabel('Email or username').fill(EMAIL_B);
    await p.getByLabel('Password', { exact: true }).fill(temporal);
    await p.getByRole('button', { name: 'Sign in' }).click();
    await p.getByRole('heading', { name: /First sign-in/ }).waitFor();
    await p.getByLabel('Username').fill('builderui');
    await p.getByLabel('New password (at least 8 characters)').fill('Clave-builder-1');
    await p.getByLabel('Repeat the new password').fill('Clave-builder-1');
    await p.getByRole('button', { name: 'Save' }).click();
    await p.getByRole('heading', { name: /Hello/ }).waitFor();
    const nav = p.getByRole('navigation', { name: 'Main' });
    assert.equal(await nav.getByRole('link', { name: 'Users' }).count(), 0, 'sin Users');
    assert.equal(await nav.getByRole('link', { name: 'Settings' }).count(), 0, 'sin Settings');
    await p.goto(`${BASE}/#/demandas`);
    await p.getByRole('link', { name: TITULO }).click();
    await p.waitForURL(/#\/demanda\/\d+/);
    assert.equal(await p.locator('.coste-panel').count(), 0, 'el builder no ve costes');
    const fila = p.locator('table.equipo-t tbody tr.mia');
    await fila.waitFor();
    await fila.getByLabel('Days', { exact: true }).fill('7');
    await fila.getByRole('button', { name: 'Save my estimate' }).click();
    await fila.getByText('Estimated').waitFor();
    assert.equal(await p.getByRole('button', { name: 'Delete', exact: true }).count(), 0, 'el builder no borra requests');
  } finally { await c.close(); }
});

test('cerrar sesión vuelve al login', async () => {
  await ir('#/inicio');
  await page.locator('aside').getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('button', { name: 'Sign in' }).waitFor();
});

test('sin errores en la consola del navegador ni bloqueos de la CSP', () => {
  assert.deepEqual(errores, []);
});
