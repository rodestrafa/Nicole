/* ==========================================================================
   Diseño v2 · ayudas de presentación (solo DOM, sin lógica de negocio)
   1) Copia el texto de la cabecera en cada celda (data-label) para que las
      tablas se lean como tarjetas en móvil.
   2) En pantallas bajas de escritorio, pliega por defecto los grupos del menú
      que no se usan a diario (el grupo con la página activa queda abierto).
   Para quitarlo basta con quitar el <script> de index.html.
   ========================================================================== */
(function () {
  function etiquetar(tabla) {
    const filas = [...tabla.rows];
    const cab = filas.find((r) => r.querySelector(':scope > th'));
    if (!cab) return;
    const nombres = [...cab.cells].map((c) => (c.textContent || '').trim());
    for (const r of filas) {
      if (r === cab) continue;
      [...r.cells].forEach((td, i) => { if (nombres[i] && !td.dataset.label) td.dataset.label = nombres[i]; });
    }
  }

  const PLEGABLES = ['My team', 'Data', 'Admin'];
  const corto = window.matchMedia('(min-width: 901px) and (max-height: 820px)');
  function plegarMenu() {
    if (!corto.matches || document.documentElement.dataset.app === 'nicole') return;
    document.querySelectorAll('.side .nav-grupo').forEach((g) => {
      const h = g.querySelector(':scope > .nav-h');
      if (!h || g.dataset.v2) return;
      g.dataset.v2 = '1';
      if (!PLEGABLES.includes((h.textContent || '').trim())) return;
      g.dataset.plegado = '1';
      h.setAttribute('role', 'button');
      h.setAttribute('tabindex', '0');
      h.setAttribute('aria-expanded', 'false');
      const alternar = () => {
        const cerrado = g.dataset.plegado === '1';
        g.dataset.plegado = cerrado ? '0' : '1';
        h.setAttribute('aria-expanded', cerrado ? 'true' : 'false');
      };
      h.addEventListener('click', alternar);
      h.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alternar(); } });
    });
  }

  function aplicar() {
    document.querySelectorAll('table.t').forEach(etiquetar);
    plegarMenu();
  }
  let pendiente = 0;
  new MutationObserver(() => { clearTimeout(pendiente); pendiente = setTimeout(aplicar, 60); })
    .observe(document.body, { childList: true, subtree: true });
  aplicar();
})();
