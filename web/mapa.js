const TIPOS = {
  bici: ["Carril bici, 25 km/h", "#0b57d0", true],
  bici_acera: ["Carril bici en acera o sin dato, 10 km/h", "#00a3c4", true],
  calle30: ["Calle 30, 25 km/h", "#16803c", true],
  calle20: ["Calle de 20 o 10 km/h", "#84b51e", true],
  peatonal: ["Peatonal o motor restringido, 10 km/h", "#e07b00", true],
  excluido: ["Excluido", "#c2185b", false],
};
const AVISOS = {
  conflicto: "Excluidos por contradicción",
  sin_limite: "Excluidos por límite desconocido",
  sentido: "Sentido recortado por el Ayuntamiento",
  sin_confirmar: "Límite 30 solo en OSM",
  municipal: "Límite 30 solo en el Ayuntamiento",
  deducido: "Límite deducido por norma",
  aislado: "Permitidos pero no conectados",
};
const $ = (id) => document.getElementById(id);
const km = (n) => `${Math.round(n)} km`;
if (matchMedia("(max-width: 600px)").matches) $("panel").open = false;

const mapa = new maplibregl.Map({
  container: "mapa", style: "https://tiles.openfreemap.org/styles/positron",
  center: [2.166, 41.395], zoom: 12.5, minZoom: 10,
  attributionControl: { customAttribution: "© OpenStreetMap · Ajuntament de Barcelona (CC BY 4.0)" },
});
mapa.addControl(new maplibregl.NavigationControl({ showCompass: false }));

function filtrar() {
  const tipos = [...document.querySelectorAll("#tipos input:checked")].map((e) => e.value);
  const aviso = $("aviso").value;
  // Al elegir un aviso se ven todos sus tramos, también los excluidos.
  const base = aviso ? ["in", aviso, ["get", "a"]] : ["in", ["get", "t"], ["literal", tipos]];
  mapa.setFilter("tramos", base);
  mapa.setFilter("toque", base);
  mapa.setFilter("flechas", ["all", base, ["!=", ["get", "s"], 0], ["!=", ["get", "t"], "excluido"]]);
  document.querySelectorAll("#tipos input").forEach((e) => { e.disabled = !!aviso; });
}

function ficha(p, lugar) {
  const caja = document.createElement("div");
  const poner = (etiqueta, texto) => Object.assign(caja.appendChild(document.createElement(etiqueta)), { textContent: texto });
  poner("strong", p.n || "Vía sin nombre");
  const permitido = p.t !== "excluido";
  poner("p", permitido ? `Permitido a ${p.v} km/h, ${p.s ? "sentido único" : "doble sentido"}` : "Excluido");
  poner("p", p.m);
  for (const a of p.a.split(" ")) if (AVISOS[a]) poner("p", `Revisar: ${AVISOS[a].toLowerCase()}`).className = "nota";
  const enlace = (texto, url) => Object.assign(poner("a", texto), { href: url, target: "_blank", rel: "noopener" });
  enlace("Ver la calle", `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lugar.lat},${lugar.lng}`);
  enlace("Ver en OSM", `https://www.openstreetmap.org/way/${p.id}`);
  return caja;
}

function flecha() {
  const c = Object.assign(document.createElement("canvas"), { width: 32, height: 32 }), g = c.getContext("2d");
  g.lineWidth = 9; g.strokeStyle = "#fff"; g.lineJoin = g.lineCap = "round";
  g.beginPath(); g.moveTo(9, 6); g.lineTo(23, 16); g.lineTo(9, 26); g.stroke();
  g.lineWidth = 4; g.strokeStyle = "#1c2430"; g.stroke();
  return g.getImageData(0, 0, 32, 32);
}

async function leer(ruta) {
  const r = await fetch(ruta);
  if (!r.ok) throw new Error(`${ruta}: ${r.status}`);
  return r.json();
}

async function iniciar() {
  const [datos, resumen] = await Promise.all([
    leer("datos/mapa.geojson"), leer("datos/resumen.json"), new Promise((ok) => mapa.once("load", ok))]);
  for (const [tipo, [texto, color, visible]] of Object.entries(TIPOS)) {
    const fila = $("tipos").appendChild(document.createElement("label"));
    const casilla = Object.assign(document.createElement("input"), { type: "checkbox", value: tipo, checked: visible });
    const muestra = document.createElement("i");
    muestra.style.background = color;
    fila.append(casilla, muestra, texto, Object.assign(document.createElement("output"), { textContent: km(resumen.km[tipo]) }));
  }
  for (const [clave, texto] of Object.entries(AVISOS)) {
    const n = datos.features.filter((f) => f.properties.a.split(" ").includes(clave)).length;
    $("aviso").add(new Option(`${texto} (${n})`, clave));
  }
  mapa.addSource("tramos", { type: "geojson", data: datos });
  mapa.addImage("flecha", flecha(), { pixelRatio: 2 });
  const linea = (id, paint) => mapa.addLayer({ id, type: "line", source: "tramos", layout: { "line-cap": "round" }, paint });
  linea("tramos", {
    "line-color": ["match", ["get", "t"], ...Object.entries(TIPOS).flatMap(([k, v]) => [k, v[1]]), "#888"],
    "line-width": ["interpolate", ["linear"], ["zoom"], 11, 1, 14, 2.5, 18, 8],
  });
  linea("toque", { "line-width": 22, "line-opacity": 0 });
  mapa.addLayer({ id: "flechas", type: "symbol", source: "tramos", minzoom: 14.5, layout: {
    "symbol-placement": "line", "symbol-spacing": 70, "icon-image": "flecha", "icon-size": 0.8,
    "icon-rotate": ["case", ["==", ["get", "s"], -1], 180, 0], "icon-rotation-alignment": "map",
    "icon-allow-overlap": true } });
  mapa.on("click", "toque", (e) => new maplibregl.Popup({ maxWidth: "290px" })
    .setLngLat(e.lngLat).setDOMContent(ficha(e.features[0].properties, e.lngLat)).addTo(mapa));
  $("tipos").onchange = $("aviso").onchange = filtrar;
  filtrar();
  $("estado").textContent = `OSM del ${resumen.fechas.osm.slice(0, 10)}. Datos municipales: ${resumen.fechas.calles30.replace("_", ", ")}.`;
}
iniciar().catch((e) => { console.error(e); $("estado").textContent = "No se han podido cargar los tramos. Recarga la página."; });
