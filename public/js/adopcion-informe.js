// Nicole: Adoption · monthly report. Anyone fills in the month of a client (and project); the data and the slides update by themselves.
import { html, useState, useEffect } from '/vendor/preact-htm.js';
import { api, toast, useAsync } from './util.js';
import { FASES, ESTADOS_FASE, normaliza, num, calcula, agregaMeses, proyectosOpciones } from './adopcion-datos.js';
import { mesCorto } from './adopcion-graficos.js';
import { mesActual } from './adopcion-global.js';

const vacioEf = () => ({ iniciativa: '', horasSin: null, horasCon: null, artefactos: null, artefactosIA: null });
const hashParam = (k) => new URLSearchParams(location.hash.split('?')[1] || '').get(k);
const nv = (e) => (e.target.validity.badInput ? undefined : num(e.target.value));

// Page of its own (menu: Monthly report): loads the clients and shows the form, no need to open Adoption
export function PaginaInforme({ cat }) {
  const { data, error, reload } = useAsync(() => api('adopcion'), []);
  if (error) return html`<div class="panel"><h2>Cannot open the monthly report</h2><p>${error.message}</p></div>`;
  if (!data) return html`<p class="cargando">Loading…</p>`;
  return html`<div><h1>Monthly report</h1><${Informe} data=${data} cat=${cat} reload=${reload} /></div>`;
}

export function Informe({ data, cat, reload }) {
  const inicial = data.find((c) => String(c.id) === hashParam('c'))?.id ?? data[0]?.id ?? '';
  const [clienteId, setClienteId] = useState(inicial);
  const [mes, setMes] = useState(mesActual());
  const [proyecto, setProyecto] = useState('');
  const [h, setH] = useState({ identificadas: null, implantadas: null, equipo: null, usuarios: null });
  const [ef, setEf] = useState([vacioEf()]);
  const [inst, setInst] = useState({ proyectosTotal: null, proyectosConIA: null, fase: '', estadoFase: '', asistente: '', earlyAdopters: null });
  const [busy, setBusy] = useState(false);
  const cliente = data.find((c) => String(c.id) === String(clienteId));
  const d = cliente ? normaliza(cliente.datos) : null;
  // Load what is already reported for that month and project (so the form also corrects), and show the previous month as a reference
  useEffect(() => {
    if (!d) return;
    const fila = d.historico.filter((r) => r.mes === mes && r.proyecto === proyecto);
    setH(fila.length ? { identificadas: fila[0].identificadas, implantadas: fila[0].implantadas, equipo: fila[0].equipo, usuarios: fila[0].usuarios } : { identificadas: null, implantadas: null, equipo: null, usuarios: null });
    const filasEf = d.eficiencia.filter((r) => r.mes === mes && r.proyecto === proyecto);
    setEf(filasEf.length ? filasEf.map((r) => ({ iniciativa: r.iniciativa, horasSin: r.horasSin, horasCon: r.horasCon, artefactos: r.artefactos, artefactosIA: r.artefactosIA })) : [vacioEf()]);
    setInst({ proyectosTotal: d.proyectos.total, proyectosConIA: d.proyectos.conIA, fase: d.fase, estadoFase: d.estadoFase, asistente: d.asistente, earlyAdopters: d.earlyAdopters.n });
  }, [clienteId, mes, proyecto, cliente?.actualizado]);
  if (!data.length) return html`<section class="panel"><p class="muted">There are no clients in Adoption yet. Add one from the Adoption page first.</p></section>`;
  const previo = d ? agregaMeses(d.historico.filter((r) => !proyecto || r.proyecto === proyecto)).filter((r) => r.mes < mes).at(-1) : null;
  const ya = d && d.historico.some((r) => r.mes === mes && r.proyecto === proyecto);
  const errores = [
    h.identificadas != null && h.implantadas != null && h.implantadas > h.identificadas && 'Implemented initiatives cannot exceed the identified ones.',
    h.equipo != null && h.usuarios != null && h.usuarios > h.equipo && 'People using AI cannot exceed the team size.',
    ef.some((r) => r.artefactos != null && r.artefactosIA != null && r.artefactosIA > r.artefactos) && 'Artefacts with AI cannot exceed the total artefacts.',
    inst.proyectosTotal != null && inst.proyectosConIA != null && inst.proyectosConIA > inst.proyectosTotal && 'Projects using AI cannot exceed the projects at the client.',
  ].filter(Boolean);
  const hayDatos = Object.values(h).some((x) => x != null) || ef.some((r) => r.iniciativa || r.horasSin != null || r.horasCon != null || r.artefactos != null);
  async function enviar(e) {
    e.preventDefault(); setBusy(true);
    try {
      await api(`adopcion/${cliente.id}/informe`, { method: 'POST', body: { informe: { mes, proyecto, historico: h, eficiencia: ef, instantanea: inst } } });
      toast('Report saved'); await reload();
    } catch (x) { toast(x.message, true); }
    setBusy(false);
  }
  const num1 = (etq, k, obj, setObj) => html`<label class="f"><span>${etq}</span><input type="number" min="0" step="any" value=${obj[k] ?? ''} onInput=${(e) => { const n = nv(e); if (n !== undefined) setObj((x) => ({ ...x, [k]: n })); }} /></label>`;
  const setFila = (i, o) => setEf((l) => l.map((r, j) => (j === i ? { ...r, ...o } : r)));
  const k = d ? calcula(d) : null;
  return html`<form onSubmit=${enviar}>
    <p class="small muted">Adoption of AI agencies: fill in the month once a month. If the month and project already have data, it is loaded here and saving corrects it. Only what you fill in is changed.</p>
    <section class="panel"><h2>Which report</h2><div class="grid">
      <label class="f req"><span>Client</span><select value=${clienteId} onChange=${(e) => { setClienteId(e.target.value); setProyecto(''); }}>${data.map((c) => html`<option value=${c.id}>${c.cliente}</option>`)}</select></label>
      <label class="f req"><span>Month</span><input type="month" value=${mes} max=${mesActual()} onInput=${(e) => e.target.value && setMes(e.target.value)} /></label>
      <label class="f"><span>Project (empty = the whole client)</span><input list="inf-proyectos" value=${proyecto} onInput=${(e) => setProyecto(e.target.value)} placeholder="Whole client" />
        <datalist id="inf-proyectos">${(d ? proyectosOpciones(cliente.cliente, d, cat) : []).map((p) => html`<option value=${p}></option>`)}</datalist></label>
    </div>
    <p class="small muted">${ya ? `A report for ${mesCorto(mes)} already exists: you are correcting it.` : previo ? `Previous report (${mesCorto(previo.mes)}): ${previo.implantadas ?? '–'} of ${previo.identificadas ?? '–'} initiatives implemented · ${previo.usuarios ?? '–'} of ${previo.equipo ?? '–'} people using AI.` : 'No previous report for this client.'}
      ${proyecto ? ' Reporting by project: do not also report the whole client for the same month, or the figures would be added twice.' : ''}</p></section>
    <section class="panel"><h2>Initiatives and people</h2><div class="grid">
      ${num1('Initiatives identified', 'identificadas', h, setH)}${num1('Initiatives implemented', 'implantadas', h, setH)}
      ${num1('People in the team', 'equipo', h, setH)}${num1('People using AI', 'usuarios', h, setH)}</div></section>
    <section class="panel"><h2>Efficiency of the initiatives</h2>
      <p class="small muted">Per initiative: hours the task takes without AI and with AI, and the artefacts produced. Leave it empty if there is nothing to measure this month.</p>
      ${ef.map((r, i) => html`<div class="ad-fila ad-fila-inf">
        <input aria-label="Initiative" placeholder="Initiative" value=${r.iniciativa} onInput=${(e) => setFila(i, { iniciativa: e.target.value })} />
        ${[['horasSin', 'Hours without AI'], ['horasCon', 'Hours with AI'], ['artefactos', 'Artefacts'], ['artefactosIA', 'Artefacts with AI']].map(([kk, n]) => html`<input type="number" min="0" step="any" aria-label=${n} placeholder=${n} value=${r[kk] ?? ''} onInput=${(e) => { const v = nv(e); if (v !== undefined) setFila(i, { [kk]: v }); }} />`)}
        <button type="button" aria-label="Remove row" onClick=${() => setEf((l) => (l.length > 1 ? l.filter((_, j) => j !== i) : [vacioEf()]))}>✕</button></div>`)}
      <button type="button" onClick=${() => setEf((l) => [...l, vacioEf()].slice(0, 60))}>+ Add initiative</button></section>
    <details class="panel ad-seccion"><summary><h2>Status update (optional)</h2><span class="small muted">Only the fields you fill in are changed</span></summary><div class="grid">
      ${num1('Projects at the client', 'proyectosTotal', inst, setInst)}${num1('Projects using AI agents', 'proyectosConIA', inst, setInst)}${num1('Early adopters', 'earlyAdopters', inst, setInst)}
      <label class="f"><span>Phase</span><select value=${inst.fase} onChange=${(e) => setInst((x) => ({ ...x, fase: e.target.value }))}><option value="">—</option>${FASES.map((x) => html`<option value=${x}>${x}</option>`)}</select></label>
      <label class="f"><span>Status</span><select value=${inst.estadoFase} onChange=${(e) => setInst((x) => ({ ...x, estadoFase: e.target.value }))}><option value="">—</option>${ESTADOS_FASE.map((x) => html`<option value=${x}>${x}</option>`)}</select></label>
      <label class="f"><span>Assistant (e.g. GitHub Copilot)</span><input value=${inst.asistente} onInput=${(e) => setInst((x) => ({ ...x, asistente: e.target.value }))} /></label></div></details>
    ${errores.map((x) => html`<p class="small" style="color:var(--bad)" role="alert">${x}</p>`)}
    <div class="row" style="gap:10px;margin:12px 0 70px">
      <button class="primary" type="submit" disabled=${busy || !cliente || !hayDatos || errores.length}>${busy ? 'Saving…' : ya ? 'Save correction' : 'Send report'}</button>
      ${cliente && html`<a class="btn" href=${`#/adopcion/${cliente.id}`}>Go to ${cliente.cliente}</a>`}
      ${k?.score != null && html`<span class="small muted">Current score: ${k.score}</span>`}</div>
  </form>`;
}
