// Nicole: import of Jira epics (CSV) as requests. Step 1: choose the file and review what would happen. Step 2: apply.
import { html, useState } from '/vendor/preact-htm.js';
import { api, toast, TIPOS, estadoNombre } from './util.js';
import { leeJira } from './jira.js';

const ACCION = {
  crear: ['New request', 'ok'], actualizar: ['Update status', 'warn'], vincular: ['Link to Jira', ''], sin_cambios: ['No change', 'gris'], conflicto: ['Conflict · skipped', 'bad'], error: ['Error · skipped', 'bad'],
};

// Jira exports UTF-8, but a CSV saved from Excel is usually Windows-1252: try UTF-8 first
async function leeTexto(archivo) {
  const buf = await archivo.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1252').decode(buf); }
}

export function ImportarJira({ onClose, onHecho }) {
  const [filas, setFilas] = useState(null);
  const [info, setInfo] = useState('');
  const [tipo, setTipo] = useState('implementacion');
  const [plan, setPlan] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function revisa(f, t) {
    setBusy(true); setError('');
    try { setPlan(await api('jira', { method: 'POST', body: { filas: f, tipo: t, aplicar: false } })); } catch (x) { setError(x.message); setPlan(null); }
    setBusy(false);
  }
  async function elige(e) {
    const archivo = e.target.files?.[0];
    setPlan(null); setFilas(null); setError(''); setInfo('');
    if (!archivo) return;
    if (/\.xlsx?$/i.test(archivo.name)) { setError('Excel files are not read directly. In Excel use “Save as › CSV”, or export the epics from Jira as CSV, and choose that file.'); return; }
    const r = leeJira(await leeTexto(archivo));
    if (r.error) { setError(r.error); return; }
    if (!r.filas.length) { setError('The file has no epics'); return; }
    setFilas(r.filas); setInfo(`${archivo.name} · ${r.filas.length} epics${r.ignoradas ? ` · ${r.ignoradas} rows ignored (not epics)` : ''}`);
    await revisa(r.filas, tipo);
  }
  async function aplica() {
    setBusy(true);
    try {
      const r = await api('jira', { method: 'POST', body: { filas, tipo, aplicar: true } });
      const n = r.resumen;
      toast(`Imported: ${n.crear} created, ${n.actualizar} updated, ${n.vincular} linked`);
      onHecho();
    } catch (x) { toast(x.message, true); setBusy(false); }
  }
  const n = plan?.resumen;
  const cambios = n ? n.crear + n.actualizar + n.vincular : 0;
  return html`<div class="modal-bg" onClick=${onClose}><div class="modal ancho" role="dialog" aria-modal="true" aria-labelledby="t-jira" onClick=${(e) => e.stopPropagation()}>
    <div class="row"><h2 id="t-jira" style="margin:0;flex:1">Import epics from Jira</h2><button type="button" onClick=${onClose}>Close</button></div>
    <p class="small muted">Each epic is a request. If it does not exist it is created; if it already exists its status is checked and updated (for example when it is finished in Jira). A request is recognised by its Jira key, or by its title if it has no key yet.</p>
    <div class="grid" style="margin:12px 0">
      <label class="f wide"><span>Jira export (CSV)</span><input type="file" accept=".csv,text/csv" onChange=${elige} /></label>
      <label class="f"><span>Type of the new requests</span><select value=${tipo} onChange=${(e) => { setTipo(e.target.value); if (filas) revisa(filas, e.target.value); }}>${TIPOS.map(([k, nm]) => html`<option value=${k}>${nm}</option>`)}</select></label>
    </div>
    ${info && html`<p class="small muted">${info}</p>`}
    ${error && html`<p class="small" style="color:var(--bad)" role="alert">${error}</p>`}
    ${busy && !plan && html`<p class="cargando">Checking…</p>`}
    ${plan && html`<div>
      <div class="chips" style="margin-bottom:10px">${Object.entries(ACCION).filter(([k]) => n[k]).map(([k, [nombre, c]]) => html`<span class=${`badge ${c}`}>${n[k]} · ${nombre}</span>`)}</div>
      <div class="tabla-scroll" style="max-height:48vh;overflow:auto"><table class="t"><thead><tr><th>Key</th><th>Epic</th><th>In Jira</th><th>Action</th><th>Detail</th></tr></thead><tbody>
        ${plan.plan.map((p) => html`<tr><td>${p.clave}</td><td>${p.id ? html`<a href=${`#/demanda/${p.id}`} target="_blank" rel="noopener">${p.resumen}</a>` : p.resumen}</td><td>${p.estadoJira || '—'}</td>
          <td><span class=${`badge ${ACCION[p.accion][1]}`}>${ACCION[p.accion][0]}</span></td>
          <td class="small">${p.accion === 'crear' ? `Created as ${estadoNombre(p.estadoNuevo)} · ${p.prioridad}${p.motivo ? ` · ${p.motivo}` : ''}`
        : p.accion === 'actualizar' ? `${estadoNombre(p.estadoActual)} → ${estadoNombre(p.estadoNuevo)}${p.porTitulo ? ' · found by title, key will be saved' : ''}`
          : `${p.estadoActual ? `Now ${estadoNombre(p.estadoActual)}. ` : ''}${p.motivo || ''}`}</td></tr>`)}</tbody></table></div>
      <div class="row" style="margin-top:14px"><span class="small muted" style="flex:1">${cambios ? `${cambios} changes will be made. Conflicts and errors are skipped.` : 'Nothing to change.'}</span>
        <button type="button" onClick=${onClose}>Cancel</button><button class="primary" disabled=${busy || !cambios} onClick=${aplica}>${busy ? 'Importing…' : `Import ${cambios} changes`}</button></div></div>`}
  </div></div>`;
}
