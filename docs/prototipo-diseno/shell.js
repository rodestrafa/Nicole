// Prototipo estático: pinta el menú lateral y la barra superior a partir de data-app / data-page del <body>.
// Sin backend ni llamadas a la API. Los enlaces sin pantalla en el prototipo llevan a "#".
(function () {
  const I = {
    home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
    board: '<rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="5" height="11" rx="1"/><rect x="17" y="4" width="4" height="7" rx="1"/>',
    map: '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 6h7M7.8 7.8l8.4 8.4"/>',
    people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c2 .7 3.2 2.5 3.6 5.2"/>',
    chat: '<path d="M4 5h16v11H9l-5 4z"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    team: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 10v10"/>',
    calc: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h2M14 12h2M8 16h2M14 16h2"/>',
    io: '<path d="M7 4v13M3 13l4 4 4-4M17 20V7M13 11l4-4 4 4"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7M12 17h0"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h0M3.5 12h0M3.5 18h0"/>',
    gantt: '<path d="M3 5h9M7 10h11M5 15h8M10 20h10"/>',
    gauge: '<path d="M4 18a8 8 0 1 1 16 0"/><path d="M12 18l4-6"/>',
    cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
    db: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  };
  const ico = (k) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${I[k] || ''}</svg>`;
  const APPS = {
    charlize: {
      nombre: 'Charlize', letra: 'C', ver: 'v2 · proto', yo: ['RR', 'Rafa R.', 'Admin'],
      banda: '<span class="nuevo">Prototipo</span> Diseño propuesto · datos ficticios · sin conexión a la base de datos',
      grupos: [
        ['', [['inicio', 'Home', 'home']]],
        ['Recruiting', [['tablero', 'Board', 'board', '14'], ['mapa', 'Link map', 'map'], ['candidato', 'Candidates', 'people', '112'], ['#', 'Interviews', 'chat', '9']]],
        ['Follow-up', [['#', 'Alerts', 'bell', '6', 'alerta'], ['#', 'History', 'clock']]],
        ['My team', [['#', 'Team', 'team'], ['#', 'CM calculator', 'calc']]],
        ['Data', [['#', 'Import / export', 'io']]],
        ['', [['#', 'Help', 'help']]],
      ],
    },
    nicole: {
      nombre: 'Nicole', letra: 'N', ver: 'v2 · proto', yo: ['RR', 'Rafa R.', 'Director'],
      banda: '<span class="nuevo">Prototipo</span> Diseño propuesto · datos ficticios · sin conexión a la base de datos',
      grupos: [
        ['', [['inicio', 'Home', 'home']]],
        ['Requests', [['#', 'Requests', 'list', '38'], ['kanban', 'Kanban', 'board'], ['gantt', 'Gantt', 'gantt'], ['#', 'Capacity', 'gauge']]],
        ['Team', [['#', 'Team calendar', 'cal'], ['#', 'Skills', 'star']]],
        ['Admin', [['#', 'Masters', 'db']]],
        ['', [['#', 'Help', 'help']]],
      ],
    },
  };
  const b = document.body; const app = APPS[b.dataset.app]; const pag = b.dataset.page; const miga = b.dataset.miga || '';
  const activo = pag === 'demanda' ? 'kanban' : pag;
  const nav = app.grupos.map(([g, xs]) => `${g ? `<div class="nav-h">${g}</div>` : '<div style="height:8px"></div>'}` + xs.map(([k, n, i, c, cl]) =>
    `<a href="${k === '#' ? '#' : k + '.html'}" class="${k === activo ? 'on' : ''}">${ico(i)}<span>${n}</span>${c ? `<span class="n ${cl || ''}">${c}</span>` : ''}</a>`).join('')).join('');
  const side = `<aside class="side"><div class="marca"><span class="logo">${app.letra}</span><b>${app.nombre}</b><small>${app.ver}</small></div>
    <div class="buscar">${ico('search')}<span>Search or jump to…</span><kbd>⌘K</kbd></div><nav aria-label="Main">${nav}</nav>
    <div class="yo"><span class="av">${app.yo[0]}</span><div><div>${app.yo[1]}</div><div class="muted">${app.yo[2]}</div></div></div></aside>`;
  const contenido = b.innerHTML;
  b.innerHTML = `<div class="banda">${app.banda} · <a href="index.html" style="text-decoration:underline">Índice del prototipo</a></div>
    <div class="shell">${side}<main><div class="top"><span class="miga">${miga}</span><div class="acciones">${b.dataset.top || ''}</div></div>${contenido}</main></div>`;
})();
