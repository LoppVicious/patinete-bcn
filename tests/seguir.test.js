import test from "node:test";
import assert from "node:assert/strict";
import { Seguimiento, describir, distancia } from "../web/seguir.js";
import { RUTAS, SITIOS } from "./barrios.js";
import { red } from "./comprobar.js";

const P = (x, y) => [2.15 + x / (111320 * Math.cos(41.4 * Math.PI / 180)), 41.4 + y / 111132];
const tramo = (nombre, linea, extra) => ({ pie: false, nombre, tipo: "calle30", v: 25, s: 30, cruces: [], linea, ...extra });
// 200 m al norte, derecha (este) 100 m, 50 m a pie, y 100 m más en bici.
const etapa = () => ({ segundos: 200, tramos: [
  tramo("A", [P(0, 0), P(0, 200)]), tramo("B", [P(0, 200), P(100, 200)]),
  tramo("", [P(100, 200), P(150, 200)], { pie: true, tipo: "pie", v: 0 }), tramo("C", [P(150, 200), P(250, 200)]),
] });

test("indica giros, bajadas y llegada en su sitio", () => {
  const g = new Seguimiento(etapa());
  assert.deepEqual(g.maniobras.map((m) => [Math.round(m.s), describir(m)]),
    [[200, "Gira a la derecha"], [300, "Baja y empuja 50 m"], [350, "Sube. Sigue recto"], [450, "Llegada"]]);
  const izquierda = new Seguimiento({ segundos: 9, tramos: [tramo("A", [P(0, 0), P(0, 50)]), tramo("B", [P(0, 50), P(-50, 50)])] });
  assert.equal(describir(izquierda.maniobras[0]), "Gira a la izquierda");
});

test("avanza, descuenta tiempo y avisa al llegar", () => {
  const g = new Seguimiento(etapa());
  let e = g.mover(P(6, 100), 10, 0);
  assert.equal(Math.round(e.falta), 100);
  assert.ok(Math.abs(g.estado().segundos - 175) < 1);
  e = g.mover(P(3, 90), 10, 1000);
  assert.equal(Math.round(e.s), 100, "el temblor no hace retroceder");
  assert.equal(e.llegado, false);
  for (const [i, x] of [20, 90, 160, 230].entries()) e = g.mover(P(x, 203), 10, 2000 + i * 1000);
  assert.equal(e.llegado, true);
});

test("detecta el desvío y el sentido contrario, pero no un salto suelto ni un GPS malo", () => {
  const g = new Seguimiento(etapa());
  g.mover(P(0, 150), 5, 0);
  assert.equal(g.mover(P(0, 260), 5, 1000).desviado, false);
  assert.equal(g.mover(P(0, 190), 5, 2000).separado, false);
  for (let i = 0; i < 6; i++) assert.equal(g.mover(P(300, 500), 90, 3000 + i * 1000).desviado, false);
  const d = [250, 270, 290].map((y, i) => g.mover(P(0, y), 5, 10000 + i * 1000).desviado);
  assert.deepEqual(d, [false, false, true]);
  const h = new Seguimiento(etapa());
  h.mover(P(0, 150), 5, 0);
  assert.ok([130, 110, 90, 70, 50].map((y, i) => h.mover(P(0, y), 5, 1000 * (i + 1)).desviado).at(-1));
});

test("si atajas y vuelves a la ruta más adelante, sigue desde ahí", () => {
  const g = new Seguimiento(etapa());
  g.mover(P(0, 5), 5, 0);
  const e = g.mover(P(200, 202), 5, 1000);
  assert.equal(Math.round(e.s), 400);
  assert.equal(e.separado, false);
});

test("26 rutas reales con GPS impreciso: sin falsos desvíos y llegando siempre", () => {
  let semilla = 99;
  const azar = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;
  for (const [a, b] of RUTAS) {
    const ruta = red.calcular(SITIOS[a], SITIOS[b]), g = new Seguimiento(ruta), nombre = `${a} → ${b}`;
    let e, antes = Infinity, ex = 0, ey = 0, t = 0;
    for (let s = 0; s <= g.total; s += 6) { // 6 m por segundo
      ex = .9 * ex + (azar() - .5) * 8; ey = .9 * ey + (azar() - .5) * 8; // el error del GPS va a la deriva
      const p = g.punto(s);
      e = g.mover([p[0] + ex / 83500, p[1] + ey / 111132], 12, t += 1000);
      assert.ok(!e.desviado, `${nombre}: falso desvío en ${s} m`);
      assert.ok(Math.abs(e.s - s) < 80, `${nombre}: va por ${s} m y cree ${Math.round(e.s)}`);
      assert.ok(e.segundos <= antes + 1e-6);
      antes = e.segundos;
    }
    assert.ok(e.llegado, nombre);
    assert.ok(Math.abs(new Seguimiento(ruta).estado().segundos - ruta.segundos) < .01);
    const resto = new Seguimiento(ruta).resto();
    assert.ok(distancia(resto.at(-1).linea.at(-1), ruta.tramos.at(-1).linea.at(-1)) < .1);
  }
});
