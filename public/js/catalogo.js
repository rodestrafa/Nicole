// Nicole: catalogue of the tools built by the team (for example a QA agency that analyses requirements, or one that automates with Playwright).
// Independent from the agencies list used in the requests: entries are created and edited here.
import { html, useState } from '/vendor/preact-htm.js';
import { api, toast, useAsync, ir, BadgeMadurez, MADUREZ } from './util.js';

// Sections of the sheet: [field, title, help]
const SECCIONES = [
  ['utilidad', 'What it is for', 'The problem it solves and the value it gives'],
  ['funcionamiento', 'How it works', 'Steps, inputs and outputs'],
  ['aplicaciones', 'Real applications', 'Where it has been used in practice'],
  ['clientes_ok', 'Clients where it worked', 'One client per line, with a short note if useful'],
  ['clientes_ko', 'Clients where it could not be implemented', 'One client per line, and why'],
  ['tecnologias_uso', 'Technologies it uses', 'Languages, frameworks, tools, platforms'],
  ['ia_requerida', 'AI it requires', 'Models or AI services needed'],
  ['requisitos', 'Requirements and limits', 'What the client needs to have, known limitations'],
];
const VACIA = { nombre: '', categoria: '', madurez: 'productiva', resumen: '', enlace: '', ...Object.fromEntries(SECCIONES.map(([k]) => [k, ''])) };

export function Catalogo({ me, id }) {
  const { data, error, reload } = useAsync(() => api('catalogo'), []);
  const puede = !!me.permisos?.maestros;
  if (error) return html`<div class="panel"><h2>Cannot open the catalogue</h2><p>${error.message}</p></div>`;
  if (!data) return html`<p class="cargando">Loading…</p>`;
  if (id === 'new') return puede ? html`<${Ficha} key="new" t=${null} puede=${puede} reload=${reload} />` : html`<div class="panel"><p>You cannot add tools.</p><a href="#/catalogo">Back</a></div>`;
  if (id) {
    const t = data.find((x) => String(x.id) === id);
    if (!t) return html`<div class="panel"><h2>Tool not found</h2><p><a href="#/catalogo">Back to the catalogue</a></p></div>`;
    return html`<${Ficha} key=${t.id} t=${t} puede=${puede} reload=${reload} />`;
  }
  return html`<${Lista} lista=${data} puede=${puede} />`;
}

function Lista({ lista, puede }) {
  const [q, setQ] = useState('');
  const [madurez, setMadurez] = useState('');
  const texto = q.trim().toLowerCase();
  const visibles = lista.filter((t) => (!madurez || t.madurez === madurez)
    && (!texto || [t.nombre, t.categoria, t.resumen, t.tecnologias_uso, t.ia_requerida].some((x) => (x || '').toLowerCase().includes(texto))));
  const categorias = [...new Set(visibles.map((t) => t.categoria || 'Other'))].sort();
  return html`<div>
    <div class="row"><h1 style="margin:0;flex:1">Catalogue</h1>${puede && html`<a class="btn primary" href="#/catalogo/new">+ New tool</a>`}</div>
    <p class="small muted">The tools and agencies we have built. Open one to see what it does, how it works, where it has been used and where it could not be implemented.</p>
    <div class="row" style="gap:10px;margin-bottom:12px">
      <input type="search" aria-label="Search the catalogue" placeholder="Search by name, category, technology or AI…" style="flex:1;min-width:220px" value=${q} onInput=${(e) => setQ(e.target.value)} />
      <select aria-label="Maturity" style="width:auto" value=${madurez} onChange=${(e) => setMadurez(e.target.value)}>
        <option value="">Any maturity</option>${MADUREZ.map(([k, n]) => html`<option value=${k}>${n}</option>`)}</select>
    </div>
    ${!lista.length && html`<section class="panel"><p class="muted">The catalogue is empty.${puede ? ' Use “+ New tool” to add the first one.' : ''}</p></section>`}
    ${!!lista.length && !visibles.length && html`<p class="muted">Nothing matches.</p>`}
    ${categorias.map((c) => html`<section class="panel"><h2>${c}</h2><div class="cat-grid">
      ${visibles.filter((t) => (t.categoria || 'Other') === c).map((t) => html`<a class="cat-card" href=${`#/catalogo/${t.id}`}>
        <div class="row"><b style="flex:1">${t.nombre}</b>${t.madurez && html`<${BadgeMadurez} m=${t.madurez} />`}</div>
        <p class="small muted">${t.resumen || 'No description yet.'}</p></a>`)}</div></section>`)}
  </div>`;
}

function Ficha({ t, puede, reload }) {
  const nueva = !t;
  const [edit, setEdit] = useState(nueva ? { ...VACIA } : null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setEdit((x) => ({ ...x, [k]: e.target.value }));
  async function guardar(e) {
    e.preventDefault(); setBusy(true);
    try {
      const r = await api(nueva ? 'catalogo' : `catalogo/${t.id}`, { method: nueva ? 'POST' : 'PUT', body: edit });
      toast('Saved'); await reload();
      if (nueva) { ir(`#/catalogo/${r.id}`); return; }
      setEdit(null);
    } catch (x) { toast(x.message, true); }
    setBusy(false);
  }
  async function borrar() {
    if (!confirm(`Delete “${t.nombre}” from the catalogue? This cannot be undone.`)) return;
    try { await api(`catalogo/${t.id}`, { method: 'DELETE' }); toast('Deleted'); await reload(); ir('#/catalogo'); } catch (x) { toast(x.message, true); }
  }
  const enlace = /^https?:\/\//i.test(t?.enlace || '') ? t.enlace : null;
  if (edit) {
    return html`<div><p class="small"><a href="#/catalogo">← Catalogue</a></p>
      <h1>${nueva ? 'New tool' : `Edit ${t.nombre}`}</h1>
      <form class="panel" onSubmit=${guardar}><div class="grid">
        <label class="f req"><span>Name</span><input value=${edit.nombre} onInput=${set('nombre')} required placeholder="e.g. QA Agency · requirements analysis" /></label>
        <label class="f"><span>Category</span><input value=${edit.categoria} onInput=${set('categoria')} placeholder="e.g. QA, Automation" /></label>
        <label class="f"><span>Maturity</span><select value=${edit.madurez} onChange=${set('madurez')}>${MADUREZ.map(([k, n]) => html`<option value=${k}>${n}</option>`)}</select></label>
        <label class="f wide"><span>Short description</span><input value=${edit.resumen} onInput=${set('resumen')} /></label>
        <label class="f wide"><span>Link (demo, repository, documentation)</span><input type="url" placeholder="https://" value=${edit.enlace} onInput=${set('enlace')} /></label>
        ${SECCIONES.map(([k, titulo, ayuda]) => html`<label class="f wide"><span>${titulo} · ${ayuda}</span><textarea rows="4" value=${edit[k]} onInput=${set(k)}></textarea></label>`)}
      </div>
      <div class="row" style="margin-top:12px"><span class="spacer"></span>
        <button type="button" onClick=${() => (nueva ? ir('#/catalogo') : setEdit(null))}>Cancel</button>
        <button class="primary" type="submit" disabled=${busy || !edit.nombre.trim()}>${nueva ? 'Add to the catalogue' : 'Save'}</button></div></form></div>`;
  }
  return html`<div>
    <p class="small"><a href="#/catalogo">← Catalogue</a></p>
    <div class="row"><h1 style="margin:0;flex:1">${t.nombre}</h1>${t.madurez && html`<${BadgeMadurez} m=${t.madurez} />`}
      ${puede && html`<button class="primary" onClick=${() => setEdit({ ...VACIA, ...Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v ?? ''])) })}>Edit</button><button class="danger" onClick=${borrar}>Delete</button>`}</div>
    <p class="small muted">${t.categoria || 'No category'}${t.resumen ? ` · ${t.resumen}` : ''}</p>
    ${enlace && html`<p><a href=${enlace} target="_blank" rel="noopener noreferrer">Open link ↗</a></p>`}
    ${SECCIONES.map(([k, titulo]) => html`<section class=${`panel${k === 'clientes_ko' ? ' cat-ko' : ''}`}><h2>${titulo}</h2>
      ${t[k] ? html`<p class="cat-texto">${t[k]}</p>` : html`<p class="small muted">Not filled in yet.</p>`}</section>`)}
  </div>`;
}
