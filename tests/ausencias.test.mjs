// Unit tests of the absence helpers (public/js/ausencias.js): ranges, toggle, summary and API validation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rangoLaborable, aplicaRango, resumenPorTipo, indexaAusencias, validaDias, esFechaIso, esLaborableIso } from '../public/js/ausencias.js';

test('fechas: formato válido y laborables', () => {
  assert.equal(esFechaIso('2027-02-28'), true);
  assert.equal(esFechaIso('2027-02-30'), false);
  assert.equal(esFechaIso('2027-2-3'), false);
  assert.equal(esLaborableIso('2027-01-01'), true, 'viernes');
  assert.equal(esLaborableIso('2027-01-02'), false, 'sábado');
  assert.equal(esLaborableIso('2027-01-03'), false, 'domingo');
});

test('rangoLaborable: salta fines de semana y admite el orden inverso', () => {
  assert.deepEqual(rangoLaborable('2027-01-01', '2027-01-06'), ['2027-01-01', '2027-01-04', '2027-01-05', '2027-01-06']);
  assert.deepEqual(rangoLaborable('2027-01-06', '2027-01-04'), ['2027-01-04', '2027-01-05', '2027-01-06']);
  assert.deepEqual(rangoLaborable('2027-01-02', '2027-01-03'), [], 'solo fin de semana');
});

test('aplicaRango: marca el rango, lo cambia de tipo y lo quita si ya estaba entero', () => {
  let d = aplicaRango({}, 'vacaciones', '2027-01-04', '2027-01-06');
  assert.deepEqual(Object.keys(d), ['2027-01-04', '2027-01-05', '2027-01-06']);
  d = aplicaRango(d, 'formacion', '2027-01-05', '2027-01-05');
  assert.equal(d['2027-01-05'], 'formacion');
  assert.equal(d['2027-01-04'], 'vacaciones');
  d = aplicaRango(d, 'vacaciones', '2027-01-04', '2027-01-06');
  assert.equal(d['2027-01-05'], 'vacaciones', 'si no estaba entero con ese tipo, se aplica');
  d = aplicaRango(d, 'vacaciones', '2027-01-04', '2027-01-06');
  assert.deepEqual(d, {}, 'si ya estaba entero, se quita');
});

test('resumen e índice por persona', () => {
  assert.deepEqual(resumenPorTipo({ a: 'vacaciones', b: 'vacaciones', c: 'baja' }), { vacaciones: 2, baja: 1 });
  const idx = indexaAusencias([{ persona_id: 1, dia: '2027-01-04', tipo: 'vacaciones' }, { persona_id: 2, dia: '2027-01-05', tipo: 'otros' }]);
  assert.equal(idx[1]['2027-01-04'], 'vacaciones');
  assert.equal(idx[2]['2027-01-05'], 'otros');
});

test('validaDias: año, fechas del año, tipos conocidos y fines de semana ignorados', () => {
  assert.deepEqual(validaDias(2027, { '2027-01-04': 'vacaciones', '2027-01-02': 'vacaciones' }).dias, { '2027-01-04': 'vacaciones' });
  assert.ok(validaDias(1999, {}).error);
  assert.ok(validaDias(2027, { '2026-12-31': 'vacaciones' }).error, 'fecha de otro año');
  assert.ok(validaDias(2027, { '2027-01-04': 'inventado' }).error);
  assert.ok(validaDias(2027, { 'no-fecha': 'baja' }).error);
  assert.ok(validaDias(2027, [1, 2]).error);
  assert.deepEqual(validaDias(2027, {}).dias, {});
});
