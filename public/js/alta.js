// Alta de requests: formulario con borrador automático, adjuntos que la IA lee y resume, cliente o proyecto nuevos
// que quedan guardados, y varias requests de golpe a partir de un texto (un email, unas notas, una lista).
import { html, useState, useEffect, useLayoutEffect, useRef } from '/vendor/preact-htm.js';
import { api, toast, leeBase64, TIPOS, PRIO_EN, ICONOS, sugierePrioridad } from './util.js';
import { useDictado, vozSoportada } from './voz.js';
import { leeBorrador, guardaBorrador, borraBorrador, cuandoBorrador } from './borrador.js';
import { CamposCliente, SelectorAgencias, SelectorSkills, LineasDemanda, LINEA_VACIA } from './demandas.js';

const VACIA = { titulo: '', tipo: 'poc', prioridad: '', criticidad: '', cliente_id: '', proyecto_id: '', manager_id: '', pais: '', sponsor: '', descripcion: '', beneficio: '', tecnologias: '',
  cuenta_cargo: '', importe: '', esfuerzo_estimado: '', fecha_inicio: '', fecha_fin: '', notas: '', agencias: [], skills: [], personas: [], cliente_nuevo: null, proyecto_nuevo: '' };
const anade = (x, t, sep) => [x, t].filter(Boolean).join(sep);

// ---------- Adjuntos del alta: se suben al crear la request; los de texto la IA los lee y resume ----------
const MAX_ADJ = 25 * 1024 * 1024;
const MAX_RESUMEN = 10 * 1024 * 1024;            // por fichero, para leerlo y resumirlo
const MAX_RESUMEN_TOTAL = 20 * 1024 * 1024;      // entre todos, por petición
const RESUMIBLE = /\.(pdf|docx|pptx|xlsx|xlsm|xls|ods|odt|csv|tsv|txt|md|eml|html?|json|xml|vtt|srt)$/i;
export const resumible = (f) => RESUMIBLE.test(f.name) && f.size <= MAX_RESUMEN;
const kb = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

// Ficheros que se envían a la IA (base64), hasta el máximo total
async function documentosIA(ficheros) {
  let total = 0;
  const out = [];
  for (const { file } of ficheros.filter((x) => resumible(x.file))) {
    if (total + file.size > MAX_RESUMEN_TOTAL) break;
    total += file.size;
    out.push({ nombre: file.name, mime: file.type, datos: await leeBase64(file) });
  }
  return out;
}
// Avisa de los adjuntos que la IA no ha podido leer
function avisaLeidos(lista) {
  const malos = (lista || []).filter((a) => !a.leido);
  if (malos.length) toast(`Not summarised: ${malos.map((a) => `${a.nombre} (${a.error})`).join('; ')}`, true);
}
// Sube los ficheros a una request ya creada; devuelve cuántos fallaron
export async function subeFicheros(id, ficheros) {
  let fallos = 0;
  for (const { file, tipo_doc } of ficheros) {
    try { await api(`demandas/${id}/adjuntos`, { method: 'POST', body: { nombre: file.name, mime: file.type, tipo_doc, datos: await leeBase64(file) } }); }
    catch (x) { fallos++; toast(`${file.name}: ${x.message}`, true); }
  }
  return fallos;
}
function AdjuntosAlta({ ficheros, setFicheros, cat, pendientes }) {
  function anadir(e) {
    const nuevos = [...(e.target.files || [])]; e.target.value = '';
    const grandes = nuevos.filter((f) => f.size > MAX_ADJ);
    if (grandes.length) toast(`Too large (max 25 MB): ${grandes.map((f) => f.name).join(', ')}`, true);
    setFicheros([...ficheros, ...nuevos.filter((f) => f.size <= MAX_ADJ).map((file) => ({ file, tipo_doc: /\.pptx?$/i.test(file.name) ? 'Presentación' : 'Otro' }))]);
  }
  const cambia = (i, o) => setFicheros(ficheros.map((x, j) => (j === i ? { ...x, ...o } : x)));
  return html`<div>
    <div class="row" style="gap:8px;flex-wrap:wrap"><label class="btn">${ICONOS.clip} Attach files<input type="file" multiple hidden onChange=${anadir} /></label>
      <span class="small muted">They are uploaded when you create the request. PDF, Word, PowerPoint, Excel, emails and text are read by the AI to summarise them (up to 10 MB each).</span></div>
    ${pendientes?.length > 0 && !ficheros.length && html`<p class="small warn-t">Your draft had these files: ${pendientes.join(', ')}. Attach them again (files are not kept in drafts).</p>`}
    ${ficheros.length > 0 && html`<ul class="adj-alta">${ficheros.map((x, i) => html`<li>
      <select aria-label=${`Document type of ${x.file.name}`} value=${x.tipo_doc} onChange=${(e) => cambia(i, { tipo_doc: e.target.value })} style="width:auto">${cat.tipos_doc.map((t) => html`<option value=${t}>${t}</option>`)}</select>
      <span>${x.file.name}</span><span class="small muted">${kb(x.file.size)}${resumible(x.file) ? ' · AI can read it' : ''}</span>
      <button type="button" class="ghost" aria-label=${`Remove ${x.file.name}`} onClick=${() => setFicheros(ficheros.filter((_, j) => j !== i))}>×</button></li>`)}</ul>`}
  </div>`;
}

// ---------- Cliente o proyecto que no están en las listas: se dan de alta al crear (y quedan para siempre) ----------
function AltaPendiente({ v, set, cat }) {
  const cn = v.cliente_nuevo;
  const setCn = (o) => set({ cliente_nuevo: { ...cn, ...o } });
  const families = [...new Set(cat.clientes.map((c) => c.client_family).filter(Boolean))].sort();
  return html`
    ${cn && html`<div class="alta-cliente" role="group" aria-label="New client">
      <span>✦ New client, added to the list when you create the request:</span>
      <input aria-label="New client name" style="max-width:200px" value=${cn.nombre} onInput=${(e) => setCn({ nombre: e.target.value })} placeholder="Client name" />
      <input aria-label="New client family" list="l-fam-nuevo" style="max-width:180px" value=${cn.client_family || ''} onInput=${(e) => setCn({ client_family: e.target.value })} placeholder="Client family" />
      <datalist id="l-fam-nuevo">${families.map((x) => html`<option value=${x} />`)}</datalist>
      <select aria-label="New client sector" style="width:auto" value=${cn.sector || ''} onChange=${(e) => setCn({ sector: e.target.value })}><option value="">Sector</option>${cat.sectores.map((x) => html`<option value=${x}>${x}</option>`)}</select>
      <input aria-label="New client country" list="l-pais-nuevo" style="max-width:130px" value=${cn.pais || ''} onInput=${(e) => setCn({ pais: e.target.value })} placeholder="Country" />
      <datalist id="l-pais-nuevo">${cat.paises.map((x) => html`<option value=${x} />`)}</datalist>
      <button type="button" class="link" onClick=${() => set({ cliente_nuevo: null })}>Don't add</button></div>`}
    ${v.proyecto_nuevo && html`<div class="alta-cliente" role="group" aria-label="New project">
      <span>✦ New project, added to ${cn?.nombre || cat.clientes.find((c) => c.id === Number(v.cliente_id))?.nombre || 'the client'}:</span>
      <input aria-label="New project name" style="max-width:240px" value=${v.proyecto_nuevo} onInput=${(e) => set({ proyecto_nuevo: e.target.value })} />
      <button type="button" class="link" onClick=${() => set({ proyecto_nuevo: '' })}>Don't add</button></div>`}
    ${!cn && !v.cliente_id && html`<button type="button" class="link small" onClick=${() => set({ cliente_nuevo: { nombre: '', client_family: '', sector: '', pais: '' } })}>+ The client is not in the list</button>`}`;
}

// Respuesta de la IA → cambios del formulario: solo lo que ha encontrado; el resumen de los adjuntos va a las notas
export function rellenoIA(r, v) {
  const o = {};
  for (const [k, x] of Object.entries(r)) if (x !== '' && x != null && !(Array.isArray(x) && !x.length)) o[k] = x;
  delete o.adjuntos_leidos;
  if (o.lineas) { o.personas = o.lineas.map((l) => ({ ...LINEA_VACIA, ...l })); delete o.lineas; }
  if (o.resumen_adjuntos) { o.notas = anade(o.notas || v.notas, `Attachments summary:\n${o.resumen_adjuntos}`, '\n\n'); delete o.resumen_adjuntos; }
  if (o.proyecto && !o.proyecto_id) o.proyecto_nuevo = o.proyecto;
  delete o.proyecto;
  return o;
}
// Sin IA: primera línea como título y el resto como descripción
export function rellenoSinIA(texto) {
  const lineas = String(texto).trim().split('\n');
  const titulo = lineas.shift().replace(/^(subject|asunto)\s*:\s*/i, '').trim().slice(0, 120);
  return { titulo, descripcion: lineas.join('\n').trim() };
}
// Cuerpo del POST de una request nueva
export function cuerpoAlta(v, me, extra = {}) {
  const body = { ...v, ...extra };
  body.personas = me.permisos.asignar ? (v.personas || []).filter((p) => p.persona_id) : undefined;
  if (!me.permisos.costes) delete body.importe;
  if (!body.cliente_nuevo?.nombre?.trim() || body.cliente_id) delete body.cliente_nuevo;
  if (!String(body.proyecto_nuevo || '').trim() || body.proyecto_id) delete body.proyecto_nuevo;
  return body;
}

// Estado del alta con borrador: cada cambio se guarda al momento en este navegador y se recupera al volver
function useAltaConBorrador(me) {
  const clave = `nicoleBorradorAlta_${me.email}`;
  const inicial = useRef(undefined);
  if (inicial.current === undefined) inicial.current = leeBorrador(clave);
  const b = inicial.current;
  const [v, setV] = useState(() => ({ ...VACIA, ...(b?.v || {}) }));
  const [texto, setTexto] = useState(b?.texto || '');
  const [ficheros, setFicheros] = useState([]);
  const [recuperado, setRecuperado] = useState(b);
  const vacio = JSON.stringify(v) === JSON.stringify({ ...VACIA, prioridad: v.prioridad }) && !texto.trim() && !ficheros.length;
  // useLayoutEffect: se guarda en el mismo render, antes de que un «atrás» inmediato desmonte la ventana
  useLayoutEffect(() => { guardaBorrador(clave, vacio ? null : { v, texto, adjuntos: ficheros.map((x) => x.file.name) }); }, [v, texto, ficheros]);
  const set = (o) => setV((x) => ({ ...x, ...o, ...(o.cliente_id ? { cliente_nuevo: null } : {}), ...(o.proyecto_id ? { proyecto_nuevo: '' } : {}) }));
  const descartar = () => { borraBorrador(clave); setV(VACIA); setTexto(''); setFicheros([]); setRecuperado(null); };
  return { v, set, texto, setTexto, ficheros, setFicheros, recuperado, descartar, borrar: () => borraBorrador(clave) };
}
const AvisoBorrador = ({ b, onDescartar }) => b && html`<div class="aviso-borrador" role="status">
  <span>Draft restored (saved ${cuandoBorrador(b)}). Everything you type is kept until you create the request.</span><span class="spacer"></span>
  <button type="button" class="link" onClick=${onDescartar}>Start from scratch</button></div>`;

function CamposPrincipales({ v, set, me, cat, sugerida, prio }) {
  return html`<div class="grid">
    <label class="f req wide"><span>Title</span><input required value=${v.titulo} onInput=${(e) => set({ titulo: e.target.value })} placeholder="e.g. Set up the TDM and coverage agencies at Tuenti" /></label>
    <label class="f req"><span>Type</span><select value=${v.tipo} onChange=${(e) => set({ tipo: e.target.value })}>${TIPOS.map(([k, n]) => html`<option value=${k}>${n}</option>`)}</select></label>
    <label class="f"><span>Priority</span><select value=${v.prioridad} disabled=${!me.permisos.priorizar} onChange=${(e) => { prio.setManual(true); set({ prioridad: e.target.value }); }}>
      <option value="">Suggested by the client rules</option>${cat.prioridades.map((p) => html`<option value=${p}>${PRIO_EN[p]}</option>`)}</select>
      ${sugerida && html`<span class="small muted">Rules: ${PRIO_EN[sugerida]}${prio.manual && v.prioridad !== sugerida ? html` · <button type="button" class="link" onClick=${() => { prio.setManual(false); set({ prioridad: sugerida }); }}>use it</button>` : ''}</span>`}</label>
    <label class="f"><span>Criticality</span><select value=${v.criticidad} onChange=${(e) => set({ criticidad: e.target.value })}><option value="">—</option>${cat.criticidades.map((p) => html`<option value=${p}>${PRIO_EN[p]}</option>`)}</select></label>
    <label class="f"><span>Technologies</span><input list="l-tecs-n" value=${v.tecnologias} onInput=${(e) => set({ tecnologias: e.target.value })} /><datalist id="l-tecs-n">${cat.tecnologias.map((t) => html`<option value=${t} />`)}</datalist></label>
  </div>`;
}
function CamposDetalle({ v, set, me }) {
  return html`<div class="grid" style="margin-top:12px">
    <label class="f wide"><span>Description</span><textarea rows="4" value=${v.descripcion} onInput=${(e) => set({ descripcion: e.target.value })}></textarea></label>
    <label class="f wide"><span>Expected benefit</span><textarea rows="2" value=${v.beneficio} onInput=${(e) => set({ beneficio: e.target.value })}></textarea></label>
    <label class="f"><span>Start</span><input type="date" value=${v.fecha_inicio} onInput=${(e) => set({ fecha_inicio: e.target.value })} /></label>
    <label class="f"><span>End</span><input type="date" value=${v.fecha_fin} onInput=${(e) => set({ fecha_fin: e.target.value })} /></label>
    <label class="f"><span>Overall estimate (days)</span><input type="number" min="0" step="0.5" value=${v.esfuerzo_estimado} onInput=${(e) => set({ esfuerzo_estimado: e.target.value })} /></label>
    ${me.permisos.costes && html`<label class="f"><span>Opportunity value (€)</span><input type="number" min="0" value=${v.importe} onInput=${(e) => set({ importe: e.target.value })} /></label>`}
    <label class="f wide"><span>Notes</span><textarea rows=${v.notas ? 4 : 2} value=${v.notas} onInput=${(e) => set({ notas: e.target.value })}></textarea></label>
  </div>`;
}

// ---------- Alta de una request ----------
export function NuevaDemanda({ me, cat, recargaCat, onClose, onCreada }) {
  const a = useAltaConBorrador(me);
  const { v, set } = a;
  const [busy, setBusy] = useState(false);
  const [ia, setIa] = useState(false);
  const [manual, setManual] = useState(false);
  const cli = cat.clientes.find((x) => x.id === Number(v.cliente_id));
  const sugerida = sugierePrioridad(cli || v.cliente_nuevo, v.pais, cat.reglas_prioridad);
  useEffect(() => { if (!manual && sugerida) set({ prioridad: sugerida }); }, [sugerida]);
  async function crear(e) {
    e.preventDefault(); setBusy(true);
    try {
      const r = await api('demandas', { method: 'POST', body: cuerpoAlta(v, me, { origen_ia: ia }) });
      a.borrar();
      const fallos = a.ficheros.length ? await subeFicheros(r.id, a.ficheros) : 0;
      if (v.cliente_nuevo || v.proyecto_nuevo) await recargaCat();
      toast(`Request created${a.ficheros.length ? ` with ${a.ficheros.length - fallos} attachment${a.ficheros.length - fallos === 1 ? '' : 's'}` : ''}`);
      onCreada(r.id);
    } catch (x) { toast(x.message, true); }
    setBusy(false);
  }
  function relleno(r, conIA = true) {
    avisaLeidos(r.adjuntos_leidos);
    const o = rellenoIA(r, v);
    if (o.prioridad) setManual(true);
    set(o); if (conIA) setIa(true);
  }
  return html`<div class="modal-bg" onClick=${onClose}><form class="modal ancho" role="dialog" aria-modal="true" aria-labelledby="t-nueva" onClick=${(e) => e.stopPropagation()} onSubmit=${crear}>
    <h2 id="t-nueva">New request</h2>
    <${AvisoBorrador} b=${a.recuperado} onDescartar=${a.descartar} />
    <${AsistenteIA} texto=${a.texto} setTexto=${a.setTexto} ficheros=${a.ficheros} onRelleno=${relleno} onSinIA=${() => relleno(rellenoSinIA(a.texto), false)} />
    <div style="margin:10px 0 12px"><${AdjuntosAlta} ficheros=${a.ficheros} setFicheros=${a.setFicheros} cat=${cat} pendientes=${a.recuperado?.adjuntos} /></div>
    <${CamposPrincipales} v=${v} set=${set} me=${me} cat=${cat} sugerida=${sugerida} prio=${{ manual, setManual }} />
    <div style="margin-top:12px"><${CamposCliente} v=${v} set=${set} cat=${cat} recargaCat=${recargaCat} puedeMaestros=${me.permisos.maestros} />
      <${AltaPendiente} v=${v} set=${set} cat=${cat} /></div>
    <${CamposDetalle} v=${v} set=${set} me=${me} />
    <div style="margin-top:12px"><div class="small muted" style="margin-bottom:4px">Agencies</div><${SelectorAgencias} sel=${v.agencias} onCambia=${(l) => set({ agencias: l })} cat=${cat} /></div>
    <div style="margin-top:12px"><div class="small muted" style="margin-bottom:4px">Skills needed (for the automatic assignment)</div><${SelectorSkills} sel=${v.skills} onCambia=${(l) => set({ skills: l })} cat=${cat} /></div>
    ${me.permisos.asignar && html`<div style="margin-top:12px"><div class="small muted" style="margin-bottom:4px">Who does what (each person gets an alert to estimate their line)</div>
      <${LineasDemanda} v=${v} set=${set} cat=${cat} me=${me} nueva /></div>`}
    <p class="small muted">People to inform and other contacts are added once it is created. Your draft is saved as you type: closing this window or going back does not lose it.</p>
    <div class="row acciones-modal"><span class="spacer"></span><button type="button" onClick=${onClose}>Close (keep draft)</button><button class="primary" type="submit" disabled=${busy || !v.titulo.trim()}>${busy ? 'Creating…' : 'Create request'}</button></div>
  </form></div>`;
}

// ---------- Asistente: audio, dictado o texto pegado → formulario relleno ----------
// Grabación con el micrófono y transcripción en el servidor (Whisper); el texto se añade al del asistente
function useAudioIA(onTexto) {
  const [busy, setBusy] = useState('');
  const [grabando, setGrabando] = useState(null);
  const rec = useRef(null);
  useEffect(() => () => { try { rec.current?.stop(); } catch { /* la grabación ya estaba parada */ } }, []);
  async function transcribe(blob) {
    if (blob.size > 25 * 1024 * 1024) return toast('Audio too long: keep it under 25 MB (about 25 minutes)', true);
    setBusy('audio');
    try { const r = await api('ia/transcribir', { method: 'POST', body: { audio: await leeBase64(blob) } }); onTexto(r.texto); toast('Audio transcribed: check it and press «Fill in with AI»'); }
    catch (x) { toast(x.message, true); }
    setBusy('');
  }
  async function graba() {
    if (grabando) { rec.current?.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream); const trozos = [];
      mr.ondataavailable = (e) => trozos.push(e.data);
      mr.onstop = () => { stream.getTracks().forEach((t) => t.stop()); setGrabando(null); transcribe(new Blob(trozos, { type: mr.mimeType || 'audio/webm' })); };
      rec.current = mr; mr.start(); setGrabando(Date.now());
    } catch { toast('Microphone access was blocked: allow it in the browser and try again', true); }
  }
  return { busy, setBusy, grabando, graba, transcribe };
}
// Qué IA hay disponible, o por qué no
function EstadoIA({ ia }) {
  if (!ia) return '';
  if (!ia.activa) return html`<p class="small aviso-ia">The admin has switched the AI assistant off. Fill in the form by hand or use «Use the text as it is».</p>`;
  if (!ia.texto) return html`<p class="small aviso-ia">The AI is not available right now. Fill in the form by hand or use «Use the text as it is».</p>`;
  const proveedor = ia.proveedor === 'cloudflare' ? 'Free AI from Cloudflare (open model; your data is not used for training).' : 'AI: Claude Haiku.';
  return html`<p class="small muted">${proveedor}${ia.quedan != null ? ` ${ia.quedan} AI uses left today.` : ''}</p>`;
}
function BotonesAudio({ audio, sinAudio, dict }) {
  const { busy, grabando, graba, transcribe } = audio;
  const subir = (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) transcribe(f); };
  return html`
    ${typeof MediaRecorder !== 'undefined' && html`<button type="button" class=${grabando ? 'grabando' : ''} disabled=${busy || sinAudio} onClick=${graba}>${grabando ? '■ Stop and transcribe' : html`${ICONOS.mic} Record`}</button>`}
    <label class=${`btn${sinAudio ? ' disabled' : ''}`} title="Upload a voice note or a meeting recording (mp3, m4a, wav, webm…; up to 25 MB)">
      ${busy === 'audio' ? 'Transcribing…' : '⬆ Upload audio'}<input type="file" accept="audio/*,video/mp4,video/webm" hidden disabled=${busy || sinAudio} onChange=${subir} /></label>
    ${vozSoportada && html`<button type="button" onClick=${() => (dict.escuchando ? dict.parar() : dict.iniciar('es-ES'))}>${dict.escuchando ? '■ Stop dictating' : 'Dictate'}</button>`}`;
}
function useEstadoIA() {
  const [ia, setIa] = useState(null);
  useEffect(() => { api('ia/estado').then(setIa).catch(() => setIa({ texto: false, audio: false })); }, []);
  return ia;
}
function AsistenteIA({ texto, setTexto, ficheros, onRelleno, onSinIA }) {
  const ia = useEstadoIA();
  const audio = useAudioIA((t) => setTexto((x) => anade(x, t, '\n\n')));
  const dict = useDictado((t) => setTexto((x) => `${x}${x && !/\s$/.test(x) ? ' ' : ''}${t}`));
  const conDocs = ficheros.some((x) => resumible(x.file));
  const listo = texto.trim().length >= 20 || conDocs;
  async function rellenar() {
    audio.setBusy('ia');
    try { onRelleno(await api('ia/demanda', { method: 'POST', body: { texto, documentos: await documentosIA(ficheros) } })); toast('Filled in by the AI: review it before creating'); }
    catch (x) { toast(x.message, true); }
    audio.setBusy('');
  }
  const sinTexto = ia && !ia.texto;
  const atajo = (e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && listo && !sinTexto && !audio.busy) { e.preventDefault(); rellenar(); } };
  return html`<div class="asistente">
    <p style="margin:0 0 6px"><b>✦ Create it from text, audio or files</b> <span class="small muted">paste an email or notes, record or dictate, and attach documents below; the AI fills in the form</span></p>
    <${EstadoIA} ia=${ia} />
    <textarea rows="5" value=${texto} onInput=${(e) => setTexto(e.target.value)} onKeyDown=${atajo} aria-label="Text for the AI"
      placeholder="e.g. «Juan from BBVA Holding wants a PoC of the test data agency for GSD, start in January, about 30 days, Playwright and GenAI. Inform Sergio.»"></textarea>
    ${dict.provisional && html`<p class="small muted">… ${dict.provisional}</p>`}
    ${dict.error && html`<p class="small bad-t">${dict.error}</p>`}
    <div class="row" style="gap:6px;flex-wrap:wrap">
      <${BotonesAudio} audio=${audio} sinAudio=${ia && !ia.audio} dict=${dict} />
      <span class="spacer"></span>
      <button type="button" class="link" disabled=${!texto.trim()} onClick=${onSinIA} title="Without AI: first line as the title, the rest as the description">Use the text as it is</button>
      <button type="button" class="primary" disabled=${!!audio.busy || !listo || sinTexto} onClick=${rellenar} title="⌘ + Enter">${audio.busy === 'ia' ? (conDocs ? 'Reading the files…' : 'Thinking…') : `✦ Fill in with AI${conDocs ? ' (text + files)' : ''}`}</button>
    </div>
  </div>`;
}

// ---------- Varias requests a partir de un texto (p. ej. un email con varias peticiones del mismo cliente) ----------
const nombreCliente = (d, cat) => (d.cliente_id ? cat.clientes.find((c) => c.id === d.cliente_id)?.nombre : d.cliente_nuevo ? `${d.cliente_nuevo.nombre} (new)` : '');
function ItemVarias({ d, i, cat, cambia }) {
  const ag = d.agencias.map((id) => cat.agencias.find((x) => x.id === id)?.nombre).filter(Boolean);
  return html`<div class="item">
    <input type="checkbox" checked=${d.sel} aria-label=${`Create “${d.titulo}”`} onChange=${(e) => cambia(i, { sel: e.target.checked })} />
    <div class="stack" style="gap:4px">
      <div class="row" style="gap:6px"><input type="text" aria-label="Title" value=${d.titulo} onInput=${(e) => cambia(i, { titulo: e.target.value })} />
        <select aria-label="Type" style="width:auto" value=${d.tipo || 'poc'} onChange=${(e) => cambia(i, { tipo: e.target.value })}>${TIPOS.map(([k, n]) => html`<option value=${k}>${n}</option>`)}</select></div>
      <span class="small muted">${[nombreCliente(d, cat), d.proyecto && `project ${d.proyecto}`, ag.join(', '), d.fecha_inicio && `from ${d.fecha_inicio}`, d.esfuerzo_estimado && `${d.esfuerzo_estimado} d`].filter(Boolean).join(' · ') || 'No client or agencies detected'}</span>
      ${d.descripcion && html`<span class="small">${d.descripcion}</span>`}
    </div></div>`;
}
export function VariasDemandas({ me, cat, recargaCat, onClose, onHechas }) {
  const clave = `nicoleBorradorVarias_${me.email}`;
  const [texto, setTexto] = useState(() => leeBorrador(clave)?.texto || '');
  const [ficheros, setFicheros] = useState([]);
  const [items, setItems] = useState(null);
  const [adjuntarTodas, setAdjuntarTodas] = useState(true);
  const [busy, setBusy] = useState('');
  const ia = useEstadoIA();
  useLayoutEffect(() => { guardaBorrador(clave, texto.trim() ? { texto } : null); }, [texto]);
  const conDocs = ficheros.some((x) => resumible(x.file));
  async function detectar() {
    setBusy('ia');
    try {
      const r = await api('ia/demandas', { method: 'POST', body: { texto, documentos: await documentosIA(ficheros) } });
      avisaLeidos(r.adjuntos_leidos);
      setItems(r.demandas.map((d) => ({ ...d, sel: true })));
      if (!r.demandas.length) toast('No requests found in the text', true);
    } catch (x) { toast(x.message, true); }
    setBusy('');
  }
  const cambia = (i, o) => setItems(items.map((x, j) => (j === i ? { ...x, ...o } : x)));
  const elegidas = (items || []).filter((x) => x.sel && x.titulo.trim());
  async function crear() {
    setBusy('crear');
    let ok = 0;
    for (const d of elegidas) {
      try {
        const r = await api('demandas', { method: 'POST', body: cuerpoAlta({ ...VACIA, ...rellenoIA(d, VACIA) }, me, { origen_ia: true }) });
        if (adjuntarTodas && ficheros.length) await subeFicheros(r.id, ficheros);
        ok++;
      } catch (x) { toast(`${d.titulo}: ${x.message}`, true); }
    }
    borraBorrador(clave);
    await recargaCat();
    toast(`${ok} request${ok === 1 ? '' : 's'} created`);
    setBusy('');
    onHechas();
  }
  return html`<div class="modal-bg" onClick=${onClose}><div class="modal ancho" role="dialog" aria-modal="true" aria-labelledby="t-varias" onClick=${(e) => e.stopPropagation()}>
    <h2 id="t-varias">Several requests from a text</h2>
    <p class="small muted">Paste an email, meeting notes or a list with several requests (for example, all the ones from one client) and attach documents if you have them. The AI proposes one request per demand; review them and create the ones you want. The text is kept as a draft.</p>
    <${EstadoIA} ia=${ia} />
    <textarea rows="7" aria-label="Text with several requests" value=${texto} onInput=${(e) => setTexto(e.target.value)} placeholder="1. Sabadell asks for a PoC of the Accessibility agency for the new app…&#10;2. Also a demo of Coverage for the payments team…"></textarea>
    <div style="margin:8px 0"><${AdjuntosAlta} ficheros=${ficheros} setFicheros=${setFicheros} cat=${cat} /></div>
    <div class="row"><span class="spacer"></span><button type="button" class="primary" disabled=${!!busy || (texto.trim().length < 20 && !conDocs) || (ia && !ia.texto)} onClick=${detectar}>${busy === 'ia' ? 'Reading…' : '✦ Find the requests'}</button></div>
    ${items && html`<div class="varias-lista">${items.map((d, i) => html`<${ItemVarias} d=${d} i=${i} cat=${cat} cambia=${cambia} />`)}</div>
      ${ficheros.length > 0 && html`<label class="chk small"><input type="checkbox" checked=${adjuntarTodas} onChange=${(e) => setAdjuntarTodas(e.target.checked)} /> Attach the files to every request created</label>`}
      <p class="small muted">New clients and projects are added to the lists. Priority follows the client rules. Open each request afterwards to assign people.</p>`}
    <div class="row acciones-modal"><span class="spacer"></span><button type="button" onClick=${onClose}>Close (keep text)</button>
      ${items && html`<button type="button" class="primary" disabled=${!!busy || !elegidas.length} onClick=${crear}>${busy === 'crear' ? 'Creating…' : `Create ${elegidas.length} request${elegidas.length === 1 ? '' : 's'}`}</button>`}</div>
  </div></div>`;
}
