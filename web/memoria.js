// Reglas de lo que se guarda en el dispositivo: cuánto dura cada cosa y cómo se aprende el ritmo de los semáforos.
// Funciona igual en el navegador y en Node (tests).
const HORA = 3600e3, DIA = 24 * HORA;
export const DURA_REPARTO = 12 * HORA, DURA_CORTE = 14 * DIA;

// Reparto guardado, si se puede leer y no ha caducado; si no, null.
export function repartoVigente(texto, ahora = Date.now()) {
  try {
    const r = JSON.parse(texto);
    return r.paradas.length && r.paradas.every((p) => Array.isArray(p.punto)) && Math.abs(ahora - r.hora) < DURA_REPARTO ? r : null;
  } catch { return null; }
}

// Ajustes y sus valores posibles; el primero es el de fábrica. La voz y el modo noche se guardan aparte.
export const OPCIONES = { estilo: ["recomendada", "rapida", "llana", "sinpie"], pie: [150, 50, 0], peatonales: [true, false], velocidad: [25, 20],
  volver: [false, true], ritmo: [1, .85, 1.25], norte: [false, true], ahorro: [false, true], grande: [false, true] };
export function leerAjustes(texto) {
  let a = null;
  try { a = JSON.parse(texto); } catch { /* estropeados: los de fábrica */ }
  return Object.fromEntries(Object.entries(OPCIONES).map(([k, valores]) => [k, valores.includes(a?.[k]) ? a[k] : valores[0]]));
}

// Días que le quedan a un tramo marcado, 0 si ya ha caducado. Los que no son cortes no caducan: Infinity.
export function diasRestantes({ cortada, fecha }, ahora = Date.now()) {
  return cortada ? Math.max(0, Math.ceil((fecha + DURA_CORTE - ahora) / DIA)) || 0 : Infinity;
}

// Semáforos medidos: `s` segundos parado en `n` semáforos. Al pasar de 400 pesan la mitad, para seguir el ritmo reciente.
export function sumarSemaforos({ s, n }, segundos, semaforos) {
  if (!(segundos >= 0 && semaforos > 0 && segundos + semaforos < Infinity)) return { s, n };
  s += segundos; n += semaforos;
  return n > 400 ? { s: s / 2, n: n / 2 } : { s, n };
}
// Segundos por semáforo: se parte de 30 semáforos de 10 s para que pocas mediciones no lo muevan.
export const ritmoSemaforos = ({ s, n }) => Math.min(30, Math.max(3, (10 * 30 + s) / (30 + n)));

// ¿Se ha puesto el sol? Altura del sol en Barcelona, con un error de un par de minutos.
export function esDeNoche(ahora = Date.now(), [lon, lat] = [2.17, 41.39]) {
  const r = Math.PI / 180, d = (ahora - Date.UTC(2000, 0, 1, 12)) / DIA, g = (357.529 + .98560028 * d) * r;
  const l = (280.459 + .98564736 * d + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * r, e = 23.439 * r;
  const ascension = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), declinacion = Math.asin(Math.sin(e) * Math.sin(l));
  const horario = (280.46062 + 360.98564737 * d + lon) * r - ascension;
  return Math.sin(lat * r) * Math.sin(declinacion) + Math.cos(lat * r) * Math.cos(declinacion) * Math.cos(horario) < Math.sin(-.833 * r);
}
