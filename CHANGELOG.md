# Cambios

## 1.2.0 · 30/11/2026

Contraseñas
- Dar acceso y «New temporary password» generan una contraseña temporal aleatoria (12 caracteres, p. ej. `Ab3k-9Xqm-Tz7p`) que el admin ve una sola vez para pasarla en privado. No se guarda en claro ni en el historial. Antes era siempre `1111`.
- Mínimo de 8 caracteres al registrarse con invitación y al cambiar la contraseña (antes 4). Las contraseñas actuales siguen funcionando; la regla se aplica al cambiarlas.
- Al cambiarla no se puede repetir la temporal ni usar `1111`.
- Solo el primer administrador (`ADMIN_EMAIL`) entra la primera vez con `1111`, y debe cambiarla al entrar.
- Resetear la contraseña de un email que no existe responde 404.

Pruebas
- `npm run test:ui`: 17 pruebas de interfaz con navegador (Playwright) que recorren todas las pantallas: login, primer acceso, Inicio, listas, alta y ficha de una request, lista con filtros y vistas, Kanban, Gantt, Capacity, Users, Settings, History, Help, el builder con su contraseña temporal y la consola sin errores ni bloqueos de la CSP.
- 6 pruebas unitarias nuevas de los cálculos del frontal (filtros, carga del equipo, Inicio) y 1 de API para el reset.

Mantenibilidad (sin cambios de funcionamiento)
- Pantallas del frontal partidas en componentes pequeños: `App` (complejidad 46), `Demanda` (47), `Inicio` (36), la fila de líneas (34), `AsistenteIA` (28), `CamposCliente` (22), `Tarjeta` y `Barra` del Gantt (17), y en la API `updateDemanda` y `normalizaIA` (16). ESLint: 0 avisos de complejidad (umbral 15).
- Cálculos sin interfaz (filtros, capacidad, resumen de Inicio) en `public/js/calculos.js`, probados con `node --test`.

## 1.1.0 · 28/11/2026

Revisión de calidad estática (tipo Sonar). Sin cambios funcionales salvo los de seguridad que se indican.

Seguridad
- Adjuntos: solo los borra quien los subió, quien puede editar requests o una persona asignada a la request (antes, cualquier usuario).
- Historial: los cambios de ajustes (tarifas por rol) y de usuarios solo los ve el admin; los importes, solo quien ve costes (antes los veía todo el mundo en History e Inicio).
- Contraseñas y API key comparadas en tiempo constante; el login tarda lo mismo exista o no el usuario.
- Cabeceras de seguridad: `public/_headers` (CSP, X-Frame-Options, nosniff, HSTS, Permissions-Policy) y `nosniff` / `no-store` en la API. Los adjuntos se sirven siempre como descarga con CSP `sandbox`.
- Errores internos sin detalles técnicos hacia el navegador (quedan en el log de Cloudflare).

Fiabilidad
- Un 403 al asignar personas ya no deja guardados a medias el resto de cambios de la request.
- Ids no numéricos en la URL responden 400 en vez de llegar a la base de datos.
- Si Claude declina procesar un texto, el asistente lo dice en vez de fallar al leer el JSON.
- El admin inicial se comprueba una vez por instancia y no en cada petición.
- Primer acceso a una base de datos nueva: dos peticiones simultáneas ya no dan un 500 al crear el admin ni duplican el equipo inicial.

Mantenibilidad
- Router de la API partido en funciones por recurso (complejidad de `onRequest` de 92 a menos de 15).
- `limpiaDemanda`, `maestro`, `gestionUsuarios` y la normalización de la IA divididas en funciones pequeñas.
- Prioridad sugerida en un único módulo (`public/js/prioridad.js`) que usan el navegador y la API.
- Imports sin usar y `catch` vacíos eliminados; componentes comunes en los formularios de listas.

Pruebas y dependencias
- `npm test`: 16 pruebas de la API contra una instancia local con base de datos vacía y 4 unitarias de la prioridad.
- `npm run lint`: ESLint con reglas de mantenibilidad.
- wrangler 4.148.0 → 4.169.0 (cierra 4 avisos altos de `npm audit` en undici y sharp; solo herramienta de desarrollo).

## 1.0.0 · 17/11/2026

Primera versión.

- Requests con cliente (QS Budget FY27), proyecto, país, sector, client family, manager, contactos, cuenta de cargo, agencias y adjuntos.
- Líneas por agencia o trabajo con persona, días, dedicación y fechas; avisos al asignado y estimación por cada persona.
- Estados New, Assigned, Planned, In progress, Done con avance automático al asignar y al estimar.
- Prioridad sugerida por reglas de cliente editables.
- Lista, Kanban, Gantt por persona o por request, capacidad y vistas favoritas.
- Coste por línea y por request con tarifas por persona o rol.
- Alta desde audio o notas con IA y API con clave para Claude.
- Roles: Admin, Principal Director, Director, Architect, PM, Builder.
