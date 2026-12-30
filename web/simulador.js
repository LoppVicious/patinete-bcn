// Solo para pruebas (?simular o ?simular=4 para ir 4 veces más rápido): sustituye el GPS por un repartidor que sigue la ruta.
import { Seguimiento, rumbo } from "./seguir.js";

export function simular(rapidez) {
  let pos = [2.17, 41.3873], ruta = null, s = 0, direccion = 0, desviado = false;
  const oyentes = new Map();
  let n = 0;
  const lectura = () => {
    const ruido = () => (Math.random() - .5) * 6;
    return { timestamp: Date.now(), coords: { longitude: pos[0] + ruido() / 83500, latitude: pos[1] + ruido() / 111132, accuracy: 8, heading: direccion, speed: 5 } };
  };
  setInterval(() => {
    if (desviado) {
      const r = direccion * Math.PI / 180, m = 6 * rapidez;
      pos = [pos[0] + Math.sin(r) * m / 83500, pos[1] + Math.cos(r) * m / 111132];
    } else if (ruta && s < ruta.total) {
      const antes = pos;
      s = Math.min(ruta.total, s + (ruta.tramo(s).v || 4) / 3.6 * rapidez);
      pos = ruta.punto(s);
      if (antes.join() !== pos.join()) direccion = rumbo(antes, pos);
    }
    for (const f of oyentes.values()) f(lectura());
  }, 1000);
  const gps = {
    getCurrentPosition: (bien) => setTimeout(() => bien(lectura()), 200),
    watchPosition: (bien) => { oyentes.set(++n, bien); return n; },
    clearWatch: (id) => oyentes.delete(id),
  };
  Object.defineProperty(navigator, "geolocation", { value: gps, configurable: true });
  return {
    seguir(etapa) { ruta = etapa && new Seguimiento(etapa); s = 0; desviado = false; },
    desviar() { desviado = true; },
  };
}
