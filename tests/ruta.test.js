import test from "node:test";
import assert from "node:assert/strict";
import { Red } from "../web/ruta.js";

// Cuadrícula de juguete: los nodos se dan en metros respecto a un punto de Barcelona.
const KX = 111320 * Math.cos(41.4 * Math.PI / 180);
const punto = (x, y) => [2.15 + x / KX, 41.4 + y / 111132];
function red(nodos, calles, giros = []) {
  const nombres = Object.keys(nodos), vias = [], aristas = [];
  for (const [a, b, ida, vuelta, pie = 0, extra = {}] of calles) {
    vias.push([vias.length + 1, extra.nombre ?? `${a}${b}`, "calle30"]);
    const m = Math.hypot(nodos[a][0] - nodos[b][0], nodos[a][1] - nodos[b][1]);
    aristas.push([nombres.indexOf(a), nombres.indexOf(b), ida, vuelta, pie, m, extra.sem ?? 0, vias.length - 1, [], extra.sube ?? 0, extra.baja ?? 0]);
  }
  const micro = nombres.flatMap((n) => punto(...nodos[n]).map((c) => Math.round(c * 1e6)));
  return new Red({ nodos: micro, aristas, vias, giros: giros.map(([a, n, b, solo]) => [a, nombres.indexOf(n), b, 1, solo]) });
}
const calles = (r) => r.tramos.filter((t) => !t.pie).map((t) => t.nombre);
const cerca = (a, b, margen = 2) => assert.ok(Math.abs(a - b) <= margen, `${a} no es ${b}`);
// A(0,0) - B(1000,0) arriba; rodeo por C y D
const N = { A: [0, 0], B: [1000, 0], C: [0, 400], D: [1000, 400] };

test("elige el camino directo y calcula distancia y tiempo", () => {
  const r = red(N, [["A", "B", 25, 25], ["A", "C", 25, 25], ["C", "D", 25, 25], ["D", "B", 25, 25]])
    .calcular(punto(0, 0), punto(1000, 0));
  assert.deepEqual(calles(r), ["AB"]);
  cerca(r.metros, 1000); cerca(r.segundos, 144);
});

test("no va en sentido contrario aunque sea más corto", () => {
  const r = red(N, [["A", "B", 0, 25], ["A", "C", 25, 25], ["C", "D", 25, 25], ["D", "B", 25, 25]])
    .calcular(punto(0, 0), punto(1000, 0));
  assert.deepEqual(calles(r), ["AC", "CD", "DB"]);
  cerca(r.metros, 1800);
});

test("minimiza tiempo, no distancia", () => {
  const r = red(N, [["A", "B", 10, 10], ["A", "C", 25, 25], ["C", "D", 25, 25], ["D", "B", 25, 25]])
    .calcular(punto(0, 0), punto(1000, 0));
  assert.deepEqual(calles(r), ["AC", "CD", "DB"]);
});

test("empuja a pie hasta 150 m en mitad de la ruta, no más", () => {
  const con = (hueco) => {
    const P = { A: [0, 0], B: [1000, 0], C: [1000 + hueco, 0], D: [3000, 0] };
    return red(P, [["A", "B", 25, 0], ["B", "C", 0, 0, 1], ["C", "D", 25, 0]]);
  };
  const r = con(140).calcular(punto(0, 0), punto(3000, 0));
  assert.deepEqual(r.tramos.map((t) => t.pie), [false, true, false]);
  cerca(r.metrosPie, 140);
  assert.throws(() => con(160).calcular(punto(0, 0), punto(2990, 0)), /ruta legal/);
});

test("el límite a pie se respeta aunque el camino andando más barato sea demasiado largo", () => {
  // De M se llega andando a N; hay que conservar la opción que gasta menos metros a pie.
  const P = { A: [0, 0], M: [500, 0], X: [560, 0], N: [640, 0], Z: [2000, 0], Y: [560, 300] };
  const r = red(P, [["A", "M", 25, 0], ["M", "X", 0, 0, 1], ["X", "N", 0, 0, 1], ["N", "Z", 25, 0], ["M", "Y", 10, 0], ["Y", "X", 10, 0]])
    .calcular(punto(0, 0), punto(2000, 0));
  for (const t of r.tramos.filter((t) => t.pie)) assert.ok(t.m <= 150);
});

test("si no se llega rodando, dice cuánto queda a pie", () => {
  const P = { A: [0, 0], B: [1000, 0], C: [1400, 0] };
  const r = red(P, [["A", "B", 25, 25], ["B", "C", 0, 0, 1]]).calcular(punto(0, 0), punto(1400, 0));
  cerca(r.pieFinal, 400);
});

test("sale y llega a mitad de calle respetando el sentido", () => {
  const una = [["A", "B", 25, 0], ["B", "D", 25, 0], ["D", "C", 25, 0], ["C", "A", 25, 0]];
  const ida = red(N, una).calcular(punto(300, 0), punto(700, 0));
  cerca(ida.metros, 400);
  const vuelta = red(N, una).calcular(punto(700, 0), punto(300, 0));
  cerca(vuelta.metros, 2400, 4); // da la vuelta a la manzana: 2800 - 400
});

test("respeta los giros prohibidos y los obligatorios", () => {
  const P = { A: [0, 0], B: [500, 0], C: [500, 500], D: [900, 0], E: [900, 500] };
  const base = [["A", "B", 25, 25], ["B", "C", 25, 25], ["B", "D", 25, 25], ["D", "E", 25, 25], ["E", "C", 25, 25]];
  const ir = (g) => calles(red(P, base, g).calcular(punto(0, 0), punto(500, 480)));
  assert.deepEqual(ir([]), ["AB", "BC"]);
  assert.deepEqual(ir([[0, "B", 1, 0]]), ["AB", "BD", "DE", "EC", "BC"]);
  assert.deepEqual(ir([[0, "B", 2, 1]]), ["AB", "BD", "DE", "EC", "BC"]);
});

test("un semáforo largo cambia la elección y suma tiempo", () => {
  const directo = (sem) => red(N, [["A", "B", 25, 25, 0, { sem }], ["A", "C", 25, 25], ["C", "D", 25, 25], ["D", "B", 25, 25]])
    .calcular(punto(0, 0), punto(1000, 0));
  cerca(directo(10).segundos, 154);
  assert.deepEqual(calles(directo(200)), ["AC", "CD", "DB"]);
});

test("fuera de la zona da un error claro y la red queda intacta", () => {
  const r = red(N, [["A", "B", 25, 25]]);
  assert.throws(() => r.calcular(punto(0, 0), punto(50000, 0)), /destino está fuera/);
  assert.deepEqual([r.xy.length, r.aristas.length, r.rueda[0].length], [4, 1, 1]);
  cerca(r.calcular(punto(0, 0), punto(1000, 0)).metros, 1000);
});

test("rodea una cuesta si compensa, frena al subirla y no cuenta la batería como tiempo", () => {
  const P = { A: [0, 0], B: [1000, 0], C: [500, 150] };
  const ir = (sube, de = 0, a = 1000) => red(P, [["A", "B", 25, 25, 0, { sube }], ["A", "C", 25, 25], ["C", "B", 25, 25]])
    .calcular(punto(de, 0), punto(a, 0));
  cerca(ir(0).metros, 1000);
  assert.equal(ir(0).subida, 0);
  assert.ok(ir(400).metros > 1040, "40 m de subida: mejor el rodeo llano");
  assert.equal(ir(400).subida, 0);
  cerca(ir(400, 1000, 0).metros, 1000); // cuesta abajo no hay nada que evitar
  const sola = (sube) => red({ A: [0, 0], B: [1000, 0] }, [["A", "B", 25, 25, 0, { sube }]]).calcular(punto(0, 0), punto(1000, 0));
  cerca(sola(1000).subida, 100);
  assert.ok(sola(1000).segundos > 1.5 * sola(0).segundos);
  cerca(sola(100).segundos, sola(0).segundos);
});

test("los semáforos cuestan lo que se les diga, sin abrir tramos excluidos, y cada tramo dice cuántos tiene", () => {
  const r = red(N, [["A", "B", 25, 25, 0, { sem: 40 }], ["A", "C", 25, 25], ["C", "D", 25, 25], ["D", "B", 25, 25, 0, { sem: 5 }]]);
  r.osm = [1, 2, 3, 4];
  const ir = () => r.calcular(punto(0, 0), punto(1000, 0));
  const diez = ir();
  cerca(diez.segundos, 184);
  cerca(diez.tramos.reduce((n, t) => n + t.semaforos, 0), 4, 1e-3);
  r.cambiarSemaforo(20);
  cerca(ir().segundos, 224);
  cerca(ir().tramos.reduce((n, t) => n + t.s, 0), 224);
  assert.equal(r.segundos(punto(0, 0), [punto(1000, 0)])[0], ir().segundos);
  r.cambiarSemaforo(40); // 160 s en AB: mejor el rodeo, con medio semáforo
  assert.deepEqual(calles(ir()), ["AC", "CD", "DB"]);
  r.excluir([{ clave: "1|1|2", cortada: true }]);
  r.cambiarSemaforo(10);
  assert.deepEqual(calles(ir()), ["AC", "CD", "DB"]);
  r.excluir([]);
  assert.deepEqual(ir(), diez);
});
