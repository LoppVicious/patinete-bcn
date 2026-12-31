// Rutas sobre la red real, comprobadas contra las etiquetas crudas de OSM (no contra las del grafo).
import assert from "node:assert/strict";
import fs from "node:fs";
import { Red } from "../web/ruta.js";
import { SITIOS } from "./barrios.js";

const leer = (r) => JSON.parse(fs.readFileSync(new URL(r, import.meta.url)));
export const red = new Red(leer("../web/datos/red.json"));
const osm = leer("../datos/osm.json").elements;
const vias = new Map(), nodos = new Map(), prohibidos = new Map();
for (const e of osm) {
  if (e.type === "way") vias.set(e.id, e);
  else if (e.type === "node") nodos.set(e.id, [e.lon, e.lat]);
}
// Calles que OSM da de más de 30 y el Ayuntamiento o el AMB no: test_grafo.py las contrasta con los mapas oficiales.
const avisos = leer("../web/datos/avisos.json");
const municipales = new Set([...avisos.municipal, ...avisos.amb_contradice].map(([id]) => id));
const clave = ([lon, lat]) => `${lon.toFixed(5)},${lat.toFixed(5)}`;
for (const r of osm) if (r.type === "relation" && /^no_/.test(r.tags?.restriction ?? "")) {
  const de = (rol) => r.members.filter((m) => m.role === rol);
  const [via] = de("via");
  if (via?.type === "node" && nodos.has(via.ref)) for (const a of de("from")) for (const b of de("to"))
    if (a.ref !== b.ref) prohibidos.set(`${a.ref}|${clave(nodos.get(via.ref))}|${b.ref}`, r.id);
}
const corregidas = new Set(Object.keys(leer("../generador/correcciones.json")).map((k) => Number(k.split("|")[0])));
export const metros = (a, b) => Math.hypot((a[0] - b[0]) * 83500, (a[1] - b[1]) * 111132);

// Metros recorridos a lo largo de la vía hasta el punto más próximo a p.
function avance(via, p) {
  const pts = via.nodes.map((n) => nodos.get(n));
  let mejor = Infinity, donde = 0, suma = 0;
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]], l = metros(a, b);
    const dx = (b[0] - a[0]) * 83500, dy = (b[1] - a[1]) * 111132;
    const f = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * 83500 * dx + (p[1] - a[1]) * 111132 * dy) / (l * l))) : 0;
    const d = metros(p, [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])]);
    if (d < mejor) { mejor = d; donde = suma + f * l; }
    suma += l;
  }
  return donde;
}

export function comprobar(r, nombre) {
  r.tramos.forEach((t, i) => {
    if (t.pie && i > 0 && i < r.tramos.length - 1) assert.ok(t.m <= 150.5, `${nombre}: ${t.m} m a pie seguidos`);
  });
  let previo = null;
  for (const s of r.sentidos) {
    if (s.pie) { previo = null; continue; }
    const id = red.vias[s.via][0], via = vias.get(id), t = via.tags, aviso = `${nombre}: way ${id}`;
    assert.ok(s.v > 0 && s.v <= 25, aviso);
    assert.ok(!/^(motorway|trunk|steps|busway)/.test(t.highway), aviso);
    const paraBicis = t.highway === "cycleway" && ["yes", "designated"].includes(t.bicycle);
    assert.ok((paraBicis || !["no", "private"].includes(t.access)) && t.bicycle !== "no" || corregidas.has(id), aviso);
    if (corregidas.has(id)) { previo = id; continue; } // manda el dueño de la app
    const carril = Object.entries(t).some(([k, v]) => k.startsWith("cycleway") && /lane|track/.test(v));
    if (!carril) {
      assert.ok(!(parseInt(t.maxspeed) > 30) || municipales.has(id), aviso);
      const [desde, hasta] = [avance(via, s.pts[0]), avance(via, s.pts.at(-1))];
      const cerrada = via.nodes[0] === via.nodes.at(-1);
      if (!cerrada && Math.abs(hasta - desde) > 2) {
        if (t.oneway === "yes") assert.ok(hasta > desde, `${aviso} en sentido contrario`);
        if (t.oneway === "-1") assert.ok(hasta < desde, `${aviso} en sentido contrario`);
      }
    }
    if (previo && previo !== id) {
      const giro = prohibidos.get(`${previo}|${clave(s.pts[0])}|${id}`);
      assert.equal(giro, undefined, `${nombre}: giro prohibido ${giro}`);
    }
    previo = id;
  }
}

// Cada archivo usa su semilla y Node los ejecuta en paralelo: entre los tres son 150 rutas.
export function probarAlAzar(semilla) {
  let hechas = 0;
  const azar = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;
  const n = red.xy.length, base = leer("../web/datos/red.json").nodos;
  for (let i = 0; i < 50; i++) {
    const [a, b] = [0, 0].map(() => { const k = Math.floor(azar() * n); return [base[2 * k] / 1e6, base[2 * k + 1] / 1e6]; });
    let r;
    try { r = red.calcular(a, b); } catch (e) { assert.match(e.message, /ruta legal/); continue; }
    comprobar(r, `${a} → ${b}`);
    hechas++;
  }
  assert.ok(hechas >= 46, `solo ${hechas} con ruta`);
}

// Los tiempos de una salida a muchos destinos deben ser los de cada ruta suelta. Repartido en varios archivos.
const PUNTOS = ["Pl. Catalunya", "Sagrada Família", "El Carmel", "Zona Franca", "Gòtic (Sant Jaume)", "Vallcarca"].map((n) => SITIOS[n]);
PUNTOS.push([2.1187, 41.4225]); // Tibidabo: solo se llega andando más de 150 m
export function probarTiempos(salidas) {
  for (const i of salidas) {
    const destinos = PUNTOS.toSpliced(i, 1);
    red.segundos(PUNTOS[i], destinos).forEach((s, k) => {
      const suelta = red.calcular(PUNTOS[i], destinos[k]).segundos;
      assert.ok(Math.abs(s - suelta) < .01, `${i} → ${k}: ${s} y ${suelta}`);
    });
  }
}
