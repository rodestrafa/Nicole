// Texto de los ficheros que se adjuntan al crear una request, para que la IA los resuma y rellene el formulario.
// - Texto plano (txt, md, csv, eml, json, html…): se lee tal cual.
// - PowerPoint (.pptx) y Word (.docx): se abre el zip y se leen los textos de cada diapositiva o del documento.
// - PDF, Excel y el resto que soporta Cloudflare: Workers AI toMarkdown (gratis para documentos; las imágenes no se envían).
// Sin dependencias: funciona igual en Cloudflare y en Node (pruebas en tests/documentos.test.mjs).

export const MAX_DOC = 10 * 1024 * 1024;        // por fichero
export const MAX_DOCS = 5;                       // ficheros por petición
export const MAX_TEXTO_DOC = 30000;              // caracteres por fichero que van a la IA

const EXT_TEXTO = /\.(txt|md|markdown|csv|tsv|eml|json|xml|html?|log|vtt|srt)$/i;
const EXT_TOMARKDOWN = /\.(pdf|xlsx|xlsm|xlsb|xls|et|ods|odt|numbers|docx)$/i;

export const b64aBytes = (b64) => Uint8Array.from(atob(String(b64 || '').replace(/^data:[^,]*,/, '')), (c) => c.charCodeAt(0));

const decodifica = (bytes) => new TextDecoder('utf-8', { fatal: false }).decode(bytes);
const entidades = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const desescapa = (s) => s.replace(/&(amp|lt|gt|quot|apos);/g, (_, k) => entidades[k]).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
const limpiaHtml = (s) => desescapa(s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d)>/gi, '\n').replace(/<[^>]+>/g, ' '))
  .replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();

// ---------- Zip mínimo (pptx y docx son zips de XML) ----------
const u16 = (b, i) => b[i] | (b[i + 1] << 8);
const u32 = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
// Entradas del directorio central: nombre, método, tamaño comprimido y posición de la cabecera local
export function entradasZip(b) {
  let fin = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (u32(b, i) === 0x06054b50) { fin = i; break; }
  if (fin < 0) throw new Error('Not a valid zip file');
  const n = u16(b, fin + 10);
  let p = u32(b, fin + 16);
  const out = [];
  for (let k = 0; k < n && u32(b, p) === 0x02014b50; k++) {
    const largoNombre = u16(b, p + 28), extra = u16(b, p + 30), coment = u16(b, p + 32);
    out.push({ nombre: decodifica(b.subarray(p + 46, p + 46 + largoNombre)), metodo: u16(b, p + 10), comprimido: u32(b, p + 20), local: u32(b, p + 42) });
    p += 46 + largoNombre + extra + coment;
  }
  return out;
}
async function leeEntrada(b, e) {
  const ini = e.local + 30 + u16(b, e.local + 26) + u16(b, e.local + 28);
  const datos = b.subarray(ini, ini + e.comprimido);
  if (e.metodo === 0) return decodifica(datos);
  if (e.metodo !== 8) throw new Error('Unsupported zip compression');
  const flujo = new Blob([datos]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return decodifica(new Uint8Array(await new Response(flujo).arrayBuffer()));
}
const numeroDe = (nombre) => Number((nombre.match(/(\d+)\.xml$/) || [])[1] || 0);
// Párrafos de un XML de Office: los <a:t>/<w:t> de cada <a:p>/<w:p> se unen; cada párrafo en una línea
function textoOffice(xml, pref) {
  return [...xml.matchAll(new RegExp(`<${pref}:p[ >][\\s\\S]*?</${pref}:p>`, 'g'))]
    .map(([p]) => [...p.matchAll(new RegExp(`<${pref}:t(?: [^>]*)?>([^<]*)</${pref}:t>`, 'g'))].map((m) => desescapa(m[1])).join(''))
    .filter((t) => t.trim()).join('\n');
}
export async function textoPptx(bytes) {
  const es = entradasZip(bytes);
  const diapos = es.filter((e) => /^ppt\/slides\/slide\d+\.xml$/.test(e.nombre)).sort((a, b) => numeroDe(a.nombre) - numeroDe(b.nombre));
  const notas = new Map(es.filter((e) => /^ppt\/notesSlides\/notesSlide\d+\.xml$/.test(e.nombre)).map((e) => [numeroDe(e.nombre), e]));
  const partes = [];
  for (const d of diapos) {
    const n = numeroDe(d.nombre);
    const t = textoOffice(await leeEntrada(bytes, d), 'a');
    const nota = notas.has(n) ? textoOffice(await leeEntrada(bytes, notas.get(n)), 'a').replace(/^\d+$/m, '').trim() : '';
    if (t || nota) partes.push(`[Slide ${n}]\n${t}${nota ? `\nNotes: ${nota}` : ''}`);
  }
  return partes.join('\n\n');
}
export async function textoDocx(bytes) {
  const e = entradasZip(bytes).find((x) => x.nombre === 'word/document.xml');
  if (!e) throw new Error('No document inside the .docx');
  return textoOffice(await leeEntrada(bytes, e), 'w');
}

const esTexto = (nombre, mime) => EXT_TEXTO.test(nombre) || mime.startsWith('text/') || mime === 'message/rfc822' || mime === 'application/json';
async function viaToMarkdown(env, nombre, mime, bytes) {
  if (!env?.AI?.toMarkdown) throw new Error('reading this type needs Workers AI');
  const r = await env.AI.toMarkdown({ name: nombre, blob: new Blob([bytes], { type: mime || 'application/octet-stream' }) });
  const res = Array.isArray(r) ? r[0] : r;
  if (res?.format === 'error') throw new Error(res.error || 'could not be read');
  return res?.data || '';
}
// Cómo se lee cada tipo de fichero; null si no se sabe leer
function lector(env, nombre, mime) {
  if (/\.pptx$/i.test(nombre)) return textoPptx;
  if (/\.docx$/i.test(nombre) && !env?.AI?.toMarkdown) return textoDocx;
  if (esTexto(nombre, mime)) return (b) => (/\.html?$/i.test(nombre) || mime === 'text/html' ? limpiaHtml(decodifica(b)) : decodifica(b));
  if (EXT_TOMARKDOWN.test(nombre)) return (b) => viaToMarkdown(env, nombre, mime, b);
  return null;
}
// Texto de un fichero ({ nombre, mime, datos en base64 }). Devuelve { nombre, texto, recortado } o { nombre, error }.
export async function textoDocumento(env, doc) {
  const nombre = String(doc?.nombre || 'file').slice(0, 200);
  const mime = String(doc?.mime || '');
  try {
    const bytes = b64aBytes(doc?.datos);
    if (!bytes.length) return { nombre, error: 'empty file' };
    if (bytes.length > MAX_DOC) return { nombre, error: 'too large to summarise (max 10 MB)' };
    const leer = lector(env, nombre, mime);
    if (!leer) return { nombre, error: 'type not supported for the summary (it is still attached)' };
    const texto = String(await leer(bytes)).replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim();
    if (!texto) return { nombre, error: 'no text found' };
    return { nombre, texto: texto.slice(0, MAX_TEXTO_DOC), recortado: texto.length > MAX_TEXTO_DOC };
  } catch (e) {
    return { nombre, error: e.message || 'could not be read' };
  }
}
