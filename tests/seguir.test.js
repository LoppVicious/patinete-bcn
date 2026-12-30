import test from "node:test";
import assert from "node:assert/strict";
import { Medidor, Seguimiento, describir, describirLuego, distancia } from "../web/seguir.js";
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

test("anuncia la maniobra que viene pegada a la próxima", () => {
  // Izquierda a los 100 m, derecha 20 m después y llegada 300 m más allá.
  const g = new Seguimiento({ segundos: 60, tramos: [
    tramo("A", [P(0, 0), P(0, 100)]), tramo("B", [P(0, 100), P(-20, 100)]), tramo("C", [P(-20, 100), P(-20, 400)])] });
  assert.equal(describirLuego(g.estado().luego), "a la derecha");
  assert.equal(g.estado({ separado: true }).luego, null);
  g.mover(P(-1, 100), 5, 0);
  assert.equal(g.mover(P(-10, 100), 5, 1000).luego, null, "la llegada queda lejos");
  const h = new Seguimiento(etapa());
  h.mover(P(120, 200), 5, 0);
  assert.equal(h.estado().luego, null);
  const fin = new Seguimiento({ segundos: 60, tramos: [
    tramo("A", [P(0, 0), P(0, 100)]), tramo("", [P(0, 100), P(38, 100)], { pie: true })] });
  assert.equal(describirLuego(fin.estado().luego), "llegas");
  assert.equal(describirLuego(fin.maniobras[0]), "baja y empuja 38 m");
  fin.mover(P(20, 100), 5, 0);
  const e = fin.mover(P(30, 100), 5, 1000);
  assert.deepEqual([e.llegado, e.luego], [true, null]);
});

// Recorre una recta de 1.000 m a 6 m/s con un semáforo cada 200 m, parando `paradas[metro]` segundos.
function medir(paradas, { ruido = 0, cada = 1, alLeer = () => {}, tramos } = {}) {
  let semilla = 7, s = 0, t = 0, parado = 0;
  const azar = () => ((semilla = (semilla * 16807) % 2147483647) / 2147483647 - .5) * 2 * ruido;
  const g = new Seguimiento({ segundos: 200, tramos: tramos ?? [0, 200, 400, 600, 800].map((y) => tramo("A", [P(0, y), P(0, y + 200)], { semaforos: 1 })) });
  const m = new Medidor(g), quedan = { ...paradas };
  while (s < 1000) {
    const y = Object.keys(quedan).map(Number).find((k) => s >= k && quedan[k] > 0);
    if (y !== undefined) { quedan[y]--; parado++; } else s += 6;
    t++;
    if (t % cada === 0 && alLeer(s, t, m) !== false) m.mover(g.mover(P(azar(), s + azar()), 8, t * 1000), t * 1000);
  }
  return m.terminar();
}
const cerca = (a, b, margen, texto) => assert.ok(Math.abs(a - b) <= margen, `${texto ?? ""} ${a} ≠ ${b}`);

test("mide lo parado en los semáforos y cuántos se han pasado", () => {
  let r = medir({});
  assert.equal(r.segundos, 0);
  cerca(r.semaforos, 4.6, .1); // sin los 40 m de cada extremo
  r = medir({ 200: 20, 600: 35 });
  cerca(r.segundos, 55, 4);
  cerca(r.semaforos, 4.6, .1);
  cerca(medir({ 200: 20, 600: 35 }, { ruido: 5 }).segundos, 55, 8, "con ruido");
  cerca(medir({}, { ruido: 5 }).segundos, 0, 4, "ruido sin paradas");
  cerca(medir({ 200: 20, 600: 35 }, { cada: 5 }).segundos, 55, 10, "una lectura cada 5 s");
});

test("desviarse no cuenta como estar parado", () => {
  const g = new Seguimiento({ segundos: 200, tramos: [tramo("A", [P(0, 0), P(0, 600)], { semaforos: 3 })] }), m = new Medidor(g);
  let t = 0, e;
  const ir = (x, y) => m.mover(e = g.mover(P(x, y), 6, t += 1000), t);
  for (let y = 0; y <= 300; y += 5) ir(0, y);
  for (let x = 5; x <= 100; x += 5) ir(x, 300);
  assert.equal(e.desviado, true);
  const r = m.terminar();
  assert.equal(r.segundos, 0);
  cerca(r.semaforos, 1.3, .1);
});

test("no cuenta portales, trozos a pie, huecos ni paradas largas", () => {
  assert.equal(medir({ 12: 60, 980: 60 }).segundos, 0);
  const larga = medir({ 400: 300, 600: 20 }, { ruido: 5 });
  cerca(larga.segundos, 20, 8, "parada larga");
  // App en segundo plano durante la parada, y sin señal.
  cerca(medir({ 400: 100 }, { alLeer: (s, t, m) => { if (s >= 400 && s < 430) { m.cortar(); return false; } } }).segundos, 0, 1);
  const pie = [tramo("A", [P(0, 0), P(0, 400)], { semaforos: 2 }), tramo("", [P(0, 400), P(0, 460)], { pie: true, semaforos: 5 }), tramo("B", [P(0, 460), P(0, 1000)])];
  const r = medir({ 396: 30, 430: 90 }, { tramos: pie });
  assert.equal(r.segundos, 0);
  cerca(r.semaforos, 1.7, .1); // sin `semaforos` en el último tramo, cero
});
