import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { Lugares } from "../web/lugares.js";
import { distancia } from "../web/seguir.js";

const datos = JSON.parse(fs.readFileSync(new URL("../web/datos/lugares.json", import.meta.url)));
const lugares = new Lugares(datos, (m) => ({ "08019": "Barcelona", "08015": "Badalona", "08101": "L'Hospitalet de Llobregat" })[m] ?? "otro");
const CENTRO = [2.17, 41.387];
const busca = (t, c = CENTRO) => lugares.buscar(t, c);

test("por clase de sitio: solo de esa clase y del más cercano al más lejano", () => {
  for (const [texto, tipo] of [["farmacia", /Farmacia/], ["Farmacias", /Farmacia/], ["bar", /Bar|Pub/], ["supermercados", /Supermercado/],
    ["restaurante chino", /Restaurante|Comida/], ["peluquería", /Peluquería/], ["ferreteria", /Ferretería|Bricolaje/], ["tienda de ropa", /Ropa|ropa/],
    ["farmacia cerca de mi", /Farmacia/], ["gasolinera", /Gasolinera/]]) {
    const r = busca(texto);
    assert.ok(r.tipo && r.lugares.length >= 10, texto);
    for (const l of r.lugares) assert.ok(tipo.test(l.tipo) || l.junto.startsWith(texto.toLowerCase()), `${texto}: ${l.nombre}, ${l.tipo}`);
    r.lugares.reduce((a, l) => { assert.ok(l.metros >= a, texto); return l.metros; }, 0);
    assert.ok(r.lugares[0].metros < 1200, texto);
  }
});

test("por nombre, y con el municipio detrás", () => {
  const r = busca("mercadona");
  assert.ok(!r.tipo && r.lugares.length >= 10);
  for (const l of r.lugares) assert.match(l.nombre, /mercadona/i);
  for (const l of [...busca("mercadona badalona").lugares, ...busca("farmacia badalona").lugares]) assert.equal(l.ine, "08015", l.nombre);
  for (const t of ["mcdonald's", "mcdonalds", "McDonald’s"]) assert.ok(busca(t).lugares.filter((l) => /^mcdonald/i.test(l.nombre)).length > 5, t);
  assert.equal(busca("xyzzy").lugares.length, 0);
  assert.equal(busca("de la").lugares.every((l) => /\bde\b/i.test(l.nombre)), true);
});

test("responde al instante y todos los sitios caen en la zona", () => {
  const t = performance.now();
  for (let i = 0; i < 10; i++) busca("restaurante italiano");
  assert.ok((performance.now() - t) / 10 < 150);
  assert.ok(lugares.lista.length > 20000);
  for (const l of lugares.lista) assert.ok(distancia(CENTRO, l.punto) < 20000 && l.nombre && l.tipo, l.nombre);
});
