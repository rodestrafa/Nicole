// Nicole: Adoption. One tab per client; an employee fills in the form and the two SVG slides update live. Slides can be exported as SVG.
import { html, useState, useEffect } from '/vendor/preact-htm.js';
import { api, toast, useAsync, ir } from './util.js';
import { CATEGORIAS, FASES, ESTADOS_FASE, normaliza, num, calcula, resumenAuto, lecturaAuto, detalleEficiencia, filtraProyecto, proyectosOpciones, paisDe } from './adopcion-datos.js';
import { AdopcionGlobal, Kpi, Grafico } from './adopcion-global.js';
import { graficoLineas, graficoBarras, graficoColumnas, mesCorto } from './adopcion-graficos.js';
import { slide1, slide2, nombreArchivo } from './adopcion-slides.js';

const mesActual = () => new Date().toISOString().slice(0, 7);

function descarga(nombre, contenido) {
  const url = URL.createObjectURL(new Blob([contenido], { type: 'image/svg+xml;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: nombre });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Adopcion({ me, cat, id }) {
  const { data, error, reload } = useAsync(() => api('adopcion'), []);
  if (error) return html`<div class="panel"><h2>Cannot open Adoption</h2><p>${error.message}</p></div>`;
  if (!data) return html`<p class="cargando">Loading…</p>`;
  const vista = !id ? 'global' : 'cliente';
  const actual = vista === 'cliente' ? data.find((c) => String(c.id) === id) : null;
  return html`<div>
    <h1>Adoption</h1>
    <p class="small muted">Follow-up of the adoption of AI agencies. See all clients with filters or open a client for its overview, adoption, efficiency, evolution and slides.</p>
    <${Pestanas} data=${data} actual=${actual} vista=${vista} cat=${cat} reload=${reload} />
    ${vista === 'global' && html`<${AdopcionGlobal} data=${data} cat=${cat} />`}
    ${vista === 'cliente' && !actual && html`<div class="panel"><h2>Client not found</h2><p><a href="#/adopcion">Back to Adoption</a></p></div>`}
    ${actual && html`<${Cliente} key=${actual.id} c=${actual} me=${me} cat=${cat} reload=${reload} />`}
  </div>`;
}

function Pestanas({ data, actual, vista, cat, reload }) {
  const [nombre, setNombre] = useState('');
  async function alta(e) {
    e.preventDefault();
    try { const r = await api('adopcion', { method: 'POST', body: { cliente: nombre } }); setNombre(''); await reload(); ir(`#/adopcion/${r.id}`); } catch (x) { toast(x.message, true); }
  }
  return html`<div class="ad-tabs" role="tablist" aria-label="Clients">
    <a role="tab" class=${`ad-tab ad-tab-fija${vista === 'global' ? ' on' : ''}`} aria-selected=${vista === 'global'} href="#/adopcion">All clients</a>
    ${data.map((c) => html`<a role="tab" class=${`ad-tab${actual?.id === c.id ? ' on' : ''}`} aria-selected=${actual?.id === c.id} href=${`#/adopcion/${c.id}`}>${c.cliente}</a>`)}
    <form class="ad-alta" onSubmit=${alta}>
      <input list="ad-clientes" aria-label="New client" placeholder="+ Add client" value=${nombre} onInput=${(e) => setNombre(e.target.value)} />
      <datalist id="ad-clientes">${cat.clientes.filter((x) => x.activo && !data.some((c) => c.cliente.toLowerCase() === x.nombre.toLowerCase())).slice(0, 400).map((x) => html`<option value=${x.nombre}></option>`)}</datalist>
      <button class="primary" type="submit" disabled=${!nombre.trim()}>Add</button>
    </form></div>`;
}

const SUBPESTANAS = [['resumen', 'Overview'], ['adopcion', 'Adoption'], ['eficiencia', 'Efficiency'], ['evolucion', 'Evolution'], ['slides', 'Slides'], ['datos', 'Edit data']];
const subDelHash = () => { const s = new URLSearchParams(location.hash.split('?')[1] || '').get('s'); return SUBPESTANAS.some(([k]) => k === s) ? s : 'resumen'; };

function Cliente({ c, me, cat, reload }) {
  const [v, setV] = useState(() => normaliza(c.datos));
  const [proy, setProy] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setV(normaliza(c.datos)); }, [c.actualizado]);
  const sub = subDelHash();
  const cambiado = JSON.stringify(v) !== JSON.stringify(normaliza(c.datos));
  const completo = normaliza(v);
  const opciones = proyectosOpciones(c.cliente, completo, cat);
  const vista = filtraProyecto(completo, proy);
  const etiqueta = proy ? `${c.cliente} · ${proy}` : c.cliente;
  async function guardar() {
    setBusy(true);
    try { await api(`adopcion/${c.id}`, { method: 'PUT', body: { datos: v } }); toast('Saved'); await reload(); } catch (x) { toast(x.message, true); }
    setBusy(false);
  }
  async function borrar() {
    if (!confirm(`Delete the “${c.cliente}” tab and all its adoption data? This cannot be undone.`)) return;
    try { await api(`adopcion/${c.id}`, { method: 'DELETE' }); toast('Deleted'); await reload(); ir('#/adopcion'); } catch (x) { toast(x.message, true); }
  }
  return html`<div>
    <div class="row" style="gap:8px;margin:12px 0 4px">
      <h2 style="margin:0;flex:1">${c.cliente}</h2>
      ${me.permisos?.maestros && html`<button class="danger" onClick=${borrar}>Delete tab</button>`}
    </div>
    <p class="small muted">${c.actualizado_por ? `Last update ${c.actualizado} by ${c.actualizado_por}` : 'No data saved yet'}${cambiado ? ' · unsaved changes (all the pages already show them)' : ''}</p>
    ${sub !== 'datos' && html`<div class="ad-proy">${opciones.length > 0 && html`<label>Project <select aria-label="Project" value=${proy} onChange=${(e) => setProy(e.target.value)}>
      <option value="">All projects (${c.cliente})</option>${opciones.map((x) => html`<option value=${x}>${x}</option>`)}</select></label>`}
      <a class="btn" href=${`#/informe?c=${c.id}`}>Report a month</a></div>`}
    <nav class="ad-sub" aria-label="Sections of the client">${SUBPESTANAS.map(([k, n]) => html`<a class=${`ad-subtab${sub === k ? ' on' : ''}`} aria-current=${sub === k ? 'page' : undefined} href=${`#/adopcion/${c.id}?s=${k}`}>${n}</a>`)}</nav>
    <div class="ad-pagina">
      ${sub === 'resumen' && html`<${Resumen} v=${vista} />`}
      ${sub === 'adopcion' && html`<${PaginaAdopcion} v=${vista} />`}
      ${sub === 'eficiencia' && html`<${PaginaEficiencia} v=${vista} />`}
      ${sub === 'evolucion' && html`<${PaginaEvolucion} v=${vista} />`}
      ${sub === 'slides' && html`<${PaginaSlides} c=${c} nombre=${etiqueta} v=${vista} />`}
      ${sub === 'datos' && html`<${Formulario} v=${v} setV=${setV} cat=${cat} cliente=${c.cliente} />`}
    </div>
    <div class="barra-guardar"><span>${cambiado ? 'You have unsaved changes' : 'All changes saved'}</span>
      <button disabled=${!cambiado || busy} onClick=${() => setV(normaliza(c.datos))}>Discard</button>
      <button class="primary" disabled=${!cambiado || busy} onClick=${guardar}>${busy ? 'Saving…' : 'Save changes'}</button></div>
  </div>`;
}

// ---------- Follow-up pages (read from the same data as the slides) ----------
const pc = (n) => (n == null ? '—' : `${Math.round(n)}%`);
const nf = (n) => (n == null ? '—' : String(Math.round(n * 10) / 10));
const claseScore = (n) => (n == null ? '' : n >= 60 ? 'ok' : n >= 30 ? 'warn' : 'bad');
const Vacio = ({ texto }) => html`<p class="small muted">${texto} <a href="#" onClick=${(e) => { e.preventDefault(); location.hash = location.hash.replace(/\?.*$/, '') + '?s=datos'; }}>Fill it in</a>.</p>`;

function Resumen({ v }) {
  const k = calcula(v); const ef = k.eficiencia;
  return html`<div>
    <div class="ad-kpis">
      <${Kpi} t="Score" n=${k.score ?? '—'} s="50 % implementation + 50 % adoption" c=${claseScore(k.score)} />
      <${Kpi} t="Initiatives implemented" n=${pc(k.implantacion)} s=${k.ultimo ? `${nf(k.ultimo.implantadas)} of ${nf(k.ultimo.identificadas)} · ${mesCorto(k.ultimo.mes)}` : 'No monthly record'} />
      <${Kpi} t="People using AI" n=${pc(k.adopcion)} s=${k.ultimo?.equipo ? `${nf(k.ultimo.usuarios)} of ${nf(k.ultimo.equipo)}` : k.qasTotal != null ? `${nf(k.qasIA)} of ${nf(k.qasTotal)} QAs` : ''} />
      <${Kpi} t="Projects using AI" n=${pc(k.pctProyectos)} s=${v.proyectos.total != null ? `${nf(v.proyectos.conIA)} of ${nf(v.proyectos.total)}` : ''} />
      <${Kpi} t="Hours saved" n=${ef.n ? `${nf(ef.neto)} h` : '—'} s=${ef.n ? `${pc(ef.reduccion)} less time` : 'No efficiency evidence'} c=${ef.n ? (ef.neto >= 0 ? 'ok' : 'bad') : ''} />
      <${Kpi} t="Agencies deployed" n=${`${k.agenciasN} / ${CATEGORIAS.length}`} s=${v.fase ? `${v.fase}${v.estadoFase ? ` · ${v.estadoFase}` : ''}` : 'No phase set'} />
    </div>
    <div class="ad-2col">
      <section class="panel"><h2>Executive summary</h2><p>${v.resumen || resumenAuto(v, k)}</p>
        <h2 style="margin-top:14px">Management reading</h2><p>${v.lectura || lecturaAuto(v, k)}</p></section>
      <section class="panel"><h2>Status</h2><dl class="ad-dl">
        <dt>Country · sector</dt><dd>${[v.pais, v.sector].filter(Boolean).join(' · ') || '—'}</dd>
        <dt>Contact lead</dt><dd>${v.lider || '—'}</dd>
        <dt>Phase</dt><dd>${v.fase || '—'}${v.estadoFase ? ` · ${v.estadoFase}` : ''}</dd>
        <dt>Assistant</dt><dd>${v.asistente || '—'}</dd>
        <dt>Source</dt><dd>${v.fuente.fichero ? `${v.fuente.fichero}${v.fuente.modificado ? ` · modified ${v.fuente.modificado}` : ''}` : '—'}</dd>
        <dt>Early adopters</dt><dd>${v.earlyAdopters.n != null ? nf(v.earlyAdopters.n) : '—'}${v.earlyAdopters.nombres ? ` · ${v.earlyAdopters.nombres}` : ''}</dd></dl></section>
    </div>
    <section class="panel"><h2>AI agencies deployed</h2><div class="chips">${CATEGORIAS.map(([key, n]) => html`<span class=${`chip${v.agencias.includes(key) ? ' on' : ''}`}>${n}</span>`)}</div></section>
    ${k.serie.length >= 2 && html`<section class="panel"><h2>Evolution</h2><${Grafico} svg=${graficoLineas(k.serie.map((p) => ({ mes: p.mes, a: p.implantacion, b: p.adopcion })))} /><${Leyenda} /></section>`}
    ${k.score == null && html`<${Vacio} texto="The score needs the monthly record of initiatives and people." />`}
  </div>`;
}

const Leyenda = () => html`<p class="small ad-leyenda"><span class="ad-sw gr-a"></span> Implementation <span class="ad-sw gr-b"></span> Adoption (people)</p>`;

function PaginaAdopcion({ v }) {
  const k = calcula(v); const q = v.qas; const hist = [...v.historico].sort((a, b) => b.mes.localeCompare(a.mes));
  const fila = (n, x, ag) => html`<tr><td>${n}</td><td class="num">${nf(x)}</td><td class="num">${nf(ag)}</td><td class="num">${pc(x ? (ag ?? 0) / x * 100 : null)}</td></tr>`;
  return html`<div>
    <div class="ad-2col">
      <section class="panel"><h2>QAs by profile</h2><div class="tabla-scroll"><table class="t"><thead><tr><th>Profile</th><th class="num">Assigned</th><th class="num">Using agents</th><th class="num">%</th></tr></thead><tbody>
        ${fila('Functional', q.funcionales, q.agentesFuncionales)}${fila('Automation', q.automatizacion, q.agentesAutomatizacion)}${fila('Hybrid', q.hibridos, q.agentesHibridos)}
        <tr><td><b>Total</b></td><td class="num"><b>${nf(k.qasTotal)}</b></td><td class="num"><b>${nf(k.qasIA)}</b></td><td class="num"><b>${pc(k.pctQAs)}</b></td></tr></tbody></table></div>
        <p class="small muted">EAs (early adopters among the QAs): ${nf(q.eas)}</p></section>
      <section class="panel"><h2>Projects</h2><dl class="ad-dl"><dt>At the client</dt><dd>${nf(v.proyectos.total)}</dd><dt>Using AI agents</dt><dd>${nf(v.proyectos.conIA)}</dd><dt>Share with AI</dt><dd>${pc(k.pctProyectos)}</dd></dl></section>
    </div>
    <section class="panel"><h2>AI agencies by category</h2><div class="ad-cats">${CATEGORIAS.map(([key, n]) => html`<div class=${`ad-cat${v.agencias.includes(key) ? ' on' : ''}`}><span>${v.agencias.includes(key) ? '✓' : '–'}</span>${n}</div>`)}</div>
      <p class="small muted">${k.agenciasN} of ${CATEGORIAS.length} categories have an agency deployed.</p></section>
    <section class="panel"><h2>Initiatives and people by month</h2>
      ${hist.length ? html`<div class="tabla-scroll"><table class="t"><thead><tr><th>Month</th><th class="num">Identified</th><th class="num">Implemented</th><th class="num">Implementation</th><th class="num">Team</th><th class="num">Using AI</th><th class="num">Adoption</th></tr></thead><tbody>
        ${hist.map((r) => html`<tr><td>${mesCorto(r.mes)}</td><td class="num">${nf(r.identificadas)}</td><td class="num">${nf(r.implantadas)}</td><td class="num">${pc(r.identificadas ? (r.implantadas ?? 0) / r.identificadas * 100 : null)}</td>
          <td class="num">${nf(r.equipo)}</td><td class="num">${nf(r.usuarios)}</td><td class="num">${pc(r.equipo ? (r.usuarios ?? 0) / r.equipo * 100 : null)}</td></tr>`)}</tbody></table></div>`
    : html`<${Vacio} texto="No monthly record yet." />`}</section>
  </div>`;
}

function PaginaEficiencia({ v }) {
  const k = calcula(v); const ef = k.eficiencia; const det = detalleEficiencia(v);
  if (!ef.n) return html`<section class="panel"><h2>Efficiency</h2><${Vacio} texto="No efficiency evidence yet. Rows with zero hours and zero artefacts do not count." /></section>`;
  return html`<div>
    <div class="ad-kpis">
      <${Kpi} t="Net saving" n=${`${nf(ef.neto)} h`} s="hours without AI − hours with AI" c=${ef.neto >= 0 ? 'ok' : 'bad'} />
      <${Kpi} t="Time reduction" n=${pc(ef.reduccion)} s=${`${nf(ef.horasSin)} h → ${nf(ef.horasCon)} h`} />
      <${Kpi} t="Artefacts with AI" n=${pc(ef.pctIA)} s=${`${nf(ef.artefactosIA)} of ${nf(ef.artefactos)}`} />
      <${Kpi} t="Records measured" n=${ef.n} s="initiative-month rows" />
    </div>
    <div class="ad-2col">
      <section class="panel"><h2>Hours saved by initiative</h2><${Grafico} svg=${graficoBarras(det.porIniciativa)} /></section>
      <section class="panel"><h2>Hours saved per month</h2><${Grafico} svg=${graficoColumnas(det.porMes)} /></section>
    </div>
    <section class="panel"><h2>Detail by initiative</h2><div class="tabla-scroll"><table class="t"><thead><tr><th>Month</th><th>Initiative</th><th class="num">Without AI</th><th class="num">With AI</th><th class="num">Saving</th><th class="num">Reduction</th><th class="num">Artefacts with AI</th></tr></thead><tbody>
      ${det.filas.map((r) => html`<tr><td>${mesCorto(r.mes)}</td><td>${r.iniciativa || '—'}</td><td class="num">${nf(r.horasSin)}</td><td class="num">${nf(r.horasCon)}</td><td class="num">${nf(r.ahorro)}</td><td class="num">${pc(r.reduccion)}</td><td class="num">${r.artefactos != null ? `${nf(r.artefactosIA)} / ${nf(r.artefactos)}` : '—'}</td></tr>`)}</tbody></table></div>
      <p class="small muted">Savings are the sum of the measured activities; check possible overlaps between initiatives that reuse the same artefacts before adding volumes.</p></section>
  </div>`;
}

function PaginaEvolucion({ v }) {
  const k = calcula(v); const det = detalleEficiencia(v);
  const meses = [...new Set([...k.serie.map((p) => p.mes), ...det.porMes.map((p) => p.etiqueta)])].sort();
  const ahorro = new Map(det.porMes.map((p) => [p.etiqueta, p.valor]));
  if (k.serie.length < 2 && det.porMes.length < 2) return html`<section class="panel"><h2>Evolution</h2><${Vacio} texto="At least two months of data are needed to show an evolution." /></section>`;
  return html`<div>
    ${k.serie.length >= 2 && html`<section class="panel"><h2>Implementation and adoption</h2><${Grafico} svg=${graficoLineas(k.serie.map((p) => ({ mes: p.mes, a: p.implantacion, b: p.adopcion })))} /><${Leyenda} />
      <p class="small muted">A month without a record is a gap, not a zero.</p></section>`}
    ${det.porMes.length >= 2 && html`<section class="panel"><h2>Hours saved per month</h2><${Grafico} svg=${graficoColumnas(det.porMes)} /></section>`}
    <section class="panel"><h2>Monthly history</h2><div class="tabla-scroll"><table class="t"><thead><tr><th>Month</th><th class="num">Implementation</th><th class="num">Adoption</th><th class="num">Hours saved</th></tr></thead><tbody>
      ${meses.map((m) => { const p = k.serie.find((x) => x.mes === m); return html`<tr><td>${mesCorto(m)}</td><td class="num">${pc(p?.implantacion)}</td><td class="num">${pc(p?.adopcion)}</td><td class="num">${ahorro.has(m) ? nf(ahorro.get(m)) : '—'}</td></tr>`; })}</tbody></table></div></section>
  </div>`;
}

function PaginaSlides({ c, nombre, v }) {
  const meta = { actualizado: c.actualizado };
  const s1 = slide1(nombre, v, meta); const s2 = slide2(nombre, v, meta);
  const exporta = (n) => descarga(nombreArchivo(nombre, n), n === 1 ? s1 : s2);
  return html`<div>
    <div class="row" style="gap:8px;margin-bottom:12px"><span class="small muted" style="flex:1">The slides are built from this client's data and update by themselves. Export them as SVG to edit them in PowerPoint, Inkscape or Illustrator.</span>
      <button onClick=${() => exporta(1)} title="Diagnosis slide">Export slide 1 (SVG)</button>
      <button onClick=${() => exporta(2)} title="Acceleration plan slide">Export slide 2 (SVG)</button>
      <button onClick=${() => { exporta(1); setTimeout(() => exporta(2), 300); }}>Export both</button></div>
    <div class="ad-slides">
      <figure class="ad-slide"><div role="img" aria-label="Slide 1 preview" dangerouslySetInnerHTML=${{ __html: s1 }}></div><figcaption>Slide 1 · Adoption diagnosis</figcaption></figure>
      <figure class="ad-slide"><div role="img" aria-label="Slide 2 preview" dangerouslySetInnerHTML=${{ __html: s2 }}></div><figcaption>Slide 2 · 90-day acceleration plan</figcaption></figure>
    </div></div>`;
}

// ---------- Form ----------
const Campo = ({ etiqueta, children, ancho }) => html`<label class=${`f${ancho ? ' wide' : ''}`}><span>${etiqueta}</span>${children}</label>`;
const Texto = ({ etiqueta, v, onChange, ancho, ...r }) => html`<${Campo} etiqueta=${etiqueta} ancho=${ancho}><input value=${v ?? ''} onInput=${(e) => onChange(e.target.value)} ...${r} /></${Campo}>`;
// Half-typed numbers ("1.") report badInput: ignore them so the field is not wiped while typing
const leeNum = (e) => (e.target.validity.badInput ? undefined : num(e.target.value));
const Numero = ({ etiqueta, v, onChange }) => html`<${Campo} etiqueta=${etiqueta}><input type="number" min="0" step="any" value=${v ?? ''} onInput=${(e) => { const n = leeNum(e); if (n !== undefined) onChange(n); }} /></${Campo}>`;
const Seccion = ({ titulo, ayuda, children, abierta }) => html`<details class="panel ad-seccion" open=${abierta}><summary><h2>${titulo}</h2>${ayuda && html`<span class="small muted">${ayuda}</span>`}</summary>${children}</details>`;

function Formulario({ v, setV, cat, cliente }) {
  const set = (o) => setV((x) => ({ ...x, ...o }));
  const sub = (k) => (o) => setV((x) => ({ ...x, [k]: { ...x[k], ...o } }));
  const k = calcula(v);
  const alterna = (clave) => set({ agencias: v.agencias.includes(clave) ? v.agencias.filter((a) => a !== clave) : [...v.agencias, clave] });
  const fila = (lista, i, o) => lista.map((r, j) => (j === i ? { ...r, ...o } : r));
  return html`<div class="ad-form">
    <${Seccion} titulo="Client" abierta=${true}><div class="grid">
      <${Texto} etiqueta=${`Country${!v.pais && paisDe(cliente, v, cat) ? ` (from Lists: ${paisDe(cliente, v, cat)})` : ''}`} v=${v.pais} list="ad-paises" onChange=${(x) => set({ pais: x })} />
      <datalist id="ad-paises">${(cat?.paises || []).map((p) => html`<option value=${p}></option>`)}</datalist>
      <datalist id="ad-proyectos">${proyectosOpciones(cliente, v, cat).map((p) => html`<option value=${p}></option>`)}</datalist>
      <${Texto} etiqueta="Sector" v=${v.sector} onChange=${(x) => set({ sector: x })} />
      <${Texto} etiqueta="Contact lead" v=${v.lider} onChange=${(x) => set({ lider: x })} />
    </div></${Seccion}>
    <${Seccion} titulo="Projects and QAs" ayuda="Slide 1 · adoption by projects and among the QAs" abierta=${true}><div class="grid">
      <${Numero} etiqueta="Projects at the client" v=${v.proyectos.total} onChange=${(x) => sub('proyectos')({ total: x })} />
      <${Numero} etiqueta="Projects using AI agents" v=${v.proyectos.conIA} onChange=${(x) => sub('proyectos')({ conIA: x })} />
      <${Numero} etiqueta="QAs assigned · functional" v=${v.qas.funcionales} onChange=${(x) => sub('qas')({ funcionales: x })} />
      <${Numero} etiqueta="QAs assigned · automation" v=${v.qas.automatizacion} onChange=${(x) => sub('qas')({ automatizacion: x })} />
      <${Numero} etiqueta="QAs assigned · hybrid" v=${v.qas.hibridos} onChange=${(x) => sub('qas')({ hibridos: x })} />
      <${Numero} etiqueta="EAs (early adopters among QAs)" v=${v.qas.eas} onChange=${(x) => sub('qas')({ eas: x })} />
      <${Numero} etiqueta="QAs using agents · functional" v=${v.qas.agentesFuncionales} onChange=${(x) => sub('qas')({ agentesFuncionales: x })} />
      <${Numero} etiqueta="QAs using agents · automation" v=${v.qas.agentesAutomatizacion} onChange=${(x) => sub('qas')({ agentesAutomatizacion: x })} />
      <${Numero} etiqueta="QAs using agents · hybrid" v=${v.qas.agentesHibridos} onChange=${(x) => sub('qas')({ agentesHibridos: x })} />
    </div><p class="small muted">Totals and percentages are calculated: QAs assigned = functional + automation + hybrid.</p></${Seccion}>
    <${Seccion} titulo="AI agencies deployed" ayuda=${`${k.agenciasN} of ${CATEGORIAS.length}`}>
      <div class="chips">${CATEGORIAS.map(([clave, nombre]) => html`<button type="button" class=${`chip${v.agencias.includes(clave) ? ' on' : ''}`} aria-pressed=${v.agencias.includes(clave)} onClick=${() => alterna(clave)}>${nombre}</button>`)}</div></${Seccion}>
    <${Seccion} titulo="Adoption phase and early adopters"><div class="grid">
      <${Campo} etiqueta="Phase"><select value=${v.fase} onChange=${(e) => set({ fase: e.target.value })}><option value="">—</option>${FASES.map((x) => html`<option value=${x}>${x}</option>`)}</select></${Campo}>
      <${Campo} etiqueta="Status"><select value=${v.estadoFase} onChange=${(e) => set({ estadoFase: e.target.value })}><option value="">—</option>${ESTADOS_FASE.map((x) => html`<option value=${x}>${x}</option>`)}</select></${Campo}>
      <${Texto} etiqueta="Assistant (e.g. GitHub Copilot)" v=${v.asistente} onChange=${(x) => set({ asistente: x })} />
      <${Numero} etiqueta="Early adopters" v=${v.earlyAdopters.n} onChange=${(x) => sub('earlyAdopters')({ n: x })} />
      <${Texto} etiqueta="Early adopters · names" ancho=${true} v=${v.earlyAdopters.nombres} onChange=${(x) => sub('earlyAdopters')({ nombres: x })} />
    </div></${Seccion}>
    <${Seccion} titulo="Initiatives and people by month" ayuda="From the scoring dashboard · implementation, adoption, score and evolution">
      <p class="small muted">One row per month (and project, if you report by project; the client total adds them up). Implementation = implemented / identified. Adoption = people using AI / team. The score is the average of both, using the latest month.</p>
      ${v.historico.map((r, i) => html`<div class="ad-fila">
        <input type="month" aria-label="Month" value=${r.mes} onInput=${(e) => set({ historico: fila(v.historico, i, { mes: e.target.value }) })} />
        <input list="ad-proyectos" aria-label="Project" placeholder="Whole client" value=${r.proyecto} onInput=${(e) => set({ historico: fila(v.historico, i, { proyecto: e.target.value }) })} />
        ${[['identificadas', 'Identified'], ['implantadas', 'Implemented'], ['equipo', 'Team'], ['usuarios', 'Using AI']].map(([kk, n]) => html`<input type="number" min="0" step="any" aria-label=${n} placeholder=${n} value=${r[kk] ?? ''} onInput=${(e) => { const n = leeNum(e); if (n !== undefined) set({ historico: fila(v.historico, i, { [kk]: n }) }); }} />`)}
        <button type="button" aria-label="Remove row" onClick=${() => set({ historico: v.historico.filter((_, j) => j !== i) })}>✕</button></div>`)}
      <button type="button" onClick=${() => set({ historico: [...v.historico, { mes: mesActual(), proyecto: '', identificadas: null, implantadas: null, equipo: null, usuarios: null }].slice(0, 120) })}>+ Add month</button>
    </${Seccion}>
    <${Seccion} titulo="Efficiency by initiative" ayuda="From the scoring dashboard · hours without and with AI, artefacts">
      <p class="small muted">Savings = hours without AI − hours with AI. Rows with zero hours and zero artefacts are not counted as evidence.</p>
      ${v.eficiencia.map((r, i) => html`<div class="ad-fila ad-fila-ef">
        <input type="month" aria-label="Month" value=${r.mes} onInput=${(e) => set({ eficiencia: fila(v.eficiencia, i, { mes: e.target.value }) })} />
        <input list="ad-proyectos" aria-label="Project" placeholder="Whole client" value=${r.proyecto} onInput=${(e) => set({ eficiencia: fila(v.eficiencia, i, { proyecto: e.target.value }) })} />
        <input aria-label="Initiative" placeholder="Initiative" value=${r.iniciativa} onInput=${(e) => set({ eficiencia: fila(v.eficiencia, i, { iniciativa: e.target.value }) })} />
        ${[['horasSin', 'Hours without AI'], ['horasCon', 'Hours with AI'], ['artefactos', 'Artefacts'], ['artefactosIA', 'Artefacts with AI']].map(([kk, n]) => html`<input type="number" min="0" step="any" aria-label=${n} placeholder=${n} value=${r[kk] ?? ''} onInput=${(e) => { const n = leeNum(e); if (n !== undefined) set({ eficiencia: fila(v.eficiencia, i, { [kk]: n }) }); }} />`)}
        <button type="button" aria-label="Remove row" onClick=${() => set({ eficiencia: v.eficiencia.filter((_, j) => j !== i) })}>✕</button></div>`)}
      <button type="button" onClick=${() => set({ eficiencia: [...v.eficiencia, { mes: mesActual(), proyecto: '', iniciativa: '', horasSin: null, horasCon: null, artefactos: null, artefactosIA: null }].slice(0, 300) })}>+ Add initiative</button>
    </${Seccion}>
    <${Seccion} titulo="Texts of slide 1" ayuda="Leave empty to use the automatic text">
      <${Campo} etiqueta="Executive summary" ancho=${true}><textarea rows="2" placeholder=${resumenAuto(v, k)} value=${v.resumen} onInput=${(e) => set({ resumen: e.target.value })}></textarea></${Campo}>
      <${Campo} etiqueta="Management reading" ancho=${true}><textarea rows="2" placeholder=${lecturaAuto(v, k)} value=${v.lectura} onInput=${(e) => set({ lectura: e.target.value })}></textarea></${Campo}>
    </${Seccion}>
    <${Seccion} titulo="Plan of slide 2" ayuda="90-day acceleration plan · starts from the template"><${Plan} v=${v} setV=${setV} /></${Seccion}>
  </div>`;
}

function Plan({ v, setV }) {
  const pl = v.plan;
  const set = (o) => setV((x) => ({ ...x, plan: { ...x.plan, ...o } }));
  const setFase = (i, o) => set({ fases: pl.fases.map((f, j) => (j === i ? { ...f, ...o } : f)) });
  return html`<div>
    <${Campo} etiqueta="Initial decision" ancho=${true}><textarea rows="2" value=${pl.decision} onInput=${(e) => set({ decision: e.target.value })}></textarea></${Campo}>
    <${Texto} etiqueta="Note next to the itinerary title" ancho=${true} v=${pl.nota} onChange=${(x) => set({ nota: x })} />
    ${pl.fases.map((f, i) => html`<fieldset class="ad-fase"><legend>Phase ${i + 1}</legend><div class="grid">
      <${Texto} etiqueta="Title" v=${f.titulo} onChange=${(x) => setFase(i, { titulo: x })} />
      <${Texto} etiqueta="Days" v=${f.dias} onChange=${(x) => setFase(i, { dias: x })} />
      ${f.puntos.map((p, j) => html`<${Texto} etiqueta=${`Action ${j + 1}`} ancho=${true} v=${p} onChange=${(x) => setFase(i, { puntos: f.puntos.map((y, n) => (n === j ? x : y)) })} />`)}
      <${Texto} etiqueta="Output" v=${f.salida} onChange=${(x) => setFase(i, { salida: x })} />
      <${Texto} etiqueta="Focal point" v=${f.focal} onChange=${(x) => setFase(i, { focal: x })} />
    </div></fieldset>`)}
    <fieldset class="ad-fase"><legend>Milestones of the first cycle</legend><div class="grid">
      ${pl.hitos.map((h, i) => html`<${Texto} etiqueta=${`Milestone ${i + 1} · value`} v=${h.valor} onChange=${(x) => set({ hitos: pl.hitos.map((y, n) => (n === i ? { ...y, valor: x } : y)) })} />
        <${Texto} etiqueta=${`Milestone ${i + 1} · text`} v=${h.texto} onChange=${(x) => set({ hitos: pl.hitos.map((y, n) => (n === i ? { ...y, texto: x } : y)) })} />`)}
    </div></fieldset>
    <${Texto} etiqueta="Governance panel · line 1" ancho=${true} v=${pl.gobernanza[0]} onChange=${(x) => set({ gobernanza: [x, pl.gobernanza[1]] })} />
    <${Texto} etiqueta="Governance panel · line 2" ancho=${true} v=${pl.gobernanza[1]} onChange=${(x) => set({ gobernanza: [pl.gobernanza[0], x] })} />
    <${Campo} etiqueta="Approvals required" ancho=${true}><textarea rows="2" value=${pl.aprobaciones} onInput=${(e) => set({ aprobaciones: e.target.value })}></textarea></${Campo}>
  </div>`;
}
