import test from "node:test";
import assert from "node:assert/strict";
import { RUTAS, SITIOS } from "./barrios.js";
import { comprobar, red } from "./comprobar.js";

const medio = (l) => { const i = Math.max(1, Math.floor(l.length / 2)); return [(l[i - 1][0] + l[i][0]) / 2, (l[i - 1][1] + l[i][1]) / 2]; };
const coste = (r) => r.segundos + red.k.subida * r.subida; // lo que se minimiza: tiempo y cuestas
const resumen = (r) => [r.segundos, r.metros];
const pasa = (r, linea, pie) => { // ¿alguna pieza de la ruta recorre ese tramo?
  const c = (p) => p.map((x) => x.toFixed(6)).join(), extremos = [c(linea[0]), c(linea.at(-1))].sort().join();
  return r.sentidos.some((s) => s.pie === pie && [c(s.pts[0]), c(s.pts.at(-1))].sort().join() === extremos && Math.abs(s.pts.length - linea.length) === 0);
};

test("un tramo marcado no se vuelve a usar, y al quitarlo todo vuelve a ser igual", () => {
  for (const [a, b] of RUTAS.slice(0, 13)) {
    const [o, d] = [SITIOS[a], SITIOS[b]], antes = red.calcular(o, d), nombre = `${a} → ${b}`;
    const largos = antes.sentidos.filter((s) => !s.pie);
    const t = red.tramoEn(medio(largos[Math.floor(largos.length / 2)].pts));
    for (const cortada of [true, false]) {
      assert.deepEqual(red.excluir([{ clave: t.clave, cortada }]), []);
      const r = red.calcular(o, d);
      comprobar(r, nombre);
      assert.ok(!pasa(r, t.linea, false), `${nombre}: sigue circulando por ${t.nombre}`);
      if (cortada) assert.ok(!pasa(r, t.linea, true), `${nombre}: cruza a pie ${t.nombre}, cortado`);
      assert.ok(coste(r) >= coste(antes) - .01);
      assert.equal(red.tramoEn(medio(t.linea)).clave, t.clave, "marcado, se puede volver a elegir");
    }
    red.excluir([]);
    assert.deepEqual(resumen(red.calcular(o, d)), resumen(antes));
  }
});

test("a un portal de una calle cortada se llega andando", () => {
  const t = red.tramoEn([2.1744, 41.4036]) ?? red.tramoEn([2.161, 41.391]);
  const portal = medio(t.linea);
  red.excluir([{ clave: t.clave, cortada: true }]);
  try {
    const r = red.calcular(SITIOS["Pl. Catalunya"], portal);
    comprobar(r, "calle cortada");
    assert.ok(!pasa(r, t.linea, false));
  } finally { red.excluir([]); }
});

test("avisa de las marcas que ya no existen y no elige nada en el mar", () => {
  assert.deepEqual(red.excluir([{ clave: "1|2|3", cortada: true }]), ["1|2|3"]);
  red.excluir([]);
  assert.equal(red.tramoEn([2.25, 41.36]), null);
});

test("las claves de los tramos no se repiten", () => {
  const vistas = new Map();
  let repetidas = 0;
  for (const a of red.aristas) {
    if (!a.ida && !a.vuelta) continue;
    const k = `${red.vias[a.via][0]}|${red.osm[a.u]}|${red.osm[a.v]}`;
    if (vistas.has(k)) repetidas++;
    vistas.set(k, a);
  }
  assert.equal(repetidas, 0);
});
