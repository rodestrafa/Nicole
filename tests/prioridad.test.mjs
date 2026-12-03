// Pruebas unitarias de la prioridad sugerida (sin servidor)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prioridadSugerida } from '../public/js/prioridad.js';
import { REGLAS_PRIORIDAD } from '../functions/api/_maestros.js';

const cli = (nombre, client_family, sector, pais = 'España') => ({ nombre, client_family, sector, pais });

test('reglas iniciales: BBVA y Sabadell primero', () => {
  assert.equal(prioridadSugerida(cli('BBVA Holding', 'CEL BBVA', 'Banking'), '', REGLAS_PRIORIDAD), 'Crítica');
  assert.equal(prioridadSugerida(cli('BanSabadell', 'CEL Banc Sabadell, S.A.', 'Banking'), '', REGLAS_PRIORIDAD), 'Crítica');
});
test('reglas iniciales: fuera de España y Local Business, baja', () => {
  assert.equal(prioridadSugerida(cli('Banco X', 'CEL X', 'Banking', 'México'), '', REGLAS_PRIORIDAD), 'Baja');
  assert.equal(prioridadSugerida(cli('Banco X', 'CEL X', 'Banking'), 'Portugal', REGLAS_PRIORIDAD), 'Baja', 'el país de la request manda');
  assert.equal(prioridadSugerida(cli('Tienda', 'CEL T', 'Local Business'), '', REGLAS_PRIORIDAD), 'Baja');
});
test('reglas iniciales: sectores alta y media, resto media', () => {
  assert.equal(prioridadSugerida(cli('Aseguradora', 'CEL A', 'Insurance'), '', REGLAS_PRIORIDAD), 'Alta');
  assert.equal(prioridadSugerida(cli('Fábrica', 'CEL F', 'Industry'), '', REGLAS_PRIORIDAD), 'Media');
  assert.equal(prioridadSugerida(cli('Hospital', 'CEL H', 'Health'), '', REGLAS_PRIORIDAD), 'Media');
});
test('sin cliente ni país no hay sugerencia; campos desconocidos no encajan', () => {
  assert.equal(prioridadSugerida(null, '', REGLAS_PRIORIDAD), null);
  assert.equal(prioridadSugerida(null, 'España', REGLAS_PRIORIDAD), 'Media');
  assert.equal(prioridadSugerida(cli('A', 'B', 'C'), '', [{ campo: 'constructor', texto: '', prioridad: 'Crítica' }]), 'Media');
});
