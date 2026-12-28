// Nicole: International time zones. Compares the local time of the browser with other countries and lets you simulate a date and time.
import { html, useState, useEffect } from '/vendor/preact-htm.js';

const DESTINOS = [
  { pais: 'Local', ciudad: 'Detected time zone', bandera: '📍', zona: null, local: true },
  { pais: 'Brazil', ciudad: 'Brasilia / São Paulo', bandera: '🇧🇷', zona: 'America/Sao_Paulo' },
  { pais: 'Argentina', ciudad: 'Buenos Aires', bandera: '🇦🇷', zona: 'America/Argentina/Buenos_Aires' },
  { pais: 'Peru', ciudad: 'Lima', bandera: '🇵🇪', zona: 'America/Lima' },
  { pais: 'Chile', ciudad: 'Santiago', bandera: '🇨🇱', zona: 'America/Santiago' },
  { pais: 'Ecuador', ciudad: 'Quito', bandera: '🇪🇨', zona: 'America/Guayaquil' },
  { pais: 'Colombia', ciudad: 'Bogotá', bandera: '🇨🇴', zona: 'America/Bogota' },
  { pais: 'Mexico', ciudad: 'Mexico City', bandera: '🇲🇽', zona: 'America/Mexico_City' },
  { pais: 'Spain', ciudad: 'Madrid', bandera: '🇪🇸', zona: 'Europe/Madrid' },
  { pais: 'Portugal', ciudad: 'Lisbon', bandera: '🇵🇹', zona: 'Europe/Lisbon' },
];
const INICIO_JORNADA = 9 * 60;
const FIN_JORNADA = 18 * 60;

const zonaNavegador = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const nombreZona = (z) => z.replaceAll('_', ' ').replace('/', ' / ');

function partes(fecha, zona) {
  const o = {};
  for (const p of new Intl.DateTimeFormat('en-US', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(fecha)) {
    if (p.type !== 'literal') o[p.type] = p.value;
  }
  return o;
}
// Offset of a zone against UTC at a given instant (ms)
function offsetMs(fecha, zona) {
  const p = partes(fecha, zona);
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(fecha.getTime() / 1000) * 1000;
}
// «2026-12-28T10:30» typed in a zone → real instant (handles daylight saving changes)
export function instanteDeZona(valor, zona) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(valor || '');
  if (!m) return null;
  const pared = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], 0);
  let c = new Date(pared - offsetMs(new Date(pared), zona));
  const afinado = offsetMs(c, zona);
  if (afinado !== offsetMs(new Date(pared), zona)) c = new Date(pared - afinado);
  return c;
}
function valorInput(fecha, zona) {
  const p = partes(fecha, zona);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
const hora = (f, z) => new Intl.DateTimeFormat('en-US', { timeZone: z, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(f);
const dia = (f, z) => new Intl.DateTimeFormat('en-US', { timeZone: z, weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }).format(f);
function fueraDeJornada(f, z) {
  const p = partes(f, z);
  const min = Number(p.hour) * 60 + Number(p.minute);
  return min < INICIO_JORNADA || min > FIN_JORNADA;
}
function diferencia(f, zona, base) {
  const h = (offsetMs(f, zona) - offsetMs(f, base)) / 3600000;
  if (Math.abs(h) < 0.001) return 'Same time as local';
  const v = Math.abs(h);
  return `${h > 0 ? '+' : '−'}${Number.isInteger(v) ? v : v.toFixed(1)}h relative to local time`;
}

export function HorasInternacionales() {
  const base = zonaNavegador();
  const [ahora, setAhora] = useState(() => new Date());
  const [simulado, setSimulado] = useState(null);
  const [texto, setTexto] = useState(() => valorInput(new Date(), base));
  const [error, setError] = useState(null);
  useEffect(() => {
    const t = setInterval(() => setAhora(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  function simula() {
    const i = instanteDeZona(texto, base);
    if (!i || Number.isNaN(i.getTime())) { setError('Please enter a valid date and time.'); return; }
    setError(null); setSimulado(i);
  }
  function usaAhora() { setSimulado(null); setError(null); setTexto(valorInput(new Date(), base)); }
  const instante = simulado || ahora;
  return html`<div>
    <h1>International time zones</h1>
    <p class="small muted">Compare your local time with Brazil, Argentina, Peru, Chile, Ecuador, Colombia, Mexico, Spain and Portugal. Cards turn red outside business hours (09:00 to 18:00).</p>
    <section class="panel"><div class="row" style="align-items:flex-end;gap:12px;flex-wrap:wrap">
      <label class="f"><span>Detected local time zone</span><input readonly value=${`${nombreZona(base)} — ${base}`} /></label>
      <label class="f"><span>Local date and time</span><input type="datetime-local" step="60" value=${texto} onInput=${(e) => setTexto(e.target.value)}
        onKeyDown=${(e) => { if (e.key === 'Enter') simula(); }} /></label>
      <button class="primary" type="button" onClick=${simula}>Simulate time</button>
      <button type="button" onClick=${usaAhora}>Use current time</button>
      <span class="badge" role="status">${simulado ? 'Simulation mode' : 'Current time'}</span>
    </div>
    ${error && html`<p class="small" style="color:var(--bad)" role="alert">${error}</p>`}</section>
    <section class="tz-grid" aria-live="off">${DESTINOS.map((d) => {
    const zona = d.local ? base : d.zona;
    const fuera = fueraDeJornada(instante, zona);
    return html`<article class=${`tz-card${d.local ? ' local' : ''}${fuera ? ' fuera' : ''}`}>
        <div class="row"><div style="flex:1"><div class="tz-pais">${d.pais}</div><div class="small muted">${d.local ? nombreZona(base) : d.ciudad}</div></div>
          <span class="tz-bandera" aria-hidden="true">${d.bandera}</span></div>
        <div class="tz-hora">${hora(instante, zona)}</div>
        <div class="small muted">${dia(instante, zona)}</div>
        <span class="badge">${d.local ? 'Local reference' : diferencia(instante, zona, base)}</span>
      </article>`;
  })}</section>
    <p class="small muted">Times use the IANA time zones of the browser, so daylight saving time is applied automatically.</p>
  </div>`;
}
