// Nicole: the two adoption slides of a client as plain SVG (960 x 540, the size of the PowerPoint template).
// Real <text>, <rect> and <g id> elements, no images and no scripts, so they can be edited in Inkscape, Illustrator or PowerPoint.
import { CATEGORIAS, calcula, resumenAuto, lecturaAuto } from './adopcion-datos.js';

const W = 960; const H = 540;
const FUENTE = "Aptos, 'Segoe UI', Calibri, Arial, sans-serif";
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
// Palette of the template (slide 1 / slide 2)
const C1 = { bg: '#07162E', panel: '#102747', borde: '#29476A', banda: '#13345B', bordeBanda: '#37658F', texto: '#F4F7FF', tenue: '#B3C9E2', apagado: '#9BAFC7', lima: '#B5F300', cian: '#1CB6F3', verde: '#17D3B1', ambar: '#FFB955', rojo: '#FF6B7A', fase: '#14375A', lectura: '#292E3A' };
const C2 = { bg: '#06152B', panel: '#102846', borde: '#32618A', banda: '#142F52', texto: '#F6F8FE', tenue: '#AEC4DC', apagado: '#7694B6', lima: '#AFFF22', cian: '#28B5EB', verde: '#11CCBB', ambar: '#FFB35C', aprob: '#17395A' };

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const r1 = (n) => Math.round(n * 10) / 10;
const f = (n) => (n == null ? '–' : String(r1(n)));
const pc = (n) => (n == null ? '—' : `${Math.round(n)}%`);
const mesCorto = (m) => `${MESES[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`;
const fechaCorta = (iso) => (iso ? String(iso).slice(0, 10) : '');

// Word wrap by estimated width (SVG has no automatic wrapping)
function envuelve(texto, ancho, size, maxLineas, negrita) {
  const cw = size * (negrita ? 0.56 : 0.5);
  const maxCar = Math.max(4, Math.floor(ancho / cw));
  const lineas = []; let actual = '';
  for (const palabra of String(texto ?? '').split(/\s+/).filter(Boolean)) {
    const prueba = actual ? `${actual} ${palabra}` : palabra;
    if (prueba.length <= maxCar) { actual = prueba; continue; }
    if (actual) lineas.push(actual);
    actual = palabra;
  }
  if (actual) lineas.push(actual);
  if (lineas.length > maxLineas) {
    const corte = lineas.slice(0, maxLineas);
    corte[maxLineas - 1] = `${corte[maxLineas - 1].slice(0, Math.max(1, maxCar - 1)).replace(/\s+\S*$/, '')}…`;
    return corte;
  }
  return lineas;
}
// Text element. y = baseline of the first line. o: s size, b bold, c colour, a anchor, sp letter spacing, w wrap width, n max lines, lh line height, id
function T(x, y, texto, o = {}) {
  const { s = 10, b = false, c = '#fff', a = 'start', sp = 0, w = null, n = 1, lh = null, id = null, vc = null } = o;
  const lineas = w ? envuelve(texto, w, s, n, b) : [String(texto ?? '')];
  const alto = lh || s * 1.2;
  // vc = vertical centre of the box the text lives in (y is ignored)
  if (vc != null) y = vc + s * 0.35 - ((lineas.length - 1) * alto) / 2;
  const tspans = lineas.map((l, i) => `<tspan x="${r1(x)}" dy="${i ? alto : 0}">${esc(l)}</tspan>`).join('');
  return `<text${id ? ` id="${id}"` : ''} x="${r1(x)}" y="${r1(y)}" font-size="${s}" font-weight="${b ? 700 : 400}" fill="${c}" text-anchor="${a}"${sp ? ` letter-spacing="${sp}"` : ''}>${tspans}</text>`;
}
const R = (x, y, w, h, fill, o = {}) => `<rect${o.id ? ` id="${o.id}"` : ''} x="${r1(x)}" y="${r1(y)}" width="${r1(Math.max(w, 0))}" height="${r1(Math.max(h, 0))}"${o.rx ? ` rx="${o.rx}"` : ''} fill="${fill}"${o.st ? ` stroke="${o.st}" stroke-width="${o.sw || 1}"` : ''}${o.op != null ? ` fill-opacity="${o.op}"` : ''}/>`;
const L = (x1, y1, x2, y2, st, sw = 1) => `<line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" stroke="${st}" stroke-width="${sw}"/>`;
const E = (cx, cy, r, fill) => `<circle cx="${r1(cx)}" cy="${r1(cy)}" r="${r}" fill="${fill}"/>`;
const G = (id, ...hijos) => `<g id="${id}">${hijos.join('')}</g>`;
// Small section title: coloured bar + spaced label
const titulo = (x, y, texto, color, cl) => [R(x, y - 11, 3, 15, color), T(x + 9, y, texto, { s: 10, b: true, c: cl.texto, sp: 1.2 })].join('');

function envoltura(titulo_, descripcion, fondo, cuerpo) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${FUENTE}" role="img" aria-label="${esc(titulo_)}">`
    + `<title>${esc(titulo_)}</title><desc>${esc(descripcion)}</desc>${R(0, 0, W, H, fondo, { id: 'fondo' })}${cuerpo}</svg>`;
}

function cabecera(cliente, cl, { acento, tituloSlide, subtitulo, pagina, motivo }) {
  const deco = [];
  if (motivo === 1) {
    for (const [x, y] of [[660, 11], [677, 16], [693, 21], [710, 25]]) deco.push(L(x, y, x + 25, y, '#37658F'), E(x + 27, y, 2, cl.cian), L(x + 33, y, x + 51, y, '#37658F'));
  } else {
    for (let i = 0; i < 6; i++) deco.push(L(688 + i * 13, 12, 700 + i * 13, 12, '#32618A'), E(695 + i * 13, 12, 1.6, i % 2 ? cl.cian : cl.verde));
  }
  return G('cabecera', ...deco, R(40, 21, 4, 25, acento),
    T(55, 42, cliente || 'CLIENTE', { s: 20, b: true, c: cl.texto, id: 'cliente' }),
    T(920, 36, 'QUALITY SERVICES  /  ADOPCIÓN DE IA', { s: 8.5, c: cl.apagado ?? cl.tenue, a: 'end', sp: 0.8 }),
    T(920, 66, 'NTT DATA', { s: 13, b: true, c: cl.texto, a: 'end', sp: 1 }),
    T(40, 78, tituloSlide, { s: 24, b: true, c: cl.texto, id: 'titulo' }),
    T(41, 99, subtitulo, { s: 10.5, c: cl.tenue, w: 760, id: 'subtitulo' }),
    L(40, 107, 920, 107, '#29476A'),
    T(920, 534, pagina, { s: 8, c: cl.apagado, a: 'end' }));
}

// Panel with three big numbers, a progress bar and detail lines
function panelCifras({ id, x, y, w, h, color, tit, cols, valor, detalle, cl }) {
  const anchos = [0.36, 0.3, 0.34]; const interior = w - 40; const xs = []; let acum = x + 20;
  for (const a of anchos) { xs.push(acum); acum += interior * a; }
  const barra = interior * Math.min(Math.max(valor ?? 0, 0), 100) / 100;
  return G(id, R(x, y, w, h, cl.panel, { rx: 8, st: cl.borde }), titulo(x + 19, y + 22, tit, color, cl),
    ...cols.map(([v, lab], i) => T(xs[i], y + 62, v, { s: 28, b: true, c: cl.texto }) + T(xs[i], y + 77, lab, { s: 8.5, c: cl.tenue, w: interior * anchos[i] - 12, n: 1 })),
    L(xs[1] - 11, y + 38, xs[1] - 11, y + 80, cl.borde), L(xs[2] - 11, y + 38, xs[2] - 11, y + 80, cl.borde),
    R(x + 20, y + 89, interior, 7, cl.borde, { rx: 3.5 }), barra > 0 ? R(x + 20, y + 89, barra, 7, color, { rx: 3.5 }) : '', E(x + 20 + barra, y + 92.5, 4.5, color),
    ...detalle.map((t, i) => T(x + 20, y + 110 + i * 11, t, { s: 8.5, c: cl.tenue, w: interior, n: 1 })));
}

function sparkline({ x, y, w, h, serie, cl }) {
  const puntos = serie.filter((r) => r.adopcion != null || r.implantacion != null);
  if (puntos.length < 2) return T(x, y + h / 2 + 3, 'Sin histórico suficiente (mín. 2 meses)', { s: 8.5, c: cl.apagado });
  const px = (i) => x + (w * i) / (puntos.length - 1);
  const py = (v) => y + h - (Math.min(Math.max(v, 0), 100) / 100) * h;
  const linea = (clave, color) => {
    const pts = puntos.map((r, i) => (r[clave] == null ? null : [px(i), py(r[clave])])).filter(Boolean);
    return pts.length ? `<polyline points="${pts.map(([a, b]) => `${r1(a)},${r1(b)}`).join(' ')}" fill="none" stroke="${color}" stroke-width="1.8"/>${pts.map(([a, b]) => E(a, b, 2.4, color)).join('')}` : '';
  };
  return [L(x, y + h, x + w, y + h, cl.borde), L(x, y, x + w, y, cl.borde), linea('implantacion', cl.lima), linea('adopcion', cl.cian),
    T(x, y + h + 11, mesCorto(puntos[0].mes), { s: 7.5, c: cl.apagado }), T(x + w, y + h + 11, mesCorto(puntos.at(-1).mes), { s: 7.5, c: cl.apagado, a: 'end' })].join('');
}

export function slide1(cliente, d, meta = {}) {
  const cl = C1; const k = calcula(d); const ef = k.eficiencia; const p = d.proyectos; const q = d.qas;
  const s = [cabecera(cliente, cl, { acento: cl.lima, tituloSlide: 'Adopción de agencias de IA', pagina: '01', motivo: 1,
    subtitulo: `${d.pais || 'País'}  ·  ${d.sector || 'Sector'}     |     Líder de contacto: ${d.lider || '—'}` })];
  // Executive summary + score
  const colorScore = k.score == null ? cl.apagado : k.score >= 60 ? cl.verde : k.score >= 30 ? cl.ambar : cl.rojo;
  s.push(G('resumen', R(40, 115, 881, 34, cl.banda, { rx: 6, st: cl.bordeBanda }), R(40, 115, 4, 34, cl.verde),
    T(53, 135, 'RESUMEN EJECUTIVO', { s: 9.25, b: true, c: cl.verde, sp: 1.1 }),
    T(183, 0, d.resumen || resumenAuto(d, k), { s: 10, c: cl.texto, w: 585, n: 2, lh: 12, vc: 132, id: 'resumen-texto' }),
    R(786, 120, 128, 24, '#0B2342', { rx: 12, st: colorScore }), T(800, 136, 'SCORE', { s: 8, b: true, c: cl.tenue, sp: 1 }),
    T(902, 138, k.score == null ? '—' : `${k.score}/100`, { s: 14, b: true, c: colorScore, a: 'end', id: 'score' })));
  // Projects and QAs (template)
  const lineaAsig = `Asignado: ${f(q.funcionales)} funcionales · ${f(q.automatizacion)} automatización · ${f(q.hibridos)} híbrido · ${f(q.eas)} EAs`;
  const lineaAg = `Con agentes: ${f(q.agentesFuncionales)} funcional · ${f(q.agentesAutomatizacion)} automatización · ${f(q.agentesHibridos)} híbridos`;
  s.push(panelCifras({ id: 'adopcion-proyectos', x: 40, y: 157, w: 440, h: 126, color: cl.ambar, tit: 'ADOPCIÓN POR PROYECTOS', cl,
    cols: [[f(p.total ?? null), 'proyectos en el cliente'], [f(p.conIA ?? null), 'proyectos que utilizan IA'], [pc(k.pctProyectos), 'de proyectos con IA']],
    valor: k.pctProyectos, detalle: [p.total == null ? 'Sin dato de proyectos registrado' : `${f(p.conIA ?? null)} proyectos registrados como usuarios de agentes QS`] }));
  s.push(panelCifras({ id: 'adopcion-qas', x: 494, y: 157, w: 426, h: 126, color: cl.cian, tit: 'ADOPCIÓN ENTRE LOS QAs', cl,
    cols: [[f(k.qasTotal), 'QAs asignados'], [f(k.qasIA), 'QAs usando IA'], [pc(k.pctQAs), 'de QAs usando IA']],
    valor: k.pctQAs, detalle: k.desglose ? [lineaAsig, lineaAg] : [k.ultimo ? `Personas del equipo según el registro de ${mesCorto(k.ultimo.mes)}` : 'Sin dato de QAs registrado'] }));
  // Added from the scoring dashboard: initiatives, efficiency, monthly evolution
  const u = k.ultimo; const yB = 291; const hB = 94;
  s.push(G('implantacion', R(40, yB, 283, hB, cl.panel, { rx: 8, st: cl.borde }), titulo(59, yB + 22, 'IMPLANTACIÓN DE INICIATIVAS', cl.lima, cl),
    T(59, yB + 62, u && u.identificadas != null ? `${f(u.implantadas)} / ${f(u.identificadas)}` : '–', { s: 26, b: true, c: cl.texto }),
    T(180, yB + 62, pc(k.implantacion), { s: 20, b: true, c: cl.lima }),
    R(59, yB + 72, 245, 6, cl.borde, { rx: 3 }), k.implantacion ? R(59, yB + 72, 245 * Math.min(k.implantacion, 100) / 100, 6, cl.lima, { rx: 3 }) : '',
    T(59, yB + 90, u ? `Iniciativas implantadas / identificadas · ${mesCorto(u.mes)}` : 'Sin registro mensual de iniciativas', { s: 8, c: cl.tenue, w: 245 })));
  const sinEf = ef.n === 0;
  s.push(G('eficiencia', R(336, yB, 283, hB, cl.panel, { rx: 8, st: cl.borde }), titulo(355, yB + 22, 'EFICIENCIA TEMPORAL', cl.verde, cl),
    sinEf ? T(355, yB + 58, 'Sin evidencia de eficiencia registrada', { s: 9, c: cl.apagado }) : [
      T(355, yB + 60, `${f(ef.neto)} h`, { s: 24, b: true, c: ef.neto >= 0 ? cl.verde : cl.rojo }),
      T(355, yB + 73, 'ahorro neto (sin IA − con IA)', { s: 8, c: cl.tenue }),
      T(500, yB + 46, `Sin IA: ${f(ef.horasSin)} h`, { s: 8.5, c: cl.tenue }), T(500, yB + 58, `Con IA: ${f(ef.horasCon)} h`, { s: 8.5, c: cl.tenue }),
      T(500, yB + 70, `Reducción: ${pc(ef.reduccion)}`, { s: 9, b: true, c: cl.texto }),
      T(355, yB + 88, `Artefactos con IA: ${f(ef.artefactosIA)} / ${f(ef.artefactos)} (${pc(ef.pctIA)})`, { s: 8, c: cl.tenue, w: 250 })].join('')));
  s.push(G('evolucion', R(632, yB, 288, hB, cl.panel, { rx: 8, st: cl.borde }), titulo(651, yB + 22, 'EVOLUCIÓN MENSUAL', cl.cian, cl),
    sparkline({ x: 651, y: yB + 34, w: 215, h: 40, serie: k.serie, cl }),
    E(878, yB + 42, 3, cl.lima), T(885, yB + 45, 'Implant.', { s: 7.5, c: cl.tenue }), E(878, yB + 56, 3, cl.cian), T(885, yB + 59, 'Adopción', { s: 7.5, c: cl.tenue })));
  // Registered agencies (9 categories), phase and early adopters (template)
  const yC = 393;
  s.push(G('agencias', R(40, yC, 522, 98, cl.panel, { rx: 8, st: cl.borde }), titulo(58, yC + 22, 'AGENCIAS DE IA REGISTRADAS', cl.lima, cl),
    T(58, yC + 66, `${k.agenciasN} / ${CATEGORIAS.length}`, { s: 28, b: true, c: cl.texto, id: 'agencias-n' }),
    T(58, yC + 82, k.agenciasN ? 'agencias desplegadas' : 'ninguna agencia desplegada', { s: 8.5, c: cl.tenue }),
    ...CATEGORIAS.map(([clave, nombre], i) => {
      const on = d.agencias.includes(clave); const cx = 170 + (i % 3) * 129; const cy = yC + 32 + Math.floor(i / 3) * 21;
      return R(cx, cy, 123, 17, on ? cl.verde : cl.bg, { rx: 8.5, st: on ? cl.verde : cl.borde, op: on ? 0.28 : 1 })
        + T(cx + 61.5, cy + 12, `${on ? '✓ ' : ''}${nombre}`, { s: 8, c: on ? cl.texto : cl.apagado, a: 'middle', b: on });
    })));
  s.push(G('fase', R(573, yC, 347, 50, cl.panel, { rx: 8, st: cl.borde }), titulo(590, yC + 19, 'FASE DE ADOPCIÓN', cl.cian, cl),
    T(593, yC + 33, 'FASE', { s: 7, c: cl.apagado, sp: 1 }), T(690, yC + 33, 'STATUS', { s: 7, c: cl.apagado, sp: 1 }), T(806, yC + 33, 'ASISTENTE', { s: 7, c: cl.apagado, sp: 1 }),
    T(593, yC + 45, d.fase || '—', { s: 10, b: true, c: cl.texto, w: 90 }), T(690, yC + 45, d.estadoFase || '—', { s: 10, b: true, c: cl.texto, w: 108 }), T(806, yC + 45, d.asistente || '—', { s: 10, b: true, c: cl.texto, w: 108 })));
  const n = d.earlyAdopters.n;
  s.push(G('early-adopters', R(573, yC + 56, 347, 42, cl.fase, { rx: 8, st: cl.borde }), titulo(590, yC + 74, 'EARLY ADOPTERS', cl.verde, cl),
    T(590, yC + 93, n == null ? '–' : String(Math.round(n)).padStart(2, '0'), { s: 20, b: true, c: cl.texto }), L(648, yC + 78, 648, yC + 93, cl.bordeBanda),
    E(661, yC + 87, 3.5, cl.apagado), T(670, yC + 90, d.earlyAdopters.nombres || 'No hay un early adopter informado', { s: 9, c: cl.tenue, w: 240, n: 1 })));
  s.push(G('lectura-directiva', R(40, 499, 881, 26, cl.lectura, { rx: 6 }), R(40, 499, 4, 26, cl.ambar), T(53, 515, 'LECTURA DIRECTIVA', { s: 8.5, b: true, c: cl.ambar, sp: 1 }),
    T(181, 0, d.lectura || lecturaAuto(d, k), { s: 9, c: cl.texto, w: 730, n: 2, lh: 10.5, vc: 512, id: 'lectura-texto' })));
  s.push(T(40, 534, `Fuente: Nicole${meta.actualizado ? ` · actualizado ${fechaCorta(meta.actualizado)}` : ''} · Score = 50 % implantación + 50 % adopción; indicador orientativo`, { s: 7.5, c: cl.apagado }));
  return envoltura(`${cliente || 'Cliente'} · Adopción de agencias de IA`, 'Diagnóstico de adopción de IA del cliente', cl.bg, s.join(''));
}

export function slide2(cliente, d, meta = {}) {
  const cl = C2; const k = calcula(d); const pl = d.plan;
  const s = [cabecera(cliente, cl, { acento: cl.lima, tituloSlide: 'Plan de aceleración de adopción', pagina: '02', motivo: 2,
    subtitulo: `${cliente || 'CLIENTE'}  ·  propuesta para discusión con responsables y directivos de Servicios de Calidad` })];
  s.push(G('decision', R(40, 118, 879, 36, cl.banda, { rx: 6, st: cl.borde }), R(40, 118, 4, 36, cl.cian), T(53, 140, 'DECISIÓN INICIAL', { s: 9, b: true, c: cl.cian, sp: 1.1 }),
    T(179, 0, pl.decision, { s: 10, c: cl.texto, w: 725, n: 2, lh: 12, vc: 136, id: 'decision-texto' })));
  s.push(T(40, 178, 'ITINERARIO PROPUESTO · 90 DÍAS', { s: 11, b: true, c: cl.texto, sp: 1 }), T(919, 178, pl.nota, { s: 8.5, c: cl.tenue, a: 'end', w: 360 }));
  const colores = [cl.cian, cl.verde, cl.lima, cl.ambar]; const ancho = 209; const paso = 223.67;
  s.push(L(144, 192, 816, 192, cl.borde, 1.5));
  pl.fases.forEach((fa, i) => {
    const x = 40 + i * paso; const c = colores[i]; const y = 207;
    s.push(G(`fase-${i + 1}`, E(x + ancho / 2 + 0, 192, 6, c), R(x, y, ancho, 181, cl.panel, { rx: 8, st: cl.borde }), R(x, y, ancho, 4, c),
      T(x + 13, y + 24, `${String(i + 1).padStart(2, '0')}  |  ${fa.dias}`, { s: 8.5, b: true, c, sp: 0.8 }),
      T(x + 13, y + 44, fa.titulo, { s: 11, b: true, c: cl.texto, w: 184 }),
      ...fa.puntos.map((pt, j) => E(x + 15, y + 68 + j * 24, 2.2, c) + T(x + 24, y + 65 + j * 24, pt, { s: 8.5, c: cl.tenue, w: 172, n: 2, lh: 9.8 })),
      L(x + 13, y + 139, x + 196, y + 139, cl.borde),
      T(x + 13, y + 154, `SALIDA  ${fa.salida}`, { s: 8.5, b: true, c, w: 184, n: 1 }), T(x + 13, y + 170, `Punto focal: ${fa.focal}`, { s: 8, c: cl.apagado, w: 184, n: 1 })));
  });
  s.push(G('hitos', R(40, 402, 540, 78, cl.panel, { rx: 8, st: cl.borde }), titulo(57, 424, 'HITOS PROPUESTOS PARA EL PRIMER CICLO', cl.lima, cl),
    ...pl.hitos.map((h, i) => T(61 + i * 175, 454, h.valor, { s: 20, b: true, c: cl.texto }) + T(61 + i * 175, 469, h.texto, { s: 8.5, c: cl.tenue, w: 150 }) + (i ? L(52 + i * 175, 436, 52 + i * 175, 470, cl.borde) : ''))));
  const base = [`Línea base: score ${k.score ?? '—'} · IA en proyectos ${pc(k.pctProyectos)} · IA en QAs ${pc(k.pctQAs)}`,
    k.eficiencia.n ? `Ahorro medido: ${f(k.eficiencia.neto)} h (${pc(k.eficiencia.reduccion)} de reducción)` : 'Ahorro medido: sin evidencia registrada'];
  s.push(G('gobernanza', R(594, 402, 326, 78, cl.panel, { rx: 8, st: cl.borde }), titulo(610, 424, 'PANEL DE GOBERNANZA', cl.cian, cl),
    ...pl.gobernanza.map((t, i) => T(611, 440 + i * 11, t, { s: 8.5, c: cl.tenue, w: 300 })), T(611, 465, base[0], { s: 8, b: true, c: cl.texto, w: 300 }), T(611, 475, base[1], { s: 7.5, c: cl.apagado, w: 300 })));
  s.push(G('aprobaciones', R(40, 490, 879, 30, cl.aprob, { rx: 6 }), R(40, 490, 4, 30, cl.verde), T(55, 509, 'APROBACIONES REQUERIDAS', { s: 8.5, b: true, c: cl.verde, sp: 1 }),
    T(219, 0, pl.aprobaciones, { s: 8.5, c: cl.texto, w: 690, n: 2, lh: 10, vc: 505 })));
  s.push(T(40, 534, `Etapas, plazos y responsables son recomendaciones propuestas para discusión; dependen de aprobación.${meta.actualizado ? ` Actualizado ${fechaCorta(meta.actualizado)}.` : ''}`, { s: 7.5, c: cl.apagado }));
  return envoltura(`${cliente || 'Cliente'} · Plan de aceleración de adopción`, 'Plan de aceleración de adopción de IA a 90 días', cl.bg, s.join(''));
}

export const nombreArchivo = (cliente, n) => `adopcion-ia-${String(cliente || 'cliente').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'cliente'}-slide${n}.svg`;
