import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buscar, direccionDe } from "../web/buscador.js";
import { Portales } from "../web/portales.js";
import { distancia } from "../web/seguir.js";

const datos = JSON.parse(fs.readFileSync(new URL("../web/datos/portales.json", import.meta.url)));
const portales = new Portales(datos), TODOS = datos.municipios, CENTRO = [2.17, 41.387];
const primera = (texto, ines = TODOS) => portales.buscar(texto, ines, CENTRO)[0];

test("encuentra la calle se escriba como se escriba", () => {
  for (const [texto, nombre, ine] of [
    ["balmes 120", "Carrer de Balmes 120", "08019"], ["calle aragon 300 3o 2a", "Carrer d'Aragó 300", "08019"], ["Rosello 250", "Carrer del Rosselló 250", "08019"],
    ["Paseo de Gracia 92, 08008", "Passeig de Gràcia 92", "08019"], ["paral.lel 100", "Avinguda Paral·lel 100", "08019"], ["rambla de la marina 518", "Rambla de la Marina 518", "08101"],
    ["santa eulalia 20", "Carrer de Santa Eulàlia 20", "08019"], ["gran via 600", "Gran Via de les Corts Catalanes 600", "08019"], ["c/ sants 100", "Carrer de Sants 100", "08019"]]) {
    const r = primera(texto);
    assert.deepEqual([r?.nombre, r?.ine, r?.aproximado], [nombre, ine, false], texto);
  }
  assert.equal(primera("santa eulalia 20", ["08101"]).ine, "08101");
  assert.equal(primera("calle que no existe 3"), undefined);
});

test("si no hay ese número da el más próximo y lo dice; sin número, la calle", () => {
  const r = primera("diagonal 640");
  assert.ok(r.aproximado && /^Avinguda Diagonal 6[34]\d$/.test(r.nombre), r.nombre);
  assert.deepEqual([primera("carrer de balmes").nombre, primera("carrer de balmes").aproximado], ["Carrer de Balmes", false]);
});

test("sin conexión se buscan direcciones y se sabe la de un punto, sin pedir nada fuera", async (t) => {
  const sitio = { tipos: [], municipios: [], lugares: [] };
  t.mock.method(globalThis, "fetch", async (url) => {
    if (!url.startsWith("datos/")) throw new TypeError("sin conexión");
    return { ok: true, json: async () => url.includes("portales") ? datos : sitio };
  });
  const señal = new AbortController().signal;
  for (const enLinea of [true, false]) { // con cobertura aparente pero sin respuesta, y en modo avión
    Object.defineProperty(globalThis.navigator, "onLine", { value: enLinea, configurable: true });
    const [a] = await buscar("balmes 120", señal);
    assert.equal(a.nombre, "Carrer de Balmes 120");
    assert.equal((await buscar("carrer de mar 20, badalona", señal))[0].nombre, "Carrer de Mar 20, Badalona");
    assert.match(await direccionDe(a.punto), /^C\/ Balmes 1[12]\d$/);
    assert.equal(await direccionDe([2.25, 41.36]), null);
  }
});

test("los portales caen donde toca", () => {
  const templo = portales.cerca([2.1744, 41.4036]);
  assert.ok(distancia(templo.punto, [2.1744, 41.4036]) < 100 && templo.ine === "08019");
});
