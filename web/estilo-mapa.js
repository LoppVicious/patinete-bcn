// Mapa base de OpenFreeMap aclarado: calles en gris suave, parques y agua, y sin locales ni escudos de carretera.
import "./zona.js";
const BASE = "https://tiles.openfreemap.org/styles/bright";
const TIERRA = "#f5f5f3", CALLE = "#dde3e9", PRINCIPAL = "#cbd5df", RAPIDA = "#b3c1d1";
const COLOR = [ // primera coincidencia con el id de la capa
  [/^background$|pier/, TIERRA],
  [/^water/, "#a5dcee"],
  [/park|wood|grass|cemetery/, "#cdebd3"],
  [/sand/, "#f7eed3"],
  [/hospital/, "#fbe6e4"],
  [/^building/, "#ecedec"],
  [/^highway-area/, "#eceff1"],
  [/^(tunnel|highway|bridge)-(motorway|trunk)/, RAPIDA],
  [/^(tunnel|highway|bridge)-(link|primary|secondary|tertiary)/, PRINCIPAL],
  [/^(tunnel|highway|bridge)-(minor|service)/, CALLE],
  [/^(tunnel|highway|bridge)-path$/, "#e3e6e8"],
  [/railway|cablecar/, "#dcdfe2"],
];
const FUERA = /^landuse-(residential|suburb|commercial|industrial|school|railway)|casing|hatching|^boundary|^poi_r|shield|dash$|^road_oneway_opposite/;

function aclarar(capa) {
  if (FUERA.test(capa.id)) return [];
  const paint = { ...capa.paint };
  if (capa.type === "symbol") {
    if (paint["text-color"]) {
      Object.assign(paint, { "text-color": /^water/.test(capa.id) ? "#3f8ba3" : /^label/.test(capa.id) ? "#3c4043" : "#5f6b7a",
        "text-halo-color": "#ffffffe6", "text-halo-width": 1.4, "text-halo-blur": 0 });
    }
    if (/^road_oneway/.test(capa.id)) paint["icon-opacity"] = 0.45;
  } else {
    const color = COLOR.find(([id]) => id.test(capa.id))?.[1];
    if (color) {
      paint[`${capa.type}-color`] = color;
      if (capa.type === "fill") Object.assign(paint, { "fill-opacity": 1, "fill-outline-color": color });
      if (/^building|^background$/.test(capa.id)) { delete paint["fill-outline-color"]; delete paint["fill-opacity"]; }
      delete paint[`${capa.type}-pattern`];
      // En el original las calles pequeñas no aparecen hasta acercarse mucho.
      if (/^(highway|bridge)-minor$/.test(capa.id)) paint["line-width"] = ["interpolate", ["exponential", 1.3], ["zoom"], 11.5, 0.3, 13, 1.1, 14, 2.4, 20, 13];
    }
  }
  return [{ ...capa, paint }];
}

// Sin conexión con el mapa base, un fondo liso: la ruta, las paradas y las indicaciones siguen funcionando.
export async function estiloMapa() {
  try {
    const estilo = await (await fetch(BASE, { signal: AbortSignal.timeout(6000) })).json();
    return { ...estilo, layers: estilo.layers.flatMap(aclarar) };
  } catch {
    return { version: 8, sources: {}, layers: [{ id: "background", type: "background", paint: { "background-color": TIERRA } }] };
  }
}

// --- Mapa sin conexión ---
export async function mapaGuardado() {
  return Boolean(await (await caches.open(MAPA_BASE.CACHE)).match(MAPA_BASE.COMPLETO));
}
// Guarda el mapa de toda la zona. Si se corta, al repetir solo baja lo que falte. `avance` recibe de 0 a 1.
export async function guardarMapa(avance) {
  const cache = await caches.open(MAPA_BASE.CACHE), leer = async (url) => (await fetch(url)).json();
  const estilo = await leer(BASE), { url } = estilo.sources.openmaptiles, mapa = await leer(url);
  const letras = [...new Set(estilo.layers.flatMap((c) => c.layout?.["text-font"] ?? []))]
    .flatMap((f) => ["0-255", "256-511", "8192-8447"].map((r) => estilo.glyphs.replace("{fontstack}", f).replace("{range}", r)));
  const dibujos = ["", "@2x"].flatMap((d) => [`${estilo.sprite}${d}.json`, `${estilo.sprite}${d}.png`]);
  const pendientes = [BASE, url, ...letras, ...dibujos, ...MAPA_BASE.piezas(mapa.tiles[0])], total = pendientes.length;
  let hechas = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let u; (u = pendientes.shift());) {
      const pieza = MAPA_BASE.pieza(new URL(u).href), ya = await cache.match(pieza.clave);
      if (ya?.headers.get("X-Version") !== pieza.version) await MAPA_BASE.guardar(cache, pieza, await fetch(u));
      avance(++hechas / total);
    }
  }));
  await cache.put(MAPA_BASE.COMPLETO, new Response(""));
  navigator.storage?.persist?.().catch(() => { /* el navegador decide */ });
}
