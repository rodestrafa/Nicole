// Nicole: adoption data of one client. Pure functions shared by the API (validation), the form and the SVG slides.
// Model: slide 1 = diagnosis (Adocao_IA_Template) plus score, initiatives, efficiency and monthly evolution (scoring dashboard).
//        slide 2 = 90-day acceleration plan.

// The nine categories of AI agencies tracked per client
export const CATEGORIAS = [
  ['analisis_us', 'Análisis de US'], ['plan_casos', 'Plan y casos de test'], ['auto_web', 'Automatización Web'],
  ['auto_api', 'Automatización API'], ['auto_mobile', 'Automatización Mobile'], ['auto_sap', 'Automatización SAP'],
  ['unitarios', 'Tests unitarios'], ['tdm', 'TDM'], ['cobertura', 'Cobertura'],
];
export const FASES = ['PoC', 'Piloto', 'Adopción asistida', 'Escala controlada', 'Uso recurrente'];
export const ESTADOS_FASE = ['No iniciado', 'En curso', 'Terminado', 'Bloqueado'];

// Default 90-day plan (template slide 2). Everything is editable in the form.
export const PLAN_BASE = {
  decision: 'Validar la línea base y nombrar a las personas responsables antes de activar los pilotos y fijar objetivos.',
  nota: 'Plazos, pilotos y responsables sujetos a aprobación',
  fases: [
    { titulo: 'DIAGNÓSTICO', dias: 'D0–15', puntos: ['Validar el número de proyectos y QAs', 'Mapear procesos y stack de QA', 'Priorizar oportunidades de IA'], salida: 'Línea base conciliada', focal: 'Gestión de cuentas + QS' },
    { titulo: 'PILOTO GUIADO', dias: 'D16–30', puntos: ['Seleccionar 1–2 proyectos piloto', 'Indicar 2 puntos focales locales', 'Elegir la agencia según el escenario'], salida: 'Piloto y criterios acordados', focal: 'PM + liderazgo técnico' },
    { titulo: 'ADOPCIÓN ASISTIDA', dias: 'D31–60', puntos: ['Formación en el contexto real del proyecto', 'Ejecutar escenarios rastreados', 'Medir esfuerzo, uso e impedimentos'], salida: 'Evidencia de uso y ganancias', focal: 'Equipo de PM + QA' },
    { titulo: 'ESCALA CONTROLADA', dias: 'D61–90', puntos: ['Evaluar resultados frente al proceso actual', 'Priorizar ajustes y apoyo', 'Replicar en proyectos elegibles'], salida: 'Plan de expansión validado', focal: 'Gestión de cuentas + QS' },
  ],
  hitos: [{ valor: '1–2', texto: 'proyectos piloto' }, { valor: '2', texto: 'Early adopters a nombrar' }, { valor: '2', texto: 'agencias con uso medido' }],
  gobernanza: ['Proyectos / QAs con IA · Agencias en uso', 'Uso recurrente · horas ahorradas · obstáculos'],
  aprobaciones: 'Confirmar la línea base, elegir los responsables, nombrar 2 puntos focales y acordar métricas de evolución.',
};

const MAX_TXT = 600;
const txt = (v, max = MAX_TXT) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
// '' / null / not a number → null; otherwise a non-negative number with one decimal
export function num(v) {
  if (v === '' || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(Math.max(Math.round(n * 10) / 10, 0), 1e7) : null;
}
const lista = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);
const mes = (v) => (typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : '');
const pick = (v, ok) => (ok.includes(v) ? v : '');

// Any input → the full, valid structure with defaults (never throws)
export function normaliza(entrada) {
  const d = entrada && typeof entrada === 'object' && !Array.isArray(entrada) ? entrada : {};
  const p = d.proyectos || {}; const q = d.qas || {}; const e = d.earlyAdopters || {}; const pl = d.plan || {};
  const fasesPlan = lista(pl.fases, 4);
  return {
    pais: txt(d.pais, 80), sector: txt(d.sector, 80), lider: txt(d.lider, 120),
    proyectos: { total: num(p.total), conIA: num(p.conIA) },
    qas: ['funcionales', 'automatizacion', 'hibridos', 'eas', 'agentesFuncionales', 'agentesAutomatizacion', 'agentesHibridos'].reduce((o, k) => ({ ...o, [k]: num(q[k]) }), {}),
    agencias: CATEGORIAS.map(([k]) => k).filter((k) => lista(d.agencias, 20).includes(k)),
    fase: pick(d.fase, FASES), estadoFase: pick(d.estadoFase, ESTADOS_FASE), asistente: txt(d.asistente, 80),
    earlyAdopters: { n: num(e.n), nombres: txt(e.nombres, 200) },
    resumen: txt(d.resumen, 400), lectura: txt(d.lectura, 400),
    fuente: { fichero: txt(d.fuente?.fichero, 200), modificado: txt(d.fuente?.modificado, 10) },
    historico: lista(d.historico, 120).map((r) => ({ mes: mes(r?.mes), proyecto: txt(r?.proyecto, 80), identificadas: num(r?.identificadas), implantadas: num(r?.implantadas), equipo: num(r?.equipo), usuarios: num(r?.usuarios) })).filter((r) => r.mes),
    eficiencia: lista(d.eficiencia, 300).map((r) => ({ mes: mes(r?.mes), proyecto: txt(r?.proyecto, 80), iniciativa: txt(r?.iniciativa, 160), horasSin: num(r?.horasSin), horasCon: num(r?.horasCon), artefactos: num(r?.artefactos), artefactosIA: num(r?.artefactosIA) })).filter((r) => r.mes),
    plan: {
      decision: txt(pl.decision) || PLAN_BASE.decision,
      nota: txt(pl.nota, 120) || PLAN_BASE.nota,
      fases: PLAN_BASE.fases.map((b, i) => {
        const f = fasesPlan[i] || {};
        const puntos = lista(f.puntos, 3).map((x) => txt(x, 90));
        return { titulo: txt(f.titulo, 30) || b.titulo, dias: txt(f.dias, 16) || b.dias, puntos: b.puntos.map((x, j) => puntos[j] || x), salida: txt(f.salida, 80) || b.salida, focal: txt(f.focal, 80) || b.focal };
      }),
      hitos: PLAN_BASE.hitos.map((b, i) => ({ valor: txt(lista(pl.hitos, 3)[i]?.valor, 10) || b.valor, texto: txt(lista(pl.hitos, 3)[i]?.texto, 40) || b.texto })),
      gobernanza: PLAN_BASE.gobernanza.map((b, i) => txt(lista(pl.gobernanza, 2)[i], 90) || b),
      aprobaciones: txt(pl.aprobaciones) || PLAN_BASE.aprobaciones,
    },
  };
}

// One row per month: records of several projects of the same client are added up
const CAMPOS_MES = ['identificadas', 'implantadas', 'equipo', 'usuarios'];
export function agregaMeses(filas) {
  const m = new Map();
  for (const r of filas) {
    const a = m.get(r.mes) || { mes: r.mes, identificadas: null, implantadas: null, equipo: null, usuarios: null };
    for (const k of CAMPOS_MES) if (r[k] != null) a[k] = (a[k] ?? 0) + r[k];
    m.set(r.mes, a);
  }
  return [...m.values()].sort((a, b) => a.mes.localeCompare(b.mes));
}
// Same data restricted to one project ('' = the whole client)
export const filtraProyecto = (d, proyecto) => (proyecto ? { ...d, historico: d.historico.filter((r) => r.proyecto === proyecto), eficiencia: d.eficiencia.filter((r) => r.proyecto === proyecto) } : d);
export const proyectosDe = (d) => [...new Set([...d.historico, ...d.eficiencia].map((r) => r.proyecto).filter(Boolean))].sort((a, b) => a.localeCompare(b));

const suma = (xs) => xs.reduce((a, x) => a + (x ?? 0), 0);
const hay = (xs) => xs.some((x) => x != null);
const ratio = (a, b) => (a != null && b != null && b > 0 ? (a / b) * 100 : null);

// Derived figures used by the slides, the form and the score
export function calcula(d) {
  const { proyectos: p, qas: q } = d;
  const qaVals = [q.funcionales, q.automatizacion, q.hibridos];
  const agVals = [q.agentesFuncionales, q.agentesAutomatizacion, q.agentesHibridos];
  const hist = agregaMeses(d.historico);
  const ultimo = hist.filter((r) => r.identificadas != null || r.equipo != null).at(-1) || null;
  // Without the profile breakdown, people come from the latest monthly record (team / people using AI)
  const desglose = hay(qaVals) || hay(agVals);
  const qasTotal = hay(qaVals) ? suma(qaVals) : ultimo?.equipo ?? null;
  const qasIA = hay(agVals) ? suma(agVals) : ultimo?.usuarios ?? null;
  const implantacion = ultimo ? ratio(ultimo.implantadas, ultimo.identificadas) : null;
  const adopcionHist = ultimo ? ratio(ultimo.usuarios, ultimo.equipo) : null;
  const adopcionQAs = ratio(qasIA, qasTotal);
  const adopcion = adopcionHist ?? adopcionQAs;
  // Score 0-100 = 50% implementation + 50% adoption; only when both are measured (as in the scoring dashboard)
  const score = implantacion != null && adopcion != null ? Math.round((implantacion + adopcion) / 2) : null;
  const evidencia = d.eficiencia.filter((r) => (r.horasSin != null && r.horasCon != null && (r.horasSin !== 0 || r.horasCon !== 0)) || (r.artefactos ?? 0) > 0);
  const medidas = evidencia.filter((r) => r.horasSin != null && r.horasCon != null);
  const horasSin = suma(medidas.map((r) => r.horasSin)); const horasCon = suma(medidas.map((r) => r.horasCon));
  const artefactos = suma(evidencia.map((r) => r.artefactos)); const artefactosIA = suma(evidencia.map((r) => r.artefactosIA));
  return {
    qasTotal, qasIA, desglose, pctQAs: adopcionQAs, pctProyectos: ratio(p.conIA, p.total),
    agenciasN: d.agencias.length, implantacion, adopcion, score, ultimo,
    serie: hist.map((r) => ({ mes: r.mes, implantacion: ratio(r.implantadas, r.identificadas), adopcion: ratio(r.usuarios, r.equipo) })),
    eficiencia: { n: evidencia.length, horasSin, horasCon, neto: horasSin - horasCon, reduccion: ratio(horasSin - horasCon, horasSin), artefactos, artefactosIA, pctIA: ratio(artefactosIA, artefactos) },
  };
}

// Texts proposed when the employee leaves them empty (the form lets them overwrite)
export function resumenAuto(d, k) {
  if (k.qasTotal == null && d.proyectos.total == null && !d.historico.length) return 'Sin datos de adopción registrados todavía.';
  const partes = [];
  if (d.proyectos.total != null) partes.push(`${d.proyectos.conIA ?? 0} de ${d.proyectos.total} proyectos usan agentes de IA`);
  if (k.qasTotal != null) partes.push(`${k.qasIA ?? 0} de ${k.qasTotal} ${k.desglose ? 'QAs usan' : 'personas del equipo usan'} IA`);
  if (k.ultimo?.identificadas) partes.push(`${k.ultimo.implantadas ?? 0} de ${k.ultimo.identificadas} iniciativas implantadas`);
  if (d.fase) partes.push(`fase ${d.fase}${d.estadoFase ? ` (${d.estadoFase.toLowerCase()})` : ''}`);
  return `${partes.join('; ')}.`.replace(/^./, (c) => c.toUpperCase());
}
export function lecturaAuto(d, k) {
  const uso = (k.pctProyectos ?? 0) + (k.pctQAs ?? 0) + (k.adopcion ?? 0);
  if (k.score == null && k.pctQAs == null && k.pctProyectos == null) return 'Completar el registro de adopción para poder valorar la situación del cliente.';
  if (uso === 0) return `${d.fase ? `${d.fase} registrada` : 'Registro inicial'}; establecer la estrategia de activación y los objetivos para convertir la prueba de concepto en uso recurrente.`;
  const media = k.score ?? Math.max(k.pctQAs ?? 0, k.pctProyectos ?? 0);
  if (media < 30) return 'Adopción inicial: ampliar los pilotos y nombrar early adopters para consolidar el uso recurrente.';
  if (media < 60) return 'Adopción en crecimiento: medir el esfuerzo ahorrado y replicar en los proyectos elegibles.';
  return 'Adopción consolidada: formalizar el uso recurrente y escalar las agencias con mejor evidencia de ahorro.';
}

// Efficiency detail for the follow-up pages: per initiative (ranking), per month and the rows with their own saving
export function detalleEficiencia(d) {
  const filas = d.eficiencia
    .filter((r) => (r.horasSin != null && r.horasCon != null && (r.horasSin !== 0 || r.horasCon !== 0)) || (r.artefactos ?? 0) > 0)
    .map((r) => {
      const medida = r.horasSin != null && r.horasCon != null;
      return { ...r, ahorro: medida ? r.horasSin - r.horasCon : null, reduccion: medida ? ratio(r.horasSin - r.horasCon, r.horasSin) : null, pctIA: ratio(r.artefactosIA, r.artefactos) };
    })
    .sort((a, b) => a.mes.localeCompare(b.mes) || a.iniciativa.localeCompare(b.iniciativa));
  const agrupa = (clave, nombre) => {
    const m = new Map();
    for (const r of filas) {
      if (r.ahorro == null) continue;
      const k = clave(r) || '(no name)';
      m.set(k, (m.get(k) || 0) + r.ahorro);
    }
    return [...m].map(([etiqueta, valor]) => ({ [nombre]: etiqueta, valor }));
  };
  return {
    filas,
    porIniciativa: agrupa((r) => r.iniciativa, 'etiqueta').sort((a, b) => b.valor - a.valor),
    porMes: agrupa((r) => r.mes, 'etiqueta').sort((a, b) => a.etiqueta.localeCompare(b.etiqueta)),
  };
}

// ---------- Monthly report: what an employee fills in each month; merged into the client's data (shared by the form and the API) ----------
// informe = { mes, proyecto, historico: {identificadas, implantadas, equipo, usuarios}, eficiencia: [rows], instantanea: {proyectosTotal, proyectosConIA, fase, estadoFase, asistente, earlyAdopters} }
export function aplicaInforme(datos, informe) {
  const d = normaliza(datos); const i = informe && typeof informe === 'object' ? informe : {};
  const m = mes(i.mes);
  if (!m) return { error: 'Choose a valid month' };
  const proyecto = txt(i.proyecto, 80);
  const h = {}; for (const k of CAMPOS_MES) h[k] = num(i.historico?.[k]);
  if (h.identificadas != null && h.implantadas != null && h.implantadas > h.identificadas) return { error: 'Implemented initiatives cannot exceed the identified ones' };
  if (h.equipo != null && h.usuarios != null && h.usuarios > h.equipo) return { error: 'People using AI cannot exceed the team size' };
  const filas = lista(i.eficiencia, 60).map((r) => ({ mes: m, proyecto, iniciativa: txt(r?.iniciativa, 160), horasSin: num(r?.horasSin), horasCon: num(r?.horasCon), artefactos: num(r?.artefactos), artefactosIA: num(r?.artefactosIA) }))
    .filter((r) => r.iniciativa || r.horasSin != null || r.horasCon != null || r.artefactos != null);
  for (const r of filas) {
    if (r.artefactosIA != null && r.artefactos != null && r.artefactosIA > r.artefactos) return { error: 'Artefacts with AI cannot exceed the total artefacts' };
    if (!r.iniciativa) r.iniciativa = 'Initiative';
  }
  const mismo = (r) => r.mes === m && r.proyecto === proyecto;
  const sale = { ...d };
  if (CAMPOS_MES.some((k) => h[k] != null)) sale.historico = [...d.historico.filter((r) => !mismo(r)), { mes: m, proyecto, ...h }];
  if (filas.length) sale.eficiencia = [...d.eficiencia.filter((r) => !mismo(r)), ...filas];
  const s = i.instantanea || {};
  const proy = { ...d.proyectos }; if (num(s.proyectosTotal) != null) proy.total = num(s.proyectosTotal); if (num(s.proyectosConIA) != null) proy.conIA = num(s.proyectosConIA);
  if (proy.total != null && proy.conIA != null && proy.conIA > proy.total) return { error: 'Projects using AI cannot exceed the projects at the client' };
  sale.proyectos = proy;
  if (pick(s.fase, FASES)) sale.fase = s.fase;
  if (pick(s.estadoFase, ESTADOS_FASE)) sale.estadoFase = s.estadoFase;
  if (txt(s.asistente, 80)) sale.asistente = txt(s.asistente, 80);
  if (num(s.earlyAdopters) != null) sale.earlyAdopters = { ...d.earlyAdopters, n: num(s.earlyAdopters) };
  return { datos: normaliza(sale) };
}

// ---------- All-clients view with filters (country, client, project) ----------
const esc_re = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Master clients (Lists) that correspond to an adoption tab: whole-word match of the tab name in the master name
export function maestrosDe(nombre, cat) {
  if (!nombre) return [];
  const re = new RegExp(`(^|[^\\p{L}\\p{N}])${esc_re(nombre)}($|[^\\p{L}\\p{N}])`, 'iu');
  return (cat?.clientes || []).filter((c) => re.test(c.nombre));
}
// Country typed in the form, otherwise the single country shared by the matching master clients
export function paisDe(cliente, d, cat) {
  if (d.pais) return d.pais;
  const paises = [...new Set(maestrosDe(cliente, cat).map((c) => c.pais).filter(Boolean))];
  return paises.length === 1 ? paises[0] : '';
}
// Projects offered for a client: those with records plus the ones in the master list
export function proyectosOpciones(cliente, d, cat) {
  const ids = new Set(maestrosDe(cliente, cat).map((c) => c.id));
  return [...new Set([...proyectosDe(d), ...(cat?.proyectos || []).filter((p) => ids.has(p.cliente_id)).map((p) => p.nombre)])].sort((a, b) => a.localeCompare(b));
}

// lista = [{id, cliente, datos}] → rows per client and totals for the filters. Totals use each client's latest month (as the dashboard does).
export function resumenGlobal(lista, filtros, cat) {
  const { pais = '', cliente = '', proyecto = '' } = filtros || {};
  const filas = [];
  for (const c of lista) {
    const base = normaliza(c.datos); const p = paisDe(c.cliente, base, cat);
    if (pais && (pais === '__none' ? p : p !== pais)) continue;
    if (cliente && String(c.id) !== String(cliente)) continue;
    const d = filtraProyecto(base, proyecto);
    if (proyecto && !d.historico.length && !d.eficiencia.length) continue;
    filas.push({ id: c.id, cliente: c.cliente, pais: p, sector: base.sector, datos: d, k: calcula(d) });
  }
  const con = filas.filter((f) => f.k.ultimo);
  const sum = (xs) => xs.reduce((a, x) => a + (x ?? 0), 0);
  const scores = filas.map((f) => f.k.score).filter((x) => x != null);
  const horasSin = sum(filas.map((f) => f.k.eficiencia.horasSin)); const horasCon = sum(filas.map((f) => f.k.eficiencia.horasCon));
  const meses = [...new Set(filas.flatMap((f) => agregaMeses(f.datos.historico).map((r) => r.mes)))].sort();
  const serie = meses.map((mm) => {
    const rs = filas.map((f) => agregaMeses(f.datos.historico).find((r) => r.mes === mm)).filter(Boolean);
    return { mes: mm, clientes: rs.length, implantacion: ratio(sum(rs.map((r) => r.implantadas)), sum(rs.map((r) => r.identificadas))), adopcion: ratio(sum(rs.map((r) => r.usuarios)), sum(rs.map((r) => r.equipo))) };
  });
  return {
    filas, serie,
    totales: {
      clientes: filas.length, conMedicion: con.length, scoreMedio: scores.length ? Math.round(sum(scores) / scores.length) : null,
      implantacion: ratio(sum(con.map((f) => f.k.ultimo.implantadas)), sum(con.map((f) => f.k.ultimo.identificadas))),
      adopcion: ratio(sum(con.map((f) => f.k.ultimo.usuarios)), sum(con.map((f) => f.k.ultimo.equipo))),
      personas: sum(con.map((f) => f.k.ultimo.equipo)), usuarios: sum(con.map((f) => f.k.ultimo.usuarios)),
      horasNeto: horasSin - horasCon, reduccion: ratio(horasSin - horasCon, horasSin),
    },
  };
}
