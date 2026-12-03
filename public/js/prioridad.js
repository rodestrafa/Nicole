// Prioridad sugerida por cliente. La usan el navegador (util.js) y la API (functions/api/_maestros.js): una sola implementación.
// Gana la primera regla que encaje. campo: cliente | family | sector | pais | fuera_espana (cualquier país distinto de España)
const contiene = (valor, texto) => !!texto && String(valor || '').toLowerCase().includes(String(texto).toLowerCase());
const ENCAJA = {
  fuera_espana: (cliente, pais) => !!pais && pais !== 'España',
  pais: (cliente, pais, texto) => contiene(pais, texto),
  cliente: (cliente, pais, texto) => contiene(cliente?.nombre, texto),
  family: (cliente, pais, texto) => contiene(cliente?.client_family, texto),
  sector: (cliente, pais, texto) => contiene(cliente?.sector, texto),
};
export function prioridadSugerida(cliente, pais, reglas) {
  const p = pais || cliente?.pais || '';
  const regla = (reglas || []).find((r) => Object.hasOwn(ENCAJA, r.campo) && ENCAJA[r.campo](cliente, p, r.texto));
  if (regla) return regla.prioridad;
  return cliente || p ? 'Media' : null;
}
