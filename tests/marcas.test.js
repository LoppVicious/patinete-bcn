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
      assert.deepEqual(red.marcar([{ clave: t.clave, cortada }]), []);
      const r = red.calcular(o, d);
      comprobar(r, nombre);
      assert.ok(!pasa(r, t.linea, false), `${nombre}: sigue circulando por ${t.nombre}`);
      if (cortada) assert.ok(!pasa(r, t.linea, true), `${nombre}: cruza a pie ${t.nombre}, cortado`);
      assert.ok(coste(r) >= coste(antes) - .01);
      assert.equal(red.tramoEn(medio(t.linea)).clave, t.clave, "marcado, se puede volver a elegir");
    }
    red.marcar([]);
    assert.deepEqual(resumen(red.calcular(o, d)), resumen(antes));
  }
});

test("a un portal de una calle cortada se llega andando", () => {
  const t = red.tramoEn([2.1744, 41.4036]) ?? red.tramoEn([2.161, 41.391]);
  const portal = medio(t.linea);
  red.marcar([{ clave: t.clave, cortada: true }]);
  try {
    const r = red.calcular(SITIOS["Pl. Catalunya"], portal);
    comprobar(r, "calle cortada");
    assert.ok(!pasa(r, t.linea, false));
  } finally { red.marcar([]); }
});

test("avisa de las marcas que ya no existen y no elige nada en el mar", () => {
  assert.deepEqual(red.marcar([{ clave: "1|2|3", cortada: true }]), ["1|2|3"]);
  red.marcar([]);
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

test("corregir el sentido o abrir una calle cambia por dónde se pasa, y al quitarlo todo vuelve a ser igual", () => {
  const unica = red.aristas.findIndex((a) => a.ida && !a.vuelta && a.m > 60 && red.vias[a.via][1]);
  const cerrada = red.aristas.findIndex((a) => !a.ida && !a.vuelta && a.pie && a.m > 60 && red.vias[a.via][1]);
  const clave = (a) => `${red.vias[a.via][0]}|${red.osm[a.u]}|${red.osm[a.v]}`;
  for (const [i, arreglo, ida, vuelta] of [[unica, "vuelta", 0, 1], [unica, "doble", 1, 1], [cerrada, "ida", 1, 0], [cerrada, "doble", 1, 1]]) {
    const a = red.aristas[i], antes = [a.ida, a.vuelta];
    assert.deepEqual(red.marcar([{ clave: clave(a), arreglo }]), []);
    assert.deepEqual([a.ida > 0, a.vuelta > 0], [ida > 0, vuelta > 0]);
    assert.equal(red.rueda[a.u].includes(2 * i), ida > 0);
    assert.equal(red.rueda[a.v].includes(2 * i + 1), vuelta > 0);
    red.marcar([]);
    assert.deepEqual([a.ida, a.vuelta], antes);
  }
  const a = red.aristas[unica];
  assert.deepEqual(red.marcar([{ clave: clave(a), arreglo: "ida" }]), [clave(a)], "el mapa ya lo trae así");
  red.marcar([]);
});

test("se puede señalar una calle excluida, pero no estorba a las permitidas", () => {
  const clave = (a) => `${red.vias[a.via][0]}|${red.osm[a.u]}|${red.osm[a.v]}`;
  const lonLat = red.aristas.filter((a) => a.m > 80 && red.vias[a.via][1]);
  const muestra = (cumple) => lonLat.filter(cumple).filter((_, i) => i % 40 === 0).slice(0, 25);
  const elegido = (a) => {
    const i = a.pts.length >> 1, [p, q] = [a.pts[i - 1], a.pts[i]], x = (p[0] + q[0]) / 2, y = (p[1] + q[1]) / 2;
    return red.tramoEn([x / (111320 * Math.cos(41.4 * Math.PI / 180)) + 2.15, y / 111132 + 41.4]);
  };
  for (const a of muestra((a) => a.ida || a.vuelta)) assert.ok(elegido(a).ida || elegido(a).vuelta);
  const cerradas = muestra((a) => !a.ida && !a.vuelta && a.pie), halladas = cerradas.filter((a) => elegido(a)?.clave === clave(a));
  assert.ok(halladas.length > cerradas.length / 4, `${halladas.length} de ${cerradas.length}`);
  for (const a of halladas) assert.deepEqual([elegido(a).ida, elegido(a).vuelta], [false, false]);
});
