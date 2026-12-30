import test from "node:test";
import assert from "node:assert/strict";
import { DURA_CORTE, DURA_REPARTO, diasRestantes, repartoVigente, ritmoSemaforos, sumarSemaforos } from "../web/memoria.js";

const T = 1.8e12, DIA = 24 * 3600e3;

test("el reparto se recupera durante 12 horas y nunca si está roto", () => {
  const texto = (r) => JSON.stringify({ salida: null, paradas: [{ nombre: "Parada", punto: [2.15, 41.4] }], hora: T, ...r });
  assert.equal(repartoVigente(texto(), T + DURA_REPARTO - 1).paradas[0].nombre, "Parada");
  assert.equal(repartoVigente(texto(), T + DURA_REPARTO), null);
  for (const malo of [null, "", "{", "null", "[]", texto({ paradas: [] }), texto({ paradas: [{}] }), texto({ hora: undefined })]) assert.equal(repartoVigente(malo, T), null);
});

test("los cortes caducan a los 14 días; lo que no se puede circular, no", () => {
  const corte = { cortada: true, fecha: T };
  assert.equal(diasRestantes(corte, T), 14);
  assert.equal(diasRestantes(corte, T + 13.5 * DIA), 1);
  assert.equal(diasRestantes(corte, T + DURA_CORTE), 0);
  assert.equal(diasRestantes({ cortada: true }, T), 0);
  assert.equal(diasRestantes({ cortada: false, fecha: T }, T + 1000 * DIA), Infinity);
});

test("el ritmo de los semáforos se mueve poco a poco, entre 3 y 30 s, y olvida lo antiguo", () => {
  let m = { s: 0, n: 0 };
  assert.equal(ritmoSemaforos(m), 10);
  assert.equal(ritmoSemaforos(sumarSemaforos(m, 60, 2)), 11.25);
  for (const [s, n] of [[NaN, 1], [5, 0], [-1, 1], [5, undefined], [Infinity, 1]]) assert.deepEqual(sumarSemaforos(m, s, n), m);
  for (let i = 0; i < 500; i++) m = sumarSemaforos(m, 100, 1);
  assert.ok(m.n <= 400);
  assert.equal(ritmoSemaforos(m), 30);
  for (let i = 0; i < 2000; i++) m = sumarSemaforos(m, 0, 1);
  assert.equal(ritmoSemaforos(m), 3);
});
