// Equipo: calendario de ausencias del equipo, perfil (calendario anual de ausencias y skills), página de Skills y panel de auto-asignación.
import { html, useState, useEffect } from '/vendor/preact-htm.js';
import { api, toast, useAsync, fecha, rolNombre, BadgePrio } from './util.js';
import { TIPOS_AUSENCIA, tipoAusencia, aplicaRango, resumenPorTipo, indexaAusencias, esLaborableIso, rangoLaborable } from './ausencias.js';
import { NIVELES, nivelNombre } from './asignacion.js';
import { isoD, sinT } from './calculos.js';

// ---------- Datos y piezas comunes ----------
// Ausencias de los años pedidos como { [persona_id]: { [día]: tipo } }
export function useAusencias(anios) {
  return useAsync(async () => indexaAusencias((await Promise.all(anios.map((a) => api(`ausencias?anio=${a}`)))).flat()), [anios.join()]);
}
// La ficha del equipo enlazada al email del usuario
export const personaDe = (cat, me) => cat.personas.find((p) => String(p.email || '').toLowerCase() === me.email);
const iniciales = (n) => String(n || '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const primerNombre = (n) => String(n || '').split(/\s+/)[0];
// «Carlos Hugo» → «Carlos H.»: the first name alone is ambiguous in a team calendar
const nombreCorto = (n) => { const [a, b] = String(n || '').split(/\s+/); return b && /^\p{L}/u.test(b) ? `${a} ${b[0].toUpperCase()}.` : a; };
const MESES = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleDateString('en-GB', { month: 'long' }));
const FECHA_LARGA = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const fechaLarga = (iso) => FECHA_LARGA.format(new Date(`${iso}T00:00:00`));
const Punto = ({ tipo }) => html`<i class=${`punto-a a-${tipo}`} aria-hidden="true"></i>`;
const nivelPuntos = (n) => '●'.repeat(Number(n) || 1) + '○'.repeat(3 - (Number(n) || 1));
const resumenTexto = (dias) => Object.entries(resumenPorTipo(dias)).map(([t, n]) => `${n} ${tipoAusencia(t).toLowerCase()}`).join(' · ');

// ---------- Calendario anual de ausencias (como la ficha de vacaciones) ----------
const SEMANA = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
function celdasMes(anio, mes) {
  const huecos = (new Date(anio, mes, 1).getDay() + 6) % 7;
  const n = new Date(anio, mes + 1, 0).getDate();
  return [...Array(huecos).fill(null), ...Array.from({ length: n }, (_, i) => isoD(new Date(anio, mes, i + 1)))];
}
function Dia({ iso, tipo, previa, pendiente, hoy, editable, on }) {
  const finde = !esLaborableIso(iso);
  const clase = ['dia', finde && 'finde', tipo && `marcado a-${tipo}`, previa && 'previa', pendiente && 'pendiente', iso === hoy && 'hoy'].filter(Boolean).join(' ');
  return html`<button type="button" class=${clase} disabled=${finde || !editable} aria-label=${`${fechaLarga(iso)}${tipo ? `, ${tipoAusencia(tipo)}` : ''}`}
    onClick=${() => on.click(iso)} onMouseDown=${() => on.down(iso)} onMouseEnter=${() => on.enter(iso)} onMouseUp=${() => on.up(iso)}>${Number(iso.slice(8))}</button>`;
}
function MesAnual({ anio, mes, dias, previa, pendiente, hoy, editable, on }) {
  return html`<section class="mes-card" aria-label=${`${MESES[mes]} ${anio}`}><h3>${MESES[mes]}</h3>
    <div class="mes-grid">${SEMANA.map((s, i) => html`<span class="sem" aria-hidden="true" key=${`s${i}`}>${s}</span>`)}
      ${celdasMes(anio, mes).map((iso, i) => (iso ? html`<${Dia} key=${iso} iso=${iso} tipo=${dias[iso]} previa=${previa.has(iso)} pendiente=${pendiente === iso} hoy=${hoy} editable=${editable} on=${on} />` : html`<span key=${`h${i}`}></span>`))}
    </div></section>`;
}
// Estado de la selección: primer día pendiente (clic, clic) o arrastre; la vista previa pinta el rango antes de confirmarlo
function useSeleccion(dias, onDias, tipo) {
  const [pendiente, setPendiente] = useState(null);
  const [drag, setDrag] = useState(null);
  const [hover, setHover] = useState(null);
  const limpia = () => { setPendiente(null); setDrag(null); setHover(null); };
  const aplica = (a, b) => { onDias(aplicaRango(dias, tipo, a, b)); limpia(); };
  useEffect(() => {
    const suelta = () => setDrag(null);
    const esc = (e) => { if (e.key === 'Escape') limpia(); };
    addEventListener('mouseup', suelta); addEventListener('keydown', esc);
    return () => { removeEventListener('mouseup', suelta); removeEventListener('keydown', esc); };
  }, []);
  const on = {
    down: (iso) => setDrag({ ini: iso, fin: iso }),
    enter: (iso) => { if (drag) setDrag({ ...drag, fin: iso }); else if (pendiente) setHover(iso); },
    up: (iso) => { if (drag && drag.ini !== iso) aplica(drag.ini, iso); },
    click: (iso) => { if (pendiente) aplica(pendiente, iso); else setPendiente(iso); },
  };
  const rango = drag && drag.ini !== drag.fin ? [drag.ini, drag.fin] : pendiente && hover ? [pendiente, hover] : null;
  return { on, pendiente, previa: new Set(rango ? rangoLaborable(rango[0], rango[1]) : []), limpia };
}
function PistaCalendario({ pendiente, editable }) {
  if (!editable) return html`<p class="small muted">Read only: only the person (or the admin) can change their absences.</p>`;
  return html`<p class="small muted" role="status">${pendiente ? `Now pick the last day (first day: ${fechaLarga(pendiente)}). Pick the same day for a single day. Esc cancels.` : 'Pick the first day of the absence.'}</p>`;
}
export function CalendarioAnual({ anio, onAnio, dias, onDias, editable }) {
  const [tipo, setTipo] = useState('vacaciones');
  const sel = useSeleccion(dias, onDias, tipo);
  const hoy = isoD(new Date());
  return html`<div class="cal-anual">
    <div class="row cal-cab"><div><h2 style="margin:0 0 4px">Year calendar</h2>
      <p class="small muted" style="margin:0">Choose a type, then click the first and last day of the period. You can also drag across the dates. Pick a marked period again to remove it.</p></div>
      <span class="spacer"></span>
      <div class="cal-anio"><button type="button" aria-label="Previous year" onClick=${() => onAnio(anio - 1)}>‹</button><b aria-live="polite">${anio}</b><button type="button" aria-label="Next year" onClick=${() => onAnio(anio + 1)}>›</button></div></div>
    <div class="tipos-aus" role="group" aria-label="Absence type">${TIPOS_AUSENCIA.map(([k, n]) => html`<button type="button" class=${`tipo-chip${tipo === k ? ' on' : ''}`} aria-pressed=${tipo === k} disabled=${!editable} onClick=${() => setTipo(k)}><${Punto} tipo=${k} />${n}</button>`)}
      <button type="button" class="tipo-chip limpiar" disabled=${!editable} onClick=${sel.limpia}>Clear selection</button></div>
    <${PistaCalendario} pendiente=${sel.pendiente} editable=${editable} />
    <div class="meses-grid">${MESES.map((_, mes) => html`<${MesAnual} key=${mes} anio=${anio} mes=${mes} dias=${dias} previa=${sel.previa} pendiente=${sel.pendiente} hoy=${hoy} editable=${editable} on=${sel.on} />`)}</div>
    <p class="small muted">${Object.keys(dias).length ? `${Object.keys(dias).length} days marked in ${anio}: ${resumenTexto(dias)}` : `Nothing marked in ${anio}.`}</p>
  </div>`;
}

// ---------- Perfil ----------
const firma = (d) => JSON.stringify(Object.entries(d).sort());
function PanelAusencias({ persona, editable }) {
  const [anio, setAnio] = useState(new Date().getFullYear());
  const { data, reload } = useAsync(() => api(`ausencias?anio=${anio}&persona=${persona.id}`), [anio, persona.id]);
  const [dias, setDias] = useState(null);
  const [busy, setBusy] = useState(false);
  const guardado = Object.fromEntries((data || []).map((r) => [r.dia, r.tipo]));
  useEffect(() => { if (data) setDias(Object.fromEntries(data.map((r) => [r.dia, r.tipo]))); }, [data]);
  if (!dias) return html`<section class="panel"><p class="cargando">Loading…</p></section>`;
  const sucio = firma(dias) !== firma(guardado);
  async function guardar() {
    setBusy(true);
    try { await api(`ausencias/${persona.id}`, { method: 'PUT', body: { anio, dias } }); toast('Absences saved'); await reload(); } catch (x) { toast(x.message, true); }
    setBusy(false);
  }
  const cambiaAnio = (a) => { if (!sucio || confirm('Discard the unsaved absences of this year?')) { setDias(null); setAnio(a); } };
  return html`<section class="panel"><${CalendarioAnual} anio=${anio} onAnio=${cambiaAnio} dias=${dias} onDias=${setDias} editable=${editable} />
    ${sucio && html`<div class="barra-guardar"><span>You have unsaved absences</span><button onClick=${() => setDias(guardado)}>Discard</button><button class="primary" disabled=${busy} onClick=${guardar}>Save absences</button></div>`}</section>`;
}

const misSkills = (cat, persona) => cat.persona_skills.filter((x) => x.persona_id === persona.id).map((x) => ({ skill_id: x.skill_id, nivel: x.nivel }));
function SkillEditor({ s, cat, editable, onNivel, onQuita }) {
  const nombre = s.nombre || cat.skills.find((x) => x.id === s.skill_id)?.nombre || '?';
  return html`<li class="skill-fila"><b>${nombre}</b>${s.skill_id ? '' : html` <span class="badge gris">new</span>`}<span class="spacer"></span>
    <select aria-label=${`Level of ${nombre}`} value=${s.nivel} disabled=${!editable} onChange=${(e) => onNivel(Number(e.target.value))}>${NIVELES.map(([k, n]) => html`<option value=${k}>${n}</option>`)}</select>
    ${editable && html`<button type="button" class="ghost" aria-label=${`Remove ${nombre}`} onClick=${onQuita}>×</button>`}</li>`;
}
function AnadirSkill({ cat, sel, onAnade }) {
  const [texto, setTexto] = useState('');
  const [nivel, setNivel] = useState(2);
  const libres = cat.skills.filter((x) => x.activo && !sel.some((s) => s.skill_id === x.id));
  function anade(e) {
    e.preventDefault();
    const nombre = texto.trim();
    if (!nombre) return;
    const existente = cat.skills.find((x) => sinT(x.nombre) === sinT(nombre));
    if (existente && sel.some((s) => s.skill_id === existente.id)) toast('You already have that skill', true);
    else onAnade(existente ? { skill_id: existente.id, nivel } : { nombre, nivel });
    setTexto('');
  }
  return html`<form class="row" style="margin-top:10px" onSubmit=${anade}>
    <input style="max-width:260px" list="l-skills" aria-label="Skill to add" placeholder="Type or pick a skill…" value=${texto} onInput=${(e) => setTexto(e.target.value)} />
    <datalist id="l-skills">${libres.map((x) => html`<option value=${x.nombre} />`)}</datalist>
    <select aria-label="Level of the new skill" style="width:auto" value=${nivel} onChange=${(e) => setNivel(Number(e.target.value))}>${NIVELES.map(([k, n]) => html`<option value=${k}>${n}</option>`)}</select>
    <button type="submit" disabled=${!texto.trim()}>+ Add skill</button>
    <span class="small muted">If the skill is not in the list it is created for everyone.</span></form>`;
}
function PanelSkills({ persona, cat, editable, recargaCat }) {
  const guardadas = misSkills(cat, persona);
  const [sel, setSel] = useState(guardadas);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setSel(misSkills(cat, persona)); }, [cat.persona_skills, persona.id]);
  const firmaS = (l) => JSON.stringify(l.map((s) => [s.skill_id ?? s.nombre, s.nivel]).sort());
  const sucio = firmaS(sel) !== firmaS(guardadas);
  async function guardar() {
    setBusy(true);
    try { await api(`perfil/${persona.id}`, { method: 'PUT', body: { skills: sel } }); toast('Skills saved'); await recargaCat(); } catch (x) { toast(x.message, true); }
    setBusy(false);
  }
  return html`<section class="panel"><h2>Skills</h2>
    <p class="small muted">What ${editable ? 'you can' : `${primerNombre(persona.nombre)} can`} do and how well. The automatic assignment uses them, together with free capacity, to propose who takes a new request.</p>
    <ul class="skills-lista">${sel.map((s, i) => html`<${SkillEditor} key=${s.skill_id ?? s.nombre} s=${s} cat=${cat} editable=${editable}
      onNivel=${(n) => setSel(sel.map((x, j) => (j === i ? { ...x, nivel: n } : x)))} onQuita=${() => setSel(sel.filter((_, j) => j !== i))} />`)}
      ${!sel.length && html`<li class="small muted">No skills yet.</li>`}</ul>
    ${editable && html`<${AnadirSkill} cat=${cat} sel=${sel} onAnade=${(s) => setSel([...sel, s])} />`}
    ${sucio && html`<div class="barra-guardar"><span>You have unsaved skills</span><button onClick=${() => setSel(guardadas)}>Discard</button><button class="primary" disabled=${busy} onClick=${guardar}>Save skills</button></div>`}</section>`;
}
export function Perfil({ me, cat, recargaCat, id }) {
  const persona = id ? cat.personas.find((p) => p.id === Number(id)) : personaDe(cat, me);
  if (!persona) {
    return html`<h1>My profile</h1><div class="panel"><p>${id ? 'That person does not exist.' : 'Your user is not linked to anyone in the team yet, so there is nowhere to keep your absences and skills.'}</p>
      <p class="small muted">${me.admin ? html`Link it in <a href="#/maestros/personas">Lists › Team</a> using your email (${me.email}).` : `Ask the admin to link your email (${me.email}) to your person in the team list.`}</p></div>`;
  }
  const editable = me.admin || String(persona.email || '').toLowerCase() === me.email;
  return html`<div class="row perfil-cab"><span class="avatar grande" aria-hidden="true">${iniciales(persona.nombre)}</span>
      <div><h1 style="margin:0">${persona.nombre}</h1><p class="small muted" style="margin:2px 0 0">${[rolNombre(persona.rol), persona.funcion, `${persona.capacidad}% capacity for innovation`].filter(Boolean).join(' · ')}</p></div>
      <span class="spacer"></span>${persona.email?.toLowerCase() === me.email && html`<a class="btn" href="#/cuenta">My account and password</a>`}</div>
    <${PanelAusencias} key=${`a${persona.id}`} persona=${persona} editable=${editable} />
    <${PanelSkills} key=${`s${persona.id}`} persona=${persona} cat=${cat} editable=${editable} recargaCat=${recargaCat} />`;
}

// ---------- Calendario del equipo ----------
const primeroDelMes = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
function DiaEquipo({ iso, quien, hoy }) {
  const visibles = quien.slice(0, 3);
  return html`<div class=${`cal-dia${!esLaborableIso(iso) ? ' finde' : ''}${iso === hoy ? ' hoy' : ''}`}><span class="n">${Number(iso.slice(8))}</span>
    ${visibles.map((q) => html`<span class=${`aus-chip a-${q.tipo}`} title=${`${q.nombre} · ${tipoAusencia(q.tipo)}`}>${nombreCorto(q.nombre)}</span>`)}
    ${quien.length > 3 && html`<span class="small muted" title=${quien.slice(3).map((q) => q.nombre).join(', ')}>+${quien.length - 3} more</span>`}</div>`;
}
// Quién está fuera cada día del mes: { [iso]: [{ nombre, tipo }] }
function ausentesDelMes(mes, personas, aus) {
  const dias = celdasMes(mes.getFullYear(), mes.getMonth()).filter(Boolean);
  return Object.fromEntries(dias.map((iso) => [iso, personas.filter((p) => aus[p.id]?.[iso]).map((p) => ({ nombre: p.nombre, tipo: aus[p.id][iso] }))]));
}
function ResumenMes({ personas, aus, dias }) {
  const filas = personas.map((p) => ({ p, propios: Object.fromEntries(dias.filter((d) => aus[p.id]?.[d]).map((d) => [d, aus[p.id][d]])) })).filter((x) => Object.keys(x.propios).length);
  return html`<section class="panel"><h2>Days off this month</h2>
    <ul class="skills-lista">${filas.map(({ p, propios }) => html`<li class="skill-fila"><a href=${`#/perfil/${p.id}`}><b>${p.nombre}</b></a><span class="spacer"></span><span class="small muted">${resumenTexto(propios)}</span></li>`)}
      ${!filas.length && html`<li class="small muted">Nobody is away this month.</li>`}</ul></section>`;
}
export function CalendarioEquipo({ me, cat }) {
  const [mes, setMes] = useState(() => primeroDelMes(new Date()));
  const [quien, setQuien] = useState('');
  const { data, error } = useAusencias([mes.getFullYear()]);
  if (error) return html`<div class="panel">Error: ${error.message}</div>`;
  const aus = data || {};
  const personas = cat.personas.filter((p) => p.activo && (!quien || String(p.id) === quien));
  const porDia = ausentesDelMes(mes, personas, aus);
  const hoy = isoD(new Date());
  const celdas = celdasMes(mes.getFullYear(), mes.getMonth());
  const mueve = (n) => setMes(new Date(mes.getFullYear(), mes.getMonth() + n, 1));
  return html`<div class="row" style="margin-bottom:12px"><h1 style="margin:0">Team calendar</h1><span class="spacer"></span>
      <select aria-label="Person" style="width:auto" value=${quien} onChange=${(e) => setQuien(e.target.value)}><option value="">Everyone</option>${cat.personas.filter((p) => p.activo).map((p) => html`<option value=${String(p.id)}>${p.nombre}</option>`)}</select>
      <div class="seg" role="group" aria-label="Month"><button onClick=${() => mueve(-1)} aria-label="Previous month">‹</button><button onClick=${() => setMes(primeroDelMes(new Date()))}>Today</button><button onClick=${() => mueve(1)} aria-label="Next month">›</button></div>
      <a class="btn primary" href="#/perfil">${personaDe(cat, me) ? 'Edit my absences' : 'My profile'}</a></div>
    <p class="small muted">Vacation and other absences that each person keeps in their profile. Sick leave appears as «Other» to everyone but its owner.</p>
    <div class="leyenda-aus small">${TIPOS_AUSENCIA.filter(([k]) => k !== 'baja').map(([k, n]) => html`<span><${Punto} tipo=${k} />${n}</span>`)}</div>
    <section class="panel cal-equipo"><h2 aria-live="polite">${MESES[mes.getMonth()]} ${mes.getFullYear()}</h2>
      <div class="cal-semana">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => html`<span>${d}</span>`)}</div>
      <div class="cal-mes">${celdas.map((iso, i) => (iso ? html`<${DiaEquipo} key=${iso} iso=${iso} quien=${porDia[iso]} hoy=${hoy} />` : html`<span key=${`h${i}`}></span>`))}</div></section>
    <${ResumenMes} personas=${personas} aus=${aus} dias=${celdas.filter(Boolean)} />`;
}

// ---------- Skills del equipo ----------
function PersonasDeSkill({ skill, cat }) {
  const gente = cat.persona_skills.filter((x) => x.skill_id === skill.id)
    .map((x) => ({ ...x, persona: cat.personas.find((p) => p.id === x.persona_id) })).filter((x) => x.persona?.activo)
    .sort((a, b) => b.nivel - a.nivel || a.persona.nombre.localeCompare(b.persona.nombre));
  if (!gente.length) return html`<span class="small muted">Nobody yet</span>`;
  return html`<div class="chips">${gente.map((x) => html`<a class="chip-persona" href=${`#/perfil/${x.persona_id}`} title=${`${x.persona.nombre} · ${nivelNombre(x.nivel)}`}>${x.persona.nombre}<span class="nivel" aria-label=${nivelNombre(x.nivel)}>${nivelPuntos(x.nivel)}</span></a>`)}</div>`;
}
function SkillsDePersona({ persona, cat }) {
  const suyas = cat.persona_skills.filter((x) => x.persona_id === persona.id).map((x) => ({ ...x, skill: cat.skills.find((s) => s.id === x.skill_id) })).filter((x) => x.skill)
    .sort((a, b) => b.nivel - a.nivel || a.skill.nombre.localeCompare(b.skill.nombre));
  if (!suyas.length) return html`<span class="small muted">No skills filled in yet</span>`;
  return html`<div class="chips">${suyas.map((x) => html`<span class="chip-persona" title=${nivelNombre(x.nivel)}>${x.skill.nombre}<span class="nivel" aria-label=${nivelNombre(x.nivel)}>${nivelPuntos(x.nivel)}</span></span>`)}</div>`;
}
async function activaSkill(skill, activo, recargaCat) {
  try { await api(`skills/${skill.id}`, { method: 'PUT', body: { activo: activo ? 1 : 0 } }); await recargaCat(); } catch (x) { toast(x.message, true); }
}
export function SkillsEquipo({ me, cat, recargaCat }) {
  const [modo, setModo] = useState('skill');
  const [q, setQ] = useState('');
  const personas = cat.personas.filter((p) => p.activo);
  const skills = cat.skills.filter((s) => (s.activo || me.admin) && (!q || sinT(s.nombre).includes(sinT(q))));
  const gente = personas.filter((p) => !q || sinT(`${p.nombre} ${cat.persona_skills.filter((x) => x.persona_id === p.id).map((x) => cat.skills.find((s) => s.id === x.skill_id)?.nombre).join(' ')}`).includes(sinT(q)));
  return html`<div class="row" style="margin-bottom:12px"><h1 style="margin:0">Skills</h1><span class="spacer"></span>
      <div class="seg" role="group" aria-label="View"><button aria-pressed=${modo === 'skill'} onClick=${() => setModo('skill')}>By skill</button><button aria-pressed=${modo === 'persona'} onClick=${() => setModo('persona')}>By person</button></div>
      <a class="btn primary" href="#/perfil">Edit my skills</a></div>
    <div class="filtros"><input aria-label="Search skills or people" placeholder="Search a skill or a person…" value=${q} onInput=${(e) => setQ(e.target.value)} /></div>
    <p class="small muted">Everyone fills in their own skills in <a href="#/perfil">My profile</a>. The automatic assignment matches them with the skills of each request.</p>
    ${modo === 'skill' ? html`<div class="panel tabla-scroll" style="padding:0"><table class="t skills-t"><thead><tr><th>Skill</th><th>People</th>${me.admin && html`<th>Active</th>`}</tr></thead>
      <tbody>${skills.map((s) => html`<tr><td><b>${s.nombre}</b>${s.activo ? '' : html` <span class="badge gris">inactive</span>`}</td><td><${PersonasDeSkill} skill=${s} cat=${cat} /></td>
        ${me.admin && html`<td><input type="checkbox" checked=${!!s.activo} aria-label=${`${s.nombre} active`} onChange=${(e) => activaSkill(s, e.target.checked, recargaCat)} /></td>`}</tr>`)}
        ${!skills.length && html`<tr><td colspan="3" class="muted">No skills match.</td></tr>`}</tbody></table></div>`
    : html`<div class="panel tabla-scroll" style="padding:0"><table class="t skills-t"><thead><tr><th>Person</th><th>Skills</th></tr></thead>
      <tbody>${gente.map((p) => html`<tr><td><a href=${`#/perfil/${p.id}`}><b>${p.nombre}</b></a><div class="small muted">${rolNombre(p.rol)}</div></td><td><${SkillsDePersona} persona=${p} cat=${cat} /></td></tr>`)}
        ${!gente.length && html`<tr><td colspan="2" class="muted">Nobody matches.</td></tr>`}</tbody></table></div>`}`;
}

// ---------- Auto-asignación (Inicio) ----------
const ETIQUETA = { asignable: ['ok', 'Ready'], parcial: ['warn', 'Partial'], no: ['gris', 'Cannot assign'] };
function FilaPropuesta({ p, busy, onAsigna }) {
  const [clase, texto] = ETIQUETA[p.estado];
  return html`<li class="propuesta"><div class="row"><span class=${`badge ${clase}`}>${texto}</span><a href=${`#/demanda/${p.demanda_id}`}><b>${p.titulo}</b></a><${BadgePrio} p=${p.prioridad} />
      <span class="small muted">${p.skills.join(', ') || 'no skills'}${p.ventana ? ` · ${fecha(p.ventana.a)} → ${fecha(p.ventana.b)}` : ''}</span><span class="spacer"></span>
      ${p.lineas.length > 0 && html`<button type="button" disabled=${busy} onClick=${() => onAsigna([p.demanda_id])}>Assign</button>`}</div>
    ${p.lineas.length > 0 && html`<div class="chips">${p.lineas.map((l) => html`<span class="chip-persona" title=${`${l.libre}% free on average`}>${l.nombre}<span class="small muted"> ${l.skills.join(', ')} · ${l.dedicacion}%</span></span>`)}</div>`}
    ${[...p.motivos, ...p.supuestos.map((s) => `Assumed — ${s}`)].map((m) => html`<div class="small muted">${m}</div>`)}</li>`;
}
export function AutoAsignar({ onHecho }) {
  const { data, error, reload } = useAsync(() => api('autoasignar'), []);
  const [busy, setBusy] = useState(false);
  const propuestas = data?.propuestas || [];
  const listas = propuestas.filter((p) => p.estado === 'asignable');
  async function asigna(ids) {
    setBusy(true);
    try { const r = await api('autoasignar', { method: 'POST', body: { ids } }); toast(`${r.aplicadas.length} request${r.aplicadas.length === 1 ? '' : 's'} assigned`); await reload(); onHecho?.(); }
    catch (x) { toast(x.message, true); }
    setBusy(false);
  }
  if (error || !propuestas.length) return null;
  return html`<section class="panel auto-asignar" aria-labelledby="t-auto"><div class="row"><h2 id="t-auto" style="margin:0">Automatic assignment</h2><span class="small muted">${propuestas.length} new without people · by skills and free capacity</span><span class="spacer"></span>
      <button type="button" class="primary" disabled=${busy || !listas.length} onClick=${() => asigna(listas.map((p) => p.demanda_id))}>Assign all ready (${listas.length})</button></div>
    <p class="small muted">Each person gets an alert to estimate their line. Nothing is assigned until you press a button.</p>
    <ul class="propuestas">${propuestas.map((p) => html`<${FilaPropuesta} key=${p.demanda_id} p=${p} busy=${busy} onAsigna=${asigna} />`)}</ul></section>`;
}
