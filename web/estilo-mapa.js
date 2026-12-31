// Mapa base de OpenFreeMap aclarado: calles en gris suave, parques y agua, y sin locales, paradas de transporte ni escudos de carretera.
import "./zona.js";
const BASE = "https://tiles.openfreemap.org/styles/bright";
const paleta = (TIERRA, CALLE, PRINCIPAL, RAPIDA, agua, verde, arena, hospital, edificio, plaza, sendero, tren, textos) => ({ TIERRA, textos, COLOR: [ // primera coincidencia con el id de la capa
  [/^background$|pier/, TIERRA],
  [/^water/, agua],
  [/park|wood|grass|cemetery/, verde],
  [/sand/, arena],
  [/hospital/, hospital],
  [/^building/, edificio],
  [/^highway-area/, plaza],
  [/^(tunnel|highway|bridge)-(motorway|trunk)/, RAPIDA],
  [/^(tunnel|highway|bridge)-(link|primary|secondary|tertiary)/, PRINCIPAL],
  [/^(tunnel|highway|bridge)-(minor|service)/, CALLE],
  [/^(tunnel|highway|bridge)-path$/, sendero],
  [/railway|cablecar/, tren],
] });
const DIA = paleta("#f5f5f3", "#dde3e9", "#cbd5df", "#b3c1d1", "#a5dcee", "#cdebd3", "#f7eed3", "#fbe6e4", "#ecedec", "#eceff1", "#e3e6e8", "#dcdfe2",
  { agua: "#3f8ba3", sitio: "#3c4043", calle: "#5f6b7a", halo: "#ffffffe6" });
const NOCHE = paleta("#1b2230", "#333d4d", "#465266", "#5a6880", "#0f2a3d", "#1d3330", "#2e2d2a", "#33272d", "#202837", "#262f3d", "#2b3443", "#323b4a",
  { agua: "#6fa9c4", sitio: "#dfe4ea", calle: "#a9b4c2", halo: "#141a25e6" });
const FUERA = /^landuse-(residential|suburb|commercial|industrial|school|railway)|casing|hatching|^boundary|^poi_|shield|dash$|^road_oneway_opposite/;

function aclarar(capa, { COLOR, textos }) {
  if (FUERA.test(capa.id)) return [];
  const paint = { ...capa.paint };
  if (capa.type === "symbol") {
    if (paint["text-color"]) {
      Object.assign(paint, { "text-color": /^water/.test(capa.id) ? textos.agua : /^label/.test(capa.id) ? textos.sitio : textos.calle,
        "text-halo-color": textos.halo, "text-halo-width": 1.4, "text-halo-blur": 0 });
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
let base = [{ id: "background", type: "background", paint: {} }]; // capas sin retocar, para cambiar entre día y noche
export async function estiloMapa(noche) {
  const colores = noche ? NOCHE : DIA;
  try {
    const estilo = await (await fetch(BASE, { signal: AbortSignal.timeout(6000) })).json();
    base = estilo.layers;
    return { ...estilo, layers: base.flatMap((c) => aclarar(c, colores)) };
  } catch {
    return { version: 8, sources: {}, layers: [{ id: "background", type: "background", paint: { "background-color": colores.TIERRA } }] };
  }
}

// Cambia los colores del mapa ya cargado, sin volver a bajarlo ni tocar la ruta.
export function vestirMapa(mapa, noche) {
  for (const capa of base) for (const { id, paint } of aclarar(capa, noche ? NOCHE : DIA)) {
    if (mapa.getLayer(id)) for (const [k, v] of Object.entries(paint)) if (/color$/.test(k)) mapa.setPaintProperty(id, k, v);
  }
}

// --- Mapa sin conexión ---
export async function mapaGuardado() {
  return Boolean(await (await caches.open(MAPA_BASE.CACHE)).match(MAPA_BASE.COMPLETO));
}
export const borrarMapa = () => caches.delete(MAPA_BASE.CACHE);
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
