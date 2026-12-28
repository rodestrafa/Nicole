// Nicole: small SVG charts for the adoption follow-up pages. Colours come from CSS classes (.gr-*) so they follow the light/dark theme.
import { esc } from './adopcion-slides.js';

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const mesCorto = (m) => `${MESES[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`;
const r1 = (n) => Math.round(n * 10) / 10;

// Lines 0-100 %: series = [{mes, a, b}] (a = implementation, b = adoption). A missing value leaves a gap.
export function graficoLineas(serie, { ancho = 640, alto = 240 } = {}) {
  if (serie.length < 2) return '';
  const L = 38; const R = 14; const T = 14; const B = 30; const pw = ancho - L - R; const ph = alto - T - B;
  const x = (i) => L + (pw * i) / (serie.length - 1); const y = (v) => T + ph - (Math.min(Math.max(v, 0), 100) / 100) * ph;
  const guias = [0, 25, 50, 75, 100].map((g) => `<line class="gr-guia" x1="${L}" x2="${ancho - R}" y1="${y(g)}" y2="${y(g)}"/><text class="gr-eje" x="${L - 6}" y="${y(g) + 3}" text-anchor="end">${g}%</text>`).join('');
  const traza = (clave, cls) => {
    const segs = []; let actual = [];
    serie.forEach((p, i) => { if (p[clave] == null) { if (actual.length) segs.push(actual); actual = []; } else actual.push([x(i), y(p[clave]), p[clave], p.mes]); });
    if (actual.length) segs.push(actual);
    return segs.map((s) => `<polyline class="gr-linea ${cls}" points="${s.map(([a, b]) => `${r1(a)},${r1(b)}`).join(' ')}" fill="none"/>`).join('')
      + segs.flat().map(([a, b, v, m]) => `<circle class="gr-punto ${cls}" cx="${r1(a)}" cy="${r1(b)}" r="3.5"><title>${esc(mesCorto(m))}: ${Math.round(v)}%</title></circle>`).join('');
  };
  const paso = Math.ceil(serie.length / 8);
  const meses = serie.map((p, i) => (i % paso === 0 || i === serie.length - 1 ? `<text class="gr-eje" x="${r1(x(i))}" y="${alto - 10}" text-anchor="middle">${esc(mesCorto(p.mes))}</text>` : '')).join('');
  return `<svg class="gr" viewBox="0 0 ${ancho} ${alto}" role="img" aria-label="Monthly evolution of implementation and adoption">${guias}${traza('a', 'gr-a')}${traza('b', 'gr-b')}${meses}</svg>`;
}

// Horizontal bars (ranking). items = [{etiqueta, valor}]; negative values go to the red class
export function graficoBarras(items, { ancho = 640, unidad = 'h', maxItems = 12 } = {}) {
  const lista = items.slice(0, maxItems);
  if (!lista.length) return '';
  const fila = 26; const L = 190; const R = 70; const alto = lista.length * fila + 8;
  const max = Math.max(...lista.map((i) => Math.abs(i.valor)), 1); const pw = ancho - L - R;
  return `<svg class="gr" viewBox="0 0 ${ancho} ${alto}" role="img" aria-label="Ranking">${lista.map((it, i) => {
    const y = 4 + i * fila; const w = Math.max((Math.abs(it.valor) / max) * pw, 2);
    const nombre = it.etiqueta.length > 30 ? `${it.etiqueta.slice(0, 29)}…` : it.etiqueta;
    return `<text class="gr-eje gr-etq" x="${L - 8}" y="${y + 14}" text-anchor="end">${esc(nombre)}</text>`
      + `<rect class="gr-barra${it.valor < 0 ? ' gr-neg' : ''}" x="${L}" y="${y + 3}" width="${r1(w)}" height="16" rx="3"><title>${esc(it.etiqueta)}: ${r1(it.valor)} ${unidad}</title></rect>`
      + `<text class="gr-valor" x="${r1(L + w + 6)}" y="${y + 15}">${r1(it.valor)} ${unidad}</text>`;
  }).join('')}</svg>`;
}

// Vertical bars per month (hours saved per month)
export function graficoColumnas(items, { ancho = 640, alto = 200, unidad = 'h' } = {}) {
  if (!items.length) return '';
  const L = 44; const R = 12; const T = 16; const B = 28; const pw = ancho - L - R; const ph = alto - T - B;
  const max = Math.max(...items.map((i) => Math.abs(i.valor)), 1); const cw = pw / items.length; const bw = Math.min(cw * 0.6, 46);
  return `<svg class="gr" viewBox="0 0 ${ancho} ${alto}" role="img" aria-label="Hours saved per month"><line class="gr-guia" x1="${L}" x2="${ancho - R}" y1="${T + ph}" y2="${T + ph}"/>${items.map((it, i) => {
    const h = Math.max((Math.abs(it.valor) / max) * ph, 2); const x = L + i * cw + (cw - bw) / 2;
    return `<rect class="gr-barra${it.valor < 0 ? ' gr-neg' : ''}" x="${r1(x)}" y="${r1(T + ph - h)}" width="${r1(bw)}" height="${r1(h)}" rx="3"><title>${esc(mesCorto(it.etiqueta))}: ${r1(it.valor)} ${unidad}</title></rect>`
      + `<text class="gr-valor" x="${r1(x + bw / 2)}" y="${r1(T + ph - h - 4)}" text-anchor="middle">${r1(it.valor)}</text>`
      + `<text class="gr-eje" x="${r1(x + bw / 2)}" y="${alto - 10}" text-anchor="middle">${esc(mesCorto(it.etiqueta))}</text>`;
  }).join('')}</svg>`;
}
