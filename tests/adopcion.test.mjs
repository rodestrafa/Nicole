import test from 'node:test';
import assert from 'node:assert/strict';
import { normaliza, calcula, num, detalleEficiencia, aplicaInforme, agregaMeses, filtraProyecto, resumenGlobal, maestrosDe, paisDe, proyectosOpciones, CATEGORIAS, PLAN_BASE } from '../public/js/adopcion-datos.js';
import { slide1, slide2, esc, nombreArchivo } from '../public/js/adopcion-slides.js';

const base = {
  proyectos: { total: 23, conIA: 5 },
  qas: { funcionales: 25, automatizacion: 1, hibridos: 1, agentesFuncionales: 6, agentesAutomatizacion: 1, agentesHibridos: 0 },
  historico: [{ mes: '2026-06', identificadas: 4, implantadas: 3, equipo: 7, usuarios: 2 }, { mes: '2026-05', identificadas: 4, implantadas: 1, equipo: 7, usuarios: 1 }],
  eficiencia: [{ mes: '2026-06', iniciativa: 'A', horasSin: 48, horasCon: 4, artefactos: 71, artefactosIA: 30 }, { mes: '2026-06', iniciativa: 'vacía', horasSin: 0, horasCon: 0, artefactos: 0 }],
};

test('normaliza: cualquier entrada da una estructura válida con el plan por defecto', () => {
  for (const x of [null, undefined, 5, 'x', [], {}]) {
    const d = normaliza(x);
    assert.equal(d.plan.fases.length, 4);
    assert.equal(d.plan.hitos.length, 3);
    assert.equal(d.plan.decision, PLAN_BASE.decision);
    assert.deepEqual(d.agencias, []);
  }
});
test('normaliza: números, meses y categorías inválidos se descartan', () => {
  assert.equal(num(''), null); assert.equal(num('abc'), null); assert.equal(num(-3), 0); assert.equal(num(2.26), 2.3);
  const d = normaliza({ agencias: ['tdm', 'inventada', 'tdm'], historico: [{ mes: '2026-13' }, { mes: 'x' }, { mes: '2026-02', equipo: 'zz' }], fase: 'Otra' });
  assert.deepEqual(d.agencias, ['tdm']);
  assert.equal(d.historico.length, 1); assert.equal(d.historico[0].equipo, null); assert.equal(d.fase, '');
});
test('normaliza: limita el tamaño de textos y listas', () => {
  const d = normaliza({ lider: 'x'.repeat(5000), historico: Array.from({ length: 200 }, () => ({ mes: '2026-01' })) });
  assert.equal(d.lider.length, 120); assert.equal(d.historico.length, 120);
});
test('calcula: porcentajes, último mes y score 50/50', () => {
  const k = calcula(normaliza(base));
  assert.equal(k.qasTotal, 27); assert.equal(k.qasIA, 7);
  assert.equal(Math.round(k.pctQAs), 26); assert.equal(Math.round(k.pctProyectos), 22);
  assert.equal(k.ultimo.mes, '2026-06');
  assert.equal(Math.round(k.implantacion), 75); assert.equal(Math.round(k.adopcion), 29);
  assert.equal(k.score, 52);
  assert.deepEqual(k.serie.map((s) => s.mes), ['2026-05', '2026-06']);
});
test('calcula: la eficiencia ignora filas con cero horas y cero artefactos', () => {
  const e = calcula(normaliza(base)).eficiencia;
  assert.equal(e.n, 1); assert.equal(e.neto, 44); assert.equal(Math.round(e.reduccion), 92); assert.equal(Math.round(e.pctIA), 42);
});
test('calcula: sin datos no hay score ni división por cero', () => {
  const k = calcula(normaliza({}));
  assert.equal(k.score, null); assert.equal(k.pctQAs, null); assert.equal(k.eficiencia.reduccion, null);
});
test('slides: SVG con el tamaño de la plantilla y sin HTML inyectado', () => {
  const d = normaliza({ ...base, lider: '<script>alert(1)</script>', resumen: 'a & b "c"', plan: { decision: '</text><rect/>' } });
  for (const svg of [slide1('Cli <b>', d), slide2('Cli <b>', d)]) {
    assert.match(svg, /^<svg [^>]*viewBox="0 0 960 540"/);
    assert.ok(!svg.includes('<script>')); assert.ok(!svg.includes('Cli <b>')); assert.ok(!svg.includes('</text><rect/>'));
    assert.ok(svg.endsWith('</svg>'));
  }
});
test('slides: el contador de agencias y el score salen de los datos', () => {
  const svg = slide1('X', normaliza({ ...base, agencias: CATEGORIAS.slice(0, 4).map(([k]) => k) }));
  assert.match(svg, /id="agencias-n"[^>]*>.*4 \/ 9/);
  assert.match(svg, /id="score"[^>]*>.*52\/100/);
});
test('slides: cliente vacío y datos vacíos no rompen', () => {
  assert.match(slide1('', normaliza({})), /Sin datos de adopción/);
  assert.ok(slide2('', normaliza({})).includes('Plan de aceleración'));
});
test('utilidades: esc y nombre de archivo', () => {
  assert.equal(esc(`<&>"'`), '&lt;&amp;&gt;&quot;&#39;');
  assert.equal(nombreArchivo('Banc Sabadell', 2), 'adopcion-ia-banc-sabadell-slide2.svg');
  assert.equal(nombreArchivo('', 1), 'adopcion-ia-cliente-slide1.svg');
});
test('detalleEficiencia: ahorro por fila, ranking por iniciativa y total por mes', () => {
  const d = normaliza({ eficiencia: [
    { mes: '2026-05', iniciativa: 'A', horasSin: 48, horasCon: 4 }, { mes: '2026-06', iniciativa: 'A', horasSin: 20, horasCon: 6 },
    { mes: '2026-06', iniciativa: 'B', horasSin: 10, horasCon: 12 }, { mes: '2026-06', iniciativa: 'vacía', horasSin: 0, horasCon: 0 }] });
  const x = detalleEficiencia(d);
  assert.equal(x.filas.length, 3);
  assert.deepEqual(x.porIniciativa.map((i) => [i.etiqueta, i.valor]), [['A', 58], ['B', -2]]);
  assert.deepEqual(x.porMes.map((i) => [i.etiqueta, i.valor]), [['2026-05', 44], ['2026-06', 12]]);
  assert.equal(Math.round(x.filas[0].reduccion), 92);
});

// ---------- Datos iniciales importados del dashboard de scoring ----------
import { ADOPCION_INICIAL } from '../functions/api/_adopcion_inicial.js';
const desdeSemilla = (c) => normaliza({
  sector: c.sector, fuente: { fichero: c.fichero, modificado: c.modificado },
  historico: c.historico.map(([mes, identificadas, implantadas, equipo, usuarios]) => ({ mes, identificadas, implantadas, equipo, usuarios })),
  eficiencia: c.eficiencia.map(([mes, iniciativa, horasSin, horasCon, artefactos, artefactosIA]) => ({ mes, iniciativa, horasSin, horasCon, artefactos, artefactosIA })),
});
test('semilla: 25 clientes sin nombres repetidos y todos generan sus dos slides', () => {
  const { clientes } = ADOPCION_INICIAL;
  assert.equal(clientes.length, 25);
  assert.equal(new Set(clientes.map((c) => c.cliente.toLowerCase())).size, 25);
  for (const c of clientes) {
    const d = desdeSemilla(c);
    assert.equal(d.historico.length, c.historico.length, `${c.cliente}: se pierde algún mes de adopción`);
    assert.equal(d.eficiencia.length, c.eficiencia.length, `${c.cliente}: se pierde alguna fila de eficiencia`);
    assert.ok(slide1(c.cliente, d).endsWith('</svg>')); assert.ok(slide2(c.cliente, d).endsWith('</svg>'));
  }
});
test('semilla: BBVA, cifras de la última medición y score', () => {
  const c = ADOPCION_INICIAL.clientes.find((x) => x.cliente === 'BBVA');
  const k = calcula(desdeSemilla(c));
  const ult = [...c.historico].sort((a, b) => a[0].localeCompare(b[0])).at(-1);
  assert.equal(k.ultimo.mes, ult[0]);
  assert.equal(k.qasTotal, ult[3]); assert.equal(k.qasIA, ult[4]);
  assert.equal(k.score, Math.round(((ult[2] / ult[1]) * 100 + (ult[4] / ult[3]) * 100) / 2));
});
test('semilla: clientes sin medición quedan vacíos, sin score ni errores', () => {
  const k = calcula(desdeSemilla(ADOPCION_INICIAL.clientes.find((x) => x.cliente === 'ADA')));
  assert.equal(k.score, null); assert.equal(k.eficiencia.n, 0);
});

// ---------- Proyectos, informe mensual y vista global con filtros ----------
const cat = { clientes: [{ id: 1, nombre: 'BBVA España', pais: 'España' }, { id: 2, nombre: 'BBVA - Client Solutions', pais: 'España' }, { id: 3, nombre: 'Unicaja Banco SA', pais: 'España' }, { id: 4, nombre: 'Servicio Canario', pais: 'España' }],
  proyectos: [{ id: 1, cliente_id: 1, nombre: 'Canal móvil' }, { id: 2, cliente_id: 3, nombre: 'Core' }] };
const conProyectos = normaliza({ historico: [
  { mes: '2026-06', proyecto: 'A', identificadas: 2, implantadas: 1, equipo: 4, usuarios: 2 }, { mes: '2026-06', proyecto: 'B', identificadas: 3, implantadas: 3, equipo: 6, usuarios: 3 },
  { mes: '2026-05', proyecto: 'A', identificadas: 2, implantadas: 0, equipo: 4, usuarios: 1 }],
  eficiencia: [{ mes: '2026-06', proyecto: 'A', iniciativa: 'X', horasSin: 10, horasCon: 4 }, { mes: '2026-06', proyecto: 'B', iniciativa: 'Y', horasSin: 20, horasCon: 5 }] });
test('proyectos: el cliente suma sus proyectos por mes y el filtro deja uno', () => {
  assert.deepEqual(agregaMeses(conProyectos.historico).map((r) => [r.mes, r.identificadas, r.implantadas, r.equipo, r.usuarios]), [['2026-05', 2, 0, 4, 1], ['2026-06', 5, 4, 10, 5]]);
  const k = calcula(conProyectos); assert.equal(k.ultimo.equipo, 10); assert.equal(Math.round(k.implantacion), 80); assert.equal(k.eficiencia.neto, 21);
  const a = calcula(filtraProyecto(conProyectos, 'A')); assert.equal(a.ultimo.equipo, 4); assert.equal(a.eficiencia.neto, 6);
  assert.equal(filtraProyecto(conProyectos, ''), conProyectos);
});
test('informe: crea el mes, corrige el mismo mes y proyecto, y respeta los demás', () => {
  const r1 = aplicaInforme({}, { mes: '2026-12', historico: { identificadas: 4, implantadas: 2, equipo: 8, usuarios: 3 }, eficiencia: [{ iniciativa: 'Z', horasSin: 8, horasCon: 2 }] });
  assert.ok(!r1.error); assert.equal(r1.datos.historico.length, 1); assert.equal(r1.datos.eficiencia[0].mes, '2026-12');
  const r2 = aplicaInforme(r1.datos, { mes: '2026-12', historico: { identificadas: 4, implantadas: 3, equipo: 8, usuarios: 4 } });
  assert.equal(r2.datos.historico.length, 1); assert.equal(r2.datos.historico[0].implantadas, 3); assert.equal(r2.datos.eficiencia.length, 1);
  const r3 = aplicaInforme(r2.datos, { mes: '2026-12', proyecto: 'P1', historico: { equipo: 5, usuarios: 1 } });
  assert.equal(r3.datos.historico.length, 2); assert.equal(calcula(r3.datos).ultimo.equipo, 13);
});
test('informe: valida mes y coherencia, y la instantánea solo cambia lo rellenado', () => {
  assert.ok(aplicaInforme({}, { mes: '2026-13' }).error);
  assert.ok(aplicaInforme({}, { mes: '2026-01', historico: { identificadas: 1, implantadas: 2 } }).error);
  assert.ok(aplicaInforme({}, { mes: '2026-01', historico: { equipo: 1, usuarios: 2 } }).error);
  assert.ok(aplicaInforme({}, { mes: '2026-01', eficiencia: [{ iniciativa: 'a', artefactos: 1, artefactosIA: 2 }] }).error);
  const base = normaliza({ fase: 'Piloto', asistente: 'Copilot', proyectos: { total: 10, conIA: 2 } });
  const r = aplicaInforme(base, { mes: '2026-01', historico: { equipo: 3 }, instantanea: { proyectosConIA: 4, fase: '' } });
  assert.equal(r.datos.proyectos.total, 10); assert.equal(r.datos.proyectos.conIA, 4); assert.equal(r.datos.fase, 'Piloto'); assert.equal(r.datos.asistente, 'Copilot');
  assert.ok(aplicaInforme(base, { mes: '2026-01', historico: { equipo: 3 }, instantanea: { proyectosConIA: 99 } }).error);
});
test('informe: un informe vacío no cambia los registros', () => {
  const r = aplicaInforme(conProyectos, { mes: '2026-07', historico: {}, eficiencia: [{}] });
  assert.equal(r.datos.historico.length, conProyectos.historico.length); assert.equal(r.datos.eficiencia.length, conProyectos.eficiencia.length);
});
test('maestros: el nombre de la pestaña se busca como palabra completa', () => {
  assert.deepEqual(maestrosDe('BBVA', cat).map((c) => c.id), [1, 2]);
  assert.deepEqual(maestrosDe('ICO', cat), []);
  assert.equal(paisDe('BBVA', normaliza({}), cat), 'España'); assert.equal(paisDe('BBVA', normaliza({ pais: 'México' }), cat), 'México'); assert.equal(paisDe('MRR', normaliza({}), cat), '');
  assert.deepEqual(proyectosOpciones('BBVA', conProyectos, cat), ['A', 'B', 'Canal móvil']);
});
test('global: filtros por país, cliente y proyecto, y totales con el último mes de cada cliente', () => {
  const lista = [{ id: 1, cliente: 'BBVA', datos: conProyectos }, { id: 2, cliente: 'Unicaja', datos: { pais: 'Portugal', historico: [{ mes: '2026-06', identificadas: 2, implantadas: 2, equipo: 5, usuarios: 5 }] } }, { id: 3, cliente: 'MRR', datos: {} }];
  const todo = resumenGlobal(lista, {}, cat);
  assert.equal(todo.filas.length, 3); assert.equal(todo.totales.conMedicion, 2);
  assert.equal(Math.round(todo.totales.adopcion), Math.round((5 + 5) / (10 + 5) * 100));
  assert.deepEqual(resumenGlobal(lista, { pais: 'España' }, cat).filas.map((f) => f.cliente), ['BBVA']);
  assert.deepEqual(resumenGlobal(lista, { pais: '__none' }, cat).filas.map((f) => f.cliente), ['MRR']);
  assert.deepEqual(resumenGlobal(lista, { cliente: '2' }, cat).filas.map((f) => f.cliente), ['Unicaja']);
  const p = resumenGlobal(lista, { proyecto: 'A' }, cat); assert.deepEqual(p.filas.map((f) => f.cliente), ['BBVA']); assert.equal(p.filas[0].k.ultimo.equipo, 4);
  assert.equal(todo.serie.find((s) => s.mes === '2026-06').clientes, 2);
});
