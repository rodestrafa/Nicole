// Lectura de adjuntos para el resumen con IA (functions/api/_documentos.js) y borradores del navegador (public/js/borrador.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { textoDocumento, textoPptx, MAX_TEXTO_DOC } from '../functions/api/_documentos.js';
import { leeBorrador, guardaBorrador, borraBorrador, borraBorradores, CADUCIDAD_MS } from '../public/js/borrador.js';
import { ocupa } from '../public/js/calculos.js';

const fixture = (n) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url));
const b64 = (buf) => Buffer.from(buf).toString('base64');

test('PowerPoint: texto de cada diapositiva en orden, con sus notas', async () => {
  const t = await textoPptx(new Uint8Array(fixture('ejemplo.pptx')));
  assert.match(t, /^\[Slide 1\]\nPoC Sabadell & más\nAccessibility agency\nNotes: Hablar con Laura/);
  assert.ok(t.indexOf('[Slide 2]') < t.indexOf('[Slide 10]'), 'orden numérico, no alfabético');
});

test('Word sin Workers AI se lee del zip; texto, HTML y email tal cual', async () => {
  const d = await textoDocumento({}, { nombre: 'pedido.docx', datos: b64(fixture('ejemplo.docx')) });
  assert.equal(d.texto, 'Solicitud de demo\nVisual Testing');
  const h = await textoDocumento({}, { nombre: 'a.html', mime: 'text/html', datos: b64('<p>Hola &amp; adiós</p><script>x()</script><div>Dos</div>') });
  assert.equal(h.texto, 'Hola & adiós\nDos');
  const e = await textoDocumento({}, { nombre: 'correo.eml', datos: b64('Subject: PoC\r\n\r\nNecesitamos TDM') });
  assert.equal(e.texto, 'Subject: PoC\n\nNecesitamos TDM');
});

test('PDF y Excel usan toMarkdown de Workers AI; sin él, error claro', async () => {
  const env = { AI: { toMarkdown: async (doc) => ({ name: doc.name, format: 'markdown', data: `# ${doc.name}` }) } };
  assert.equal((await textoDocumento(env, { nombre: 'x.pdf', mime: 'application/pdf', datos: b64('%PDF') })).texto, '# x.pdf');
  assert.match((await textoDocumento({}, { nombre: 'x.pdf', datos: b64('%PDF') })).error, /Workers AI/);
  const malo = { AI: { toMarkdown: async () => [{ format: 'error', error: 'corrupt' }] } };
  assert.equal((await textoDocumento(malo, { nombre: 'x.xlsx', datos: b64('zz') })).error, 'corrupt');
});

test('tipos no soportados, vacíos, zips rotos y textos largos', async () => {
  assert.match((await textoDocumento({}, { nombre: 'foto.png', datos: b64('png') })).error, /not supported/);
  assert.equal((await textoDocumento({}, { nombre: 'a.txt', datos: '' })).error, 'empty file');
  assert.match((await textoDocumento({}, { nombre: 'roto.pptx', datos: b64('no es un zip') })).error, /zip/);
  const largo = await textoDocumento({}, { nombre: 'l.txt', datos: b64('x'.repeat(MAX_TEXTO_DOC + 10)) });
  assert.equal(largo.texto.length, MAX_TEXTO_DOC);
  assert.equal(largo.recortado, true);
});

function almacen() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
}
test('borradores: guardar, leer, borrar y caducar a los 30 días', () => {
  const a = almacen();
  guardaBorrador('k', { v: { titulo: 'Hola' } }, a, 1000);
  assert.deepEqual(leeBorrador('k', a, 2000), { v: { titulo: 'Hola' }, guardado: 1000 });
  assert.equal(leeBorrador('k', a, 1000 + CADUCIDAD_MS + 1), null);
  assert.equal(a.m.size, 0, 'el caducado se borra');
  guardaBorrador('k', { v: 1 }, a); borraBorrador('k', a);
  assert.equal(leeBorrador('k', a), null);
  a.setItem('k', '{roto');
  assert.equal(leeBorrador('k', a), null);
  assert.doesNotThrow(() => guardaBorrador('k', { v: 1 }, null));
});

test('borradores: al cerrar sesión se borran todos los de Nicole y nada más', () => {
  const m = new Map([['nicoleBorradorAlta_a@x', '{}'], ['nicoleBorradorVarias_b@x', '{}'], ['tema', 'oscuro']]);
  const a = { get length() { return m.size; }, key: (i) => [...m.keys()][i], removeItem: (k) => m.delete(k) };
  assert.equal(borraBorradores(a), 2);
  assert.deepEqual([...m.keys()], ['tema']);
  assert.equal(borraBorradores(null), 0);
});

test('Standby y Done no ocupan capacidad', () => {
  assert.equal(ocupa({ estado: 'progress' }), true);
  assert.equal(ocupa({ estado: 'standby' }), false);
  assert.equal(ocupa({ estado: 'done' }), false);
});
