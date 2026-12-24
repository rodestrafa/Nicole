// Borradores en el navegador (localStorage): lo que se escribe en el alta de una request o en una ficha sin guardar
// no se pierde si se cierra, se recarga o se vuelve atrás sin querer (p. ej. el gesto de dos dedos del trackpad en el Mac).
// Quedan en este navegador; caducan a los 30 días. Sin dependencias del navegador más allá de un `almacen` con getItem/setItem/removeItem.

export const CADUCIDAD_MS = 30 * 864e5;
const almacenDefecto = () => { try { return globalThis.localStorage || null; } catch { return null; } };

export function leeBorrador(clave, almacen = almacenDefecto(), ahora = Date.now()) {
  try {
    const b = JSON.parse(almacen?.getItem(clave) || 'null');
    if (!b || typeof b !== 'object') return null;
    if (!b.guardado || ahora - b.guardado > CADUCIDAD_MS) { almacen.removeItem(clave); return null; }
    return b;
  } catch { return null; }
}
// datos null o vacíos borran el borrador
export function guardaBorrador(clave, datos, almacen = almacenDefecto(), ahora = Date.now()) {
  if (!almacen) return;
  try {
    if (datos == null) almacen.removeItem(clave);
    else almacen.setItem(clave, JSON.stringify({ ...datos, guardado: ahora }));
  } catch { /* almacenamiento lleno o bloqueado: no hay borrador, el formulario sigue funcionando */ }
}
export const borraBorrador = (clave, almacen = almacenDefecto()) => guardaBorrador(clave, null, almacen);

// Hora del borrador para el aviso («saved at 10:42» o «saved on 03/12 10:42»)
export function cuandoBorrador(b, ahora = new Date()) {
  if (!b?.guardado) return '';
  const d = new Date(b.guardado);
  const hora = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === ahora.toDateString() ? `at ${hora}` : `on ${d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit' })} ${hora}`;
}

// v1.4.1 (auditoría 10/12): al cerrar sesión se borran todos los borradores de Nicole de este navegador (equipos compartidos)
export function borraBorradores(almacen = almacenDefecto()) {
  if (!almacen) return 0;
  const claves = [];
  try { for (let i = 0; i < almacen.length; i++) { const k = almacen.key(i); if (k && k.startsWith('nicoleBorrador')) claves.push(k); } } catch { return 0; }
  for (const k of claves) almacen.removeItem(k);
  return claves.length;
}
