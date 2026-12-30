import test from "node:test";
import assert from "node:assert/strict";
import { planificar } from "../web/orden.js";
import { SITIOS } from "./barrios.js";
import { red } from "./comprobar.js";

const lugar = (nombre) => ({ nombre, punto: SITIOS[nombre] });

test("un reparto pasa una vez por cada parada, enlaza las etapas y no recalcula lo sabido", async () => {
  const lugares = ["Pl. Catalunya", "Sants Estació", "Poblenou", "Hospital Clínic", "Marina"].map(lugar);
  const tiempos = new Map(), si = () => true;
  const r = await planificar(red, lugares, true, tiempos, si);
  assert.deepEqual(r.etapas.map((e) => e.hasta).toSorted(), [0, 1, 2, 3, 4]);
  assert.equal(r.etapas.at(-1).hasta, 0);
  assert.ok(r.ahorro.c > 0);
  let de = 0;
  for (const e of r.etapas) {
    const x = tiempos.get(`${lugares[de].punto}|${lugares[e.hasta].punto}`);
    assert.ok(Math.abs(x.s - e.segundos) < .01 && Math.abs(x.alto - e.subida) < .01);
    de = e.hasta;
  }
  const { costes } = red;
  red.costes = () => assert.fail("no debía recalcular");
  try { assert.deepEqual(await planificar(red, lugares, true, tiempos, si), r); } finally { red.costes = costes; }
  assert.equal(await planificar(red, lugares, true, new Map(), () => false), null);
});

test("dice qué parada queda fuera de la zona", async () => {
  await assert.rejects(planificar(red, [lugar("Marina"), { nombre: "Girona", punto: [2.82, 41.98] }], false, new Map(), () => true), /Girona/);
});

test("con orden fijo se respeta el recibido y se dice cuánto se ganaría", async () => {
  const lugares = [lugar("Marina"), lugar("Sarrià"), lugar("Poblenou"), lugar("Sants Estació")], tiempos = new Map();
  const [fijo, libre] = [await planificar(red, lugares, false, tiempos, () => true, true), await planificar(red, lugares, false, tiempos, () => true)];
  const total = (r) => r.etapas.reduce((n, e) => n + e.segundos, 0);
  assert.deepEqual(fijo.etapas.map((e) => e.hasta), [1, 2, 3]);
  assert.notDeepEqual(libre.etapas.map((e) => e.hasta), [1, 2, 3]);
  assert.ok(Math.abs(total(fijo) - total(libre) - fijo.ahorro.s) < 1);
});
