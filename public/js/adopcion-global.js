// Nicole: Adoption · all clients together, with filters by country, client and project.
import { html, useState } from '/vendor/preact-htm.js';
import { normaliza, resumenGlobal, paisDe, proyectosOpciones, agregaMeses } from './adopcion-datos.js';
import { graficoLineas, graficoBarras, mesCorto } from './adopcion-graficos.js';

const pc = (n) => (n == null ? '—' : `${Math.round(n)}%`);
const nf = (n) => (n == null ? '—' : String(Math.round(n * 10) / 10));
const claseScore = (n) => (n == null ? '' : n >= 60 ? 'ok' : n >= 30 ? 'warn' : 'bad');
export const mesActual = () => new Date().toISOString().slice(0, 7);

export function AdopcionGlobal({ data, cat }) {
  const [f, setF] = useState({ pais: '', cliente: '', proyecto: '' });
  const set = (o) => setF((x) => ({ ...x, ...o }));
  const todos = data.map((c) => ({ ...c, d: normaliza(c.datos) }));
  // Options depend on each other: countries of all clients; clients of the chosen country; projects of the clients still in play
  const paises = [...new Set(todos.map((c) => paisDe(c.cliente, c.d, cat)).filter(Boolean))].sort();
  const hayNinguno = todos.some((c) => !paisDe(c.cliente, c.d, cat));
  const clientesOpc = todos.filter((c) => !f.pais || (f.pais === '__none' ? !paisDe(c.cliente, c.d, cat) : paisDe(c.cliente, c.d, cat) === f.pais));
  const proyectosOpc = [...new Set(clientesOpc.filter((c) => !f.cliente || String(c.id) === f.cliente).flatMap((c) => proyectosOpciones(c.cliente, c.d, cat)))].sort((a, b) => a.localeCompare(b));
  const r = resumenGlobal(data, f, cat);
  const t = r.totales;
  const filtrado = f.pais || f.cliente || f.proyecto;
  const orden = [...r.filas].sort((a, b) => (b.k.score ?? -1) - (a.k.score ?? -1) || a.cliente.localeCompare(b.cliente));
  const mes = mesActual();
  const pendientes = r.filas.filter((x) => !agregaMeses(x.datos.historico).some((m) => m.mes === mes));
  return html`<div>
    <section class="panel ad-filtros" aria-label="Filters"><div class="grid">
      <label class="f"><span>Country</span><select value=${f.pais} onChange=${(e) => set({ pais: e.target.value, cliente: '', proyecto: '' })}>
        <option value="">All countries</option>${paises.map((p) => html`<option value=${p}>${p}</option>`)}${hayNinguno && html`<option value="__none">No country set</option>`}</select></label>
      <label class="f"><span>Client</span><select value=${f.cliente} onChange=${(e) => set({ cliente: e.target.value, proyecto: '' })}>
        <option value="">All clients</option>${clientesOpc.map((c) => html`<option value=${c.id}>${c.cliente}</option>`)}</select></label>
      <label class="f"><span>Project</span><select value=${f.proyecto} onChange=${(e) => set({ proyecto: e.target.value })}>
        <option value="">All projects</option>${proyectosOpc.map((p) => html`<option value=${p}>${p}</option>`)}</select></label>
      <div class="f"><span> </span><button type="button" disabled=${!filtrado} onClick=${() => setF({ pais: '', cliente: '', proyecto: '' })}>Reset filters</button></div>
    </div>
    ${!paises.length && html`<p class="small muted">Countries come from the client sheet or from the matching client in Lists. Set “Country” in a client's Edit data to use this filter.</p>`}</section>
    ${!r.filas.length ? html`<section class="panel"><p class="muted">No client matches these filters.</p></section>` : html`<div>
    <div class="ad-kpis">
      <${Kpi} t="Clients" n=${t.clientes} s=${`${t.conMedicion} with monthly data`} />
      <${Kpi} t="Average score" n=${t.scoreMedio ?? '—'} s="clients with both KPIs measured" c=${claseScore(t.scoreMedio)} />
      <${Kpi} t="Initiatives implemented" n=${pc(t.implantacion)} s="latest month of each client" />
      <${Kpi} t="People using AI" n=${pc(t.adopcion)} s=${t.personas ? `${nf(t.usuarios)} of ${nf(t.personas)} people` : ''} />
      <${Kpi} t="Hours saved" n=${r.filas.some((x) => x.k.eficiencia.n) ? `${nf(t.horasNeto)} h` : '—'} s=${t.reduccion != null ? `${pc(t.reduccion)} less time` : 'No efficiency evidence'} c=${r.filas.some((x) => x.k.eficiencia.n) ? (t.horasNeto >= 0 ? 'ok' : 'bad') : ''} />
    </div>
    <section class="panel"><h2>Clients</h2><div class="tabla-scroll"><table class="t"><thead><tr><th>Client</th><th>Country</th><th>Sector</th><th>Last month</th><th class="num">Implementation</th><th class="num">Adoption</th><th class="num">Score</th><th class="num">Hours saved</th></tr></thead><tbody>
      ${orden.map((x) => html`<tr class="click" onClick=${() => { location.hash = `#/adopcion/${x.id}`; }}>
        <td><a href=${`#/adopcion/${x.id}`}><b>${x.cliente}</b></a></td><td>${x.pais || '—'}</td><td>${x.sector || '—'}</td>
        <td>${x.k.ultimo ? mesCorto(x.k.ultimo.mes) : html`<span class="muted">No data</span>`}</td>
        <td class="num">${pc(x.k.implantacion)}</td><td class="num">${pc(x.k.adopcion)}</td>
        <td class="num">${x.k.score != null ? html`<span class=${`ad-score ${claseScore(x.k.score)}`}>${x.k.score}</span>` : '—'}</td>
        <td class="num">${x.k.eficiencia.n ? nf(x.k.eficiencia.neto) : '—'}</td></tr>`)}</tbody></table></div>
      <p class="small muted">Score = 50 % implementation + 50 % adoption of the latest month. “No data” means nothing has been reported yet, not that the client does not use AI.</p></section>
    <div class="ad-2col">
      <section class="panel"><h2>Score ranking</h2><${Grafico} svg=${graficoBarras(orden.filter((x) => x.k.score != null).map((x) => ({ etiqueta: x.cliente, valor: x.k.score })), { unidad: '', maxItems: 15 })} /></section>
      <section class="panel"><h2>Hours saved by client</h2><${Grafico} svg=${graficoBarras([...orden].filter((x) => x.k.eficiencia.n).sort((a, b) => b.k.eficiencia.neto - a.k.eficiencia.neto).map((x) => ({ etiqueta: x.cliente, valor: x.k.eficiencia.neto })), { maxItems: 15 })} /></section>
    </div>
    ${r.serie.length >= 2 && html`<section class="panel"><h2>Evolution</h2><${Grafico} svg=${graficoLineas(r.serie.map((p) => ({ mes: p.mes, a: p.implantacion, b: p.adopcion })))} />
      <p class="small ad-leyenda"><span class="ad-sw gr-a"></span> Implementation <span class="ad-sw gr-b"></span> Adoption (people)</p>
      <p class="small muted">Each month adds up only the clients that reported it (${r.serie.map((p) => `${mesCorto(p.mes)}: ${p.clientes}`).join(' · ')}), so changes are not a homogeneous variation.</p></section>`}
    <section class="panel"><h2>Pending for ${mesCorto(mes)}</h2>
      ${pendientes.length ? html`<p class="small muted">No monthly report yet this month:</p><div class="chips">${pendientes.map((x) => html`<a class="chip" href=${`#/informe?c=${x.id}`}>${x.cliente}</a>`)}</div>`
    : html`<p class="small muted">Every client in this view has reported this month.</p>`}</section></div>`}
  </div>`;
}

export const Kpi = ({ t, n, s, c }) => html`<div class=${`ad-kpi ${c || ''}`}><span class="ad-kpi-n">${n}</span><span class="ad-kpi-t">${t}</span>${s && html`<span class="ad-kpi-s">${s}</span>`}</div>`;
export const Grafico = ({ svg }) => html`<div class="ad-grafico" dangerouslySetInnerHTML=${{ __html: svg }}></div>`;
