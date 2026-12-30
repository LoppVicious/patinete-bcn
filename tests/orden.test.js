import test from "node:test";
import assert from "node:assert/strict";
import { MAX_PARADAS, duracion, ordenar } from "../web/orden.js";

function* permutaciones(a) {
  if (a.length < 2) yield a;
  else for (let i = 0; i < a.length; i++) for (const p of permutaciones(a.toSpliced(i, 1))) yield [a[i], ...p];
}
let semilla = 42;
const azar = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;
const matriz = (n) => Array.from({ length: n + 1 }, (_, i) => Array.from({ length: n + 1 }, (_, j) => i === j ? 0 : Math.ceil(azar() * 1000)));

test("coincide con probar todos los órdenes, con y sin vuelta", () => {
  for (let n = 1; n <= 7; n++) for (let v = 0; v < 6; v++) {
    const t = matriz(n), volver = v % 2 === 1;
    const mejor = Math.min(...[...permutaciones(t.slice(1).map((_, i) => i + 1))].map((o) => duracion(t, o, volver)));
    const r = ordenar(t, volver);
    assert.equal(r.segundos, mejor);
    assert.equal(duracion(t, r.orden, volver), mejor);
    assert.deepEqual(r.orden.toSorted((a, b) => a - b), t.slice(1).map((_, i) => i + 1));
  }
});

test("volver al inicio puede cambiar el orden", () => {
  const t = [[0, 1, 5], [9, 0, 1], [90, 1, 0]];
  assert.deepEqual(ordenar(t).orden, [1, 2]);
  assert.deepEqual(ordenar(t, true).orden, [2, 1]);
});

test("sin camino posible devuelve null, y el máximo de paradas se resuelve", () => {
  assert.equal(ordenar([[0, Infinity], [1, 0]]), null);
  assert.equal(ordenar(matriz(MAX_PARADAS), true).orden.length, MAX_PARADAS);
});
