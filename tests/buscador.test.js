import test from "node:test";
import assert from "node:assert/strict";
import { buscar, separar } from "../web/buscador.js";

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
    if (url.includes("photon")) throw new Error("caído");
    return { ok: true, json: async () => portales };
  });
  await assert.rejects(buscar("sagrada familia", new AbortController().signal), /no responde/);
  portales = [{ type: "portal", muniCode: "08015", address: "CALLE MAR 20, Badalona", postalCode: "08911", lng: 2.2, lat: 41.4 }];
  assert.equal((await buscar("mar 20, badalona", new AbortController().signal))[0].nombre, "Calle Mar 20, Badalona");
});

test("muestra de qué municipio es cada resultado y descarta los demás", async (t) => {
  const portal = (muniCode, address, postalCode) => ({ type: "portal", muniCode, address, postalCode, lng: 2.1, lat: 41.4 });
  t.mock.method(globalThis, "fetch", async (url) => ({ ok: true, json: async () => url.includes("photon") ? { features: [] }
    : url.includes("08901") ? [portal("08015", "CALLE MAJOR 20, Badalona", "08911"), portal("08169", "CALLE MAJOR 20, El Prat", "08820")]
    : [portal("08019", "CALLE MAJOR 20, Barcelona", "08017")] }));
  const l = await buscar("major 20", new AbortController().signal);
  assert.deepEqual(l.map((x) => x.nombre), ["Calle Major 20", "Calle Major 20, Badalona"]);
});
