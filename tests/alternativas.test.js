import test from "node:test";
import assert from "node:assert/strict";
import { SITIOS } from "./barrios.js";
import { comprobar, red } from "./comprobar.js";
import { alternativas } from "../web/orden.js";
import { ESTILOS } from "../web/ruta.js";

const etapa = (segundos, subida, metrosPie) => [{ segundos, subida, metrosPie }];
const estilos = (planes, actual = "recomendada") => alternativas(planes, actual).map((x) => x.estilo);

test("solo se ofrecen las rutas que ganan algo en lo suyo, y nunca dos iguales", () => {
  const recomendada = etapa(1000, 40, 100);
  assert.deepEqual(estilos({ recomendada, rapida: etapa(990, 50, 100), llana: etapa(1000, 39, 100), sinpie: etapa(1001, 40, 95) }), ["recomendada"]);
  assert.deepEqual(estilos({ recomendada, rapida: etapa(900, 60, 100), llana: etapa(1200, 10, 200), sinpie: etapa(1100, 45, 0) }), ["recomendada", "rapida", "llana", "sinpie"]);
  assert.deepEqual(estilos({ recomendada, rapida: etapa(900, 20, 0), llana: etapa(900, 20, 0), sinpie: etapa(900, 20, 0) }), ["recomendada", "rapida"]);
  assert.deepEqual(estilos({ recomendada, llana: etapa(1000, 40, 100) }, "llana"), ["recomendada", "llana"], "la que está en uso sale siempre");
});

// Con giros prohibidos la búsqueda puede quedarse a unos segundos de la mejor: de ahí el 0,5 %.
test("cada estilo es legal y mejora lo suyo", () => {
  const pares = [["Pl. Catalunya", "El Carmel"], ["Zona Franca", "Vallcarca"], ["Sagrada Família", "Gòtic (Sant Jaume)"]];
  try {
    for (const [a, b] of pares) {
      const r = {};
      for (const e of Object.keys(ESTILOS)) {
        red.cambiarEstilo(e);
        r[e] = red.calcular(SITIOS[a], SITIOS[b]);
        comprobar(r[e], `${a} → ${b}, ${e}`);
        assert.ok(Math.abs(r[e].segundos - r[e].tramos.reduce((n, t) => n + t.s, 0)) < 200, "los segundos son tiempo, sin penalizaciones");
        assert.ok(Math.abs(red.segundos(SITIOS[a], [SITIOS[b]])[0] - r[e].segundos) < .01);
      }
      assert.ok(r.rapida.segundos <= r.recomendada.segundos * 1.005, `${a} → ${b}`);
      const { subida, peaje } = ESTILOS.llana, coste = (x) => x.segundos + subida * x.subida + peaje * x.metrosPie;
      assert.ok(coste(r.llana) <= coste(r.recomendada) * 1.005, `${a} → ${b}`);
      const pie = (x) => x.segundos + ESTILOS.sinpie.subida * x.subida + ESTILOS.sinpie.peaje * x.metrosPie;
      assert.ok(pie(r.sinpie) <= pie(r.recomendada) * 1.005, `${a} → ${b}`);
    }
  } finally { red.cambiarEstilo("recomendada"); }
});
