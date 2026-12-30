import test from "node:test";
import assert from "node:assert/strict";
import { RUTAS, SITIOS } from "./barrios.js";
import { comprobar, metros, red } from "./comprobar.js";

test(`${RUTAS.length} rutas entre barrios y municipios: legales y sin rodeos absurdos`, () => {
  assert.ok(RUTAS.length >= 20);
  for (const [a, b] of RUTAS) {
    const r = red.calcular(SITIOS[a], SITIOS[b]), nombre = `${a} → ${b}`;
    comprobar(r, nombre);
    assert.ok(r.metros < 3 * metros(SITIOS[a], SITIOS[b]), `${nombre}: rodeo de ${Math.round(r.metros)} m`);
  }
});
