// Los ajustes de ruta del usuario, sobre la red real.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { OPCIONES, leerAjustes } from "../web/memoria.js";
import { Red } from "../web/ruta.js";
import { RUTAS, SITIOS } from "./barrios.js";

const red = new Red(JSON.parse(readFileSync(new URL("../web/datos/red.json", import.meta.url))));
const FABRICA = { pie: 150, peatonales: true, velocidad: 25 };
const pares = RUTAS.slice(0, 12).map((r) => r.map((n) => SITIOS[n]));
const rutas = (a) => { red.ajustar({ ...FABRICA, ...a }); return pares.map(([a, b]) => red.calcular(a, b)); };
const enMedio = (r) => r.tramos.slice(1, -1).filter((t) => t.pie).map((t) => t.m);

test("los ajustes cambian las rutas y volver a los de fábrica las deja igual", () => {
  const antes = pares.map(([a, b]) => red.calcular(a, b));
  assert.ok(antes.some((r) => enMedio(r).length), "hay rutas con trozos a pie que quitar");
  for (const max of [50, 0]) for (const r of rutas({ pie: max })) for (const m of enMedio(r)) assert.ok(m <= max + .01, `${m} m a pie con ${max}`);

  const sinPeatonales = rutas({ peatonales: false });
  assert.ok(antes.some((r) => r.tramos.some((t) => t.tipo === "peatonal")));
  assert.ok(sinPeatonales.every((r) => r.tramos.every((t) => t.tipo !== "peatonal")));

  const lentas = rutas({ velocidad: 20 });
  lentas.forEach((r, i) => {
    assert.ok(r.segundos >= antes[i].segundos - 60);
    for (const t of r.tramos) if (!t.pie) assert.ok(t.s >= t.m / (20 / 3.6) - .01);
  });
  assert.ok(lentas.some((r) => r.tramos.some((t) => t.v === 25)), "el límite de la calle se sigue enseñando");
  assert.deepEqual(rutas({}), antes);
});

test("un tramo marcado y los ajustes no se estropean entre sí", () => {
  red.ajustar(FABRICA);
  const [a, b] = pares[0], limpia = red.calcular(a, b), medio = limpia.tramos.filter((t) => !t.pie).sort((x, y) => y.m - x.m)[0].linea;
  const { clave } = red.tramoEn(medio[medio.length >> 1]);
  red.marcar([{ clave, cortada: true }]);
  const cortada = red.calcular(a, b);
  red.ajustar({ ...FABRICA, velocidad: 20, peatonales: false });
  red.ajustar(FABRICA);
  assert.deepEqual(red.calcular(a, b), cortada);
  red.ajustar({ ...FABRICA, peatonales: false });
  red.marcar([]);
  red.ajustar(FABRICA);
  assert.deepEqual(red.calcular(a, b), limpia);
});

test("los ajustes guardados se leen con sus valores válidos", () => {
  const fabrica = Object.fromEntries(Object.entries(OPCIONES).map(([k, [v]]) => [k, v]));
  for (const malo of [null, "", "{", "3", '{"pie":"150","velocidad":45,"estilo":"x"}']) assert.deepEqual(leerAjustes(malo), fabrica);
  assert.deepEqual(leerAjustes('{"pie":0,"velocidad":20,"peatonales":false}'), { ...fabrica, pie: 0, velocidad: 20, peatonales: false });
});
