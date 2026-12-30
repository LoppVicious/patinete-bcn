import test from "node:test";
import assert from "node:assert/strict";
import { Seguimiento } from "../web/seguir.js";
import { RUTAS, SITIOS } from "./barrios.js";
import { comprobar, red } from "./comprobar.js";

// Un repartidor que en mitad de cada ruta se sale en línea recta, espera la ruta nueva y la sigue hasta el final.
test("desviarse, recalcular y llegar: 26 rutas a velocidad normal y al triple", () => {
  let semilla = 5;
  const azar = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;
  const ruido = (p) => [p[0] + (azar() - .5) * 6 / 83500, p[1] + (azar() - .5) * 6 / 111132];
  for (const rapidez of [1, 3]) for (const [a, b] of RUTAS) {
    const nombre = `${a} → ${b} ×${rapidez}`, destino = SITIOS[b];
    let g = new Seguimiento(red.calcular(SITIOS[a], destino)), t = 0, s = g.total * (.2 + azar() * .4), e;
    g.mover(ruido(g.punto(s)), 8, t += 1000);
    let p = g.punto(s);
    const r = azar() * 2 * Math.PI;
    for (let i = 0; i < 80 && !e?.desviado; i++) {
      p = [p[0] + Math.sin(r) * 6 * rapidez / 83500, p[1] + Math.cos(r) * 6 * rapidez / 111132];
      e = g.mover(ruido(p), 8, t += 1000);
    }
    if (!e.desviado) continue; // la recta coincidía con la ruta
    let nueva;
    try { nueva = red.calcular(p, destino); } catch (x) { assert.match(x.message, /zona|legal/); continue; }
    comprobar(nueva, nombre);
    g = new Seguimiento(nueva);
    e = g.mover(ruido(p), 8, t += 1000);
    assert.ok(!e.separado, `${nombre}: la ruta nueva no empieza donde estás`);
    for (s = 0; s < g.total;) {
      s = Math.min(g.total, s + (g.tramo(s).v || 4) / 3.6 * rapidez);
      e = g.mover(ruido(g.punto(s)), 8, t += 1000);
      assert.ok(!e.separado, `${nombre}: falso desvío a ${Math.round(s)} m`);
    }
    assert.ok(e.llegado, nombre);
  }
});
