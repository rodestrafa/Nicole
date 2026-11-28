# Cambios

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
