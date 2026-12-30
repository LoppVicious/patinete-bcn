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
