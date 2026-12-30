import test from "node:test";
import assert from "node:assert/strict";
import { Seguimiento } from "../web/seguir.js";
import { SITIOS } from "./barrios.js";
import { red } from "./comprobar.js";

test("dos entregas en el mismo portal no rompen la ruta ni la navegación", () => {
  const [x, y] = SITIOS["Sagrada Família"];
  for (const d of [0, 1e-7, 1e-5, 1e-4]) {
    const r = red.calcular([x, y], [x + d, y]), g = new Seguimiento(r);
    assert.ok(r.tramos.length > 0 && r.metros < 12);
    const e = g.mover([x, y], 5, 0);
    assert.ok(Number.isFinite(e.segundos) && Number.isFinite(e.rumbo) && e.punto.every(Number.isFinite));
    g.proximoTramo(); g.resto();
  }
});
