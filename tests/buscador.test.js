import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buscar, direccionDe, separar } from "../web/buscador.js";

test("separa el municipio sin confundirlo con una calle", () => {
  const casos = [
    ["Carrer de Mar 20, Badalona", "carrer de mar 20", "Badalona"],
    ["just oliveras 20 hospitalet", "just oliveras 20", "L'Hospitalet de Llobregat"],
    ["Major 5, L’Hospitalet de Llobregat", "major 5", "L'Hospitalet de Llobregat"],
    ["laureà miró 100 esplugues", "laurea miro 100", "Esplugues de Llobregat"],
    ["sant ildefons 10 cornellà", "sant ildefons 10", "Cornellà de Llobregat"],
    ["pi i margall 20 san adria", "pi i margall 20", "Sant Adrià de Besòs"],
    ["Avinguda Catalunya 10b, Santa Coloma", "avinguda catalunya 10b", "Santa Coloma de Gramenet"],
    ["creu 3, sant feliu de llobregat", "creu 3", "Sant Feliu de Llobregat"],
    ["provença 300, Barcelona", "provenca 300", "Barcelona"],
    ["carrer de badalona 14", "carrer de badalona 14", undefined],
    ["carretera d'esplugues", "carretera d'esplugues", undefined],
  ];
  for (const [texto, calle, municipio] of casos) {
    const s = separar(texto);
    assert.deepEqual([s.calle, s.municipio?.nombre], [calle, municipio], texto);
  }
});

test("si falla el buscador de lugares lo dice, y las direcciones siguen saliendo", async (t) => {
  let portales = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    if (url.includes("photon") || url.includes("lugares")) throw new Error("caído");
    return { ok: true, json: async () => portales };
  });
  await assert.rejects(buscar("sagrada familia", new AbortController().signal), /no responde/);
  portales = [{ type: "portal", muniCode: "08015", address: "CALLE MAR 20, Badalona", postalCode: "08911", lng: 2.2, lat: 41.4 }];
  assert.equal((await buscar("mar 20, badalona", new AbortController().signal))[0].nombre, "Calle Mar 20, Badalona");
});

test("muestra de qué municipio es cada resultado y descarta los demás", async (t) => {
  const portal = (muniCode, address, postalCode) => ({ type: "portal", muniCode, address, postalCode, lng: 2.1, lat: 41.4 });
  t.mock.method(globalThis, "fetch", async (url) => ({ ok: true, json: async () => url.includes("lugares") ? { tipos: [], municipios: [], lugares: [] } : url.includes("photon") ? { features: [] }
    : url.includes("08901") ? [portal("08015", "CALLE MAJOR 20, Badalona", "08911"), portal("08169", "CALLE MAJOR 20, El Prat", "08820")]
    : [portal("08019", "CALLE MAJOR 20, Barcelona", "08017")] }));
  const l = await buscar("major 20", new AbortController().signal);
  assert.deepEqual(l.map((x) => x.nombre), ["Calle Major 20", "Calle Major 20, Badalona"]);
});

test("los comercios salen aunque no haya conexión; una calle con número va delante", async (t) => {
  const datos = JSON.parse(fs.readFileSync(new URL("../web/datos/lugares.json", import.meta.url)));
  let red = false, templo = false;
  const basilica = { properties: { name: "Basílica de la Sagrada Família", city: "Barcelona" }, geometry: { coordinates: [2.1744, 41.4036] } };
  t.mock.method(globalThis, "fetch", async (url) => {
    if (url.includes("lugares")) return { ok: true, json: async () => datos };
    if (!red) throw new Error("sin conexión");
    return { ok: true, json: async () => url.includes("photon") ? { features: templo ? [basilica] : [] } : [{ type: "portal", muniCode: "08019", address: "CARRER PROVENÇA 157, Barcelona", postalCode: "08036", lng: 2.156, lat: 41.391 }] };
  });
  // Otra copia del módulo: la de arriba ya tiene cargada su lista vacía.
  const { buscar: nuevo } = await import("../web/buscador.js?con-datos");
  const señal = new AbortController().signal, aqui = [2.17, 41.387];
  const f = await nuevo("farmacia", señal, aqui, true);
  assert.ok(f.length >= 10);
  assert.match(f[0].detalle, /^Farmacia · \d+ m · /);
  assert.match((await nuevo("mercadona", señal, aqui))[0].nombre, /^Mercadona/);
  assert.doesNotMatch((await nuevo("mercadona", señal, aqui))[0].detalle, / m ·| km ·/);
  await assert.rejects(nuevo("carrer inventadisimo 3", señal, aqui), /no responde/);
  red = true;
  // El templo, y no un hotel o una heladería que se llaman igual.
  templo = true;
  assert.match((await nuevo("sagrada familia", señal, aqui))[0].nombre, /^Basílica/);
  templo = false;
  // Lo que de verdad se llama así va antes que los nombres parecidos de Photon.
  basilica.properties.name = "Bar Celona";
  templo = true;
  const b = await nuevo("barkcelona", señal, aqui);
  assert.ok(b.filter((x) => x.nombre === "Barkcelona" && /^Mascotas/.test(x.detalle)).length >= 2);
  assert.match(b[0].nombre + b[1].nombre, /^BarkcelonaBarkcelona$/);
  assert.ok(b.findIndex((x) => x.nombre === "Bar Celona") >= 2);
  templo = false;
  assert.match((await nuevo("carrer provença 157", señal, aqui))[0].nombre, /Provença 157/);
});

test("un punto del mapa toma la calle y el número más próximos", async (t) => {
  const portal = { muniCode: "08015", tip_via: "CALLE", address: "JAUME SOLA", portalNumber: 4, lng: 2.24435, lat: 41.44995 };
  const casa = (housenumber, lon) => ({ properties: { housenumber, street: "Carrer de Jaume Solà", city: "Badalona" }, geometry: { coordinates: [lon, 41.45] } });
  let carto = portal, photon = { features: [casa("6", 2.2445), casa("4", 2.2444)] };
  t.mock.method(globalThis, "fetch", async (url) => {
    const r = url.includes("photon") ? photon : carto;
    if (!r) throw new Error("caído");
    return { ok: true, json: async () => r };
  });
  const aqui = [2.2444, 41.45];
  assert.equal(await direccionDe(aqui), "C/ Jaume Solà 4, Badalona");
  photon = null;
  assert.equal(await direccionDe(aqui), "C/ Jaume Sola 4, Badalona");
  assert.equal(await direccionDe([2.2454, 41.45]), "C/ Jaume Sola 4, Badalona");
  assert.equal(await direccionDe([2.26, 41.45]), null);
  carto = null;
  assert.equal(await direccionDe(aqui), null);
});
