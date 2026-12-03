// Pruebas unitarias de los cálculos del frontal (public/js/calculos.js): filtros, carga del equipo y resumen de Inicio.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pasa, cargaPersonas, cargaEquipo, resumenInicio, kpisInicio } from '../public/js/calculos.js';

const D = (o) => ({ id: 1, titulo: 'PoC Playwright', estado: 'new', tipo: 'poc', agencias: [], personas: [], tecnologias: 'Playwright, GenAI', ...o });

test('pasa: sin filtros todo pasa; filtros vacíos o desconocidos no filtran', () => {
  assert.equal(pasa(D(), {}), true);
  assert.equal(pasa(D(), { estado: '', q: '' }), true);
  assert.equal(pasa(D(), { campo_antiguo: 'x' }), true);
});

test('pasa: filtros por igualdad, país por defecto España e ids como texto', () => {
  assert.equal(pasa(D({ estado: 'done' }), { estado: 'new' }), false);
  assert.equal(pasa(D({ cliente_id: 7 }), { cliente: '7' }), true);
  assert.equal(pasa(D({ pais: null }), { pais: 'España' }), true);
  assert.equal(pasa(D({ pais: 'México' }), { pais: 'España' }), false);
  assert.equal(pasa(D({ client_family: 'BBVA' }), { family: 'BBVA', tipo: 'poc' }), true);
});

test('pasa: agencia, persona, tecnología y búsqueda sin tildes', () => {
  assert.equal(pasa(D({ agencias: ['tdm'] }), { agencia: 'tdm' }), true);
  assert.equal(pasa(D({ personas: [{ persona_id: 3 }] }), { persona: '3' }), true);
  assert.equal(pasa(D({ personas: [{ persona_id: 3 }] }), { persona: '4' }), false);
  assert.equal(pasa(D(), { tecnologia: 'genai' }), true);
  assert.equal(pasa(D(), { tecnologia: 'Gen' }), false, 'la tecnología es exacta, no parcial');
  assert.equal(pasa(D({ descripcion: 'Implantación en Iberia' }), { q: 'implantacion' }), true);
});

const MESES = [new Date(2027, 0, 1), new Date(2027, 1, 1)];
const PER = [{ id: 1, activo: 1, capacidad: 100 }, { id: 2, activo: 1, capacidad: 50 }];

test('cargaPersonas: dedicación explícita repartida por meses y líneas sin fechas aparte', () => {
  const dem = [
    D({ estado: 'progress', personas: [{ persona_id: 1, dedicacion: 50, inicio: '2027-01-01', fin: '2027-01-31' }, { persona_id: 2, jornadas: 4 }] }),
    D({ estado: 'done', personas: [{ persona_id: 1, dedicacion: 100, inicio: '2027-01-01', fin: '2027-02-28' }] }),
  ];
  const { out, sinPlan } = cargaPersonas(dem, PER, MESES);
  assert.equal(Math.round(out[1][0].pct), 50);
  assert.equal(out[1][1].pct, 0, 'las Done no cuentan');
  assert.equal(sinPlan[2], 4);
});

test('cargaPersonas: sin dedicación, los días se reparten entre los laborables', () => {
  // enero de 2027 tiene 21 días laborables; 21 días en todo el mes = 100 %
  const { out } = cargaPersonas([D({ personas: [{ persona_id: 1, jornadas: 21 }], fecha_inicio: '2027-01-01', fecha_fin: '2027-01-31' })], PER, MESES);
  assert.equal(Math.round(out[1][0].pct), 100);
  assert.equal(cargaEquipo(PER, out, 0), 67, '100 de 150 de capacidad');
  assert.equal(cargaEquipo([], {}, 0), null);
});

test('resumenInicio y kpisInicio: cuentas, vencidas y carga', () => {
  const l = [
    D({ id: 1, estado: 'new' }),
    D({ id: 2, estado: 'assigned', tipo: 'demo' }),
    D({ id: 3, estado: 'progress', fecha_fin: '2027-01-10', coste: { total: 3000 } }),
    D({ id: 4, estado: 'done', fecha_fin: '2027-01-05' }),
  ];
  const r = resumenInicio(l, PER, [{}], '2027-01-15', new Date(2027, 0, 15));
  assert.equal(r.vivas.length, 3);
  assert.equal(r.pocs, 2);
  assert.deepEqual(r.acaban.map((d) => d.id), [3]);
  assert.equal(r.vencidas, true);
  assert.equal(r.coste, 3000);
  const k = kpisInicio(r, { asignar: true, costes: true }, (n) => `${n}€`);
  assert.deepEqual(k[0].slice(0, 3), ['Open requests', 3, '2 PoCs']);
  assert.equal(k[2][2], '1 lines are yours');
  assert.equal(k[3][2], '3000€ estimated cost');
  assert.equal(k[4][4], 'bad');
  assert.equal(k[5][0], 'Team load this month');
});
