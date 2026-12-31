// Direcciones de Barcelona y alrededores: CartoCiudad (IGN) para portales y Photon (OSM) para otros lugares.
// Los comercios van con la app (lugares.js), y también los portales, para cuando no haya conexión (portales.js).
import { Lugares, llano } from "./lugares.js";
import { Portales } from "./portales.js";
import { distancia } from "./seguir.js";

const CAJA = "2.02,41.31,2.29,41.50";
const serie = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => `0${a + i}`);
// [código INE, nombre, cómo se escribe sin acentos, códigos postales]
const MUNICIPIOS = [
  ["08019", "Barcelona", "barcelona", serie(8001, 8042)],
  ["08101", "L'Hospitalet de Llobregat", "(?:l'?\\s?)?hospitalet(?: de llobregat)?", serie(8901, 8908)],
  ["08015", "Badalona", "badalona", serie(8910, 8918)],
  ["08245", "Santa Coloma de Gramenet", "(?:santa|sta\\.?) coloma(?: de gramenet)?", serie(8921, 8924)],
  ["08194", "Sant Adrià de Besòs", "sant? adria(?: de[l]? besos)?", ["08930"]],
  ["08073", "Cornellà de Llobregat", "cornella(?: de llobregat)?", ["08940"]],
  ["08077", "Esplugues de Llobregat", "esplugues(?: de llobregat)?", ["08950"]],
  ["08221", "Sant Just Desvern", "sant? just(?: desvern)?", ["08960"]],
  ["08217", "Sant Joan Despí", "sant? joan despi", ["08970"]],
  ["08211", "Sant Feliu de Llobregat", "sant? feliu(?: de llobregat)?", ["08980"]],
].map(([ine, nombre, patron, cp]) => ({ ine, nombre, cp, patron }));
const BARCELONA = MUNICIPIOS[0];

// "carrer de mar 20, badalona" -> calle y municipio. Hace falta coma o número: "carrer de badalona" es una calle.
export function separar(texto) {
  const t = llano(texto);
  for (const m of MUNICIPIOS) {
    const r = t.match(new RegExp(`^(.*(?:,|\\d[a-z]?))\\s*(?:en |a )?${m.patron}$`));
    if (r) return { calle: r[1].replace(/[,\s]+$/, ""), municipio: m };
  }
  return { calle: t, municipio: null };
}

async function pedir(url, señal) {
  // Si un servicio se cuelga, no debe retener los resultados del otro.
  const tarde = new Promise((_, mal) => setTimeout(mal, 3000, new Error("Tarda demasiado")));
  const r = await Promise.race([fetch(url, { signal: señal }), tarde]);
  if (!r.ok) throw new Error(r.status);
  return r.json();
}
const bonito = (s) => s.toLowerCase().replaceAll('"', "'").replace(/(^|[\s(·'-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
// Hay una calle Major en casi cada municipio: fuera de Barcelona el nombre siempre dice cuál es.
const situar = (nombre, m) => m === BARCELONA ? nombre : `${nombre}, ${m.nombre}`;

async function candidatos(q, municipios, señal, filtro = "") {
  const l = await pedir(`https://www.cartociudad.es/geocoder/api/geocoder/candidates?limit=6&q=${encodeURIComponent(q)}${filtro}`, señal);
  return l.filter((c) => c.lat && c.type === "portal").flatMap((c) => {
    const m = municipios.find((x) => x.ine === c.muniCode);
    return m ? [{ nombre: situar(bonito(c.address.split(/,| \(/)[0]), m), detalle: c.postalCode ?? "", punto: [c.lng, c.lat] }] : [];
  });
}
async function portales(calle, municipios, señal) {
  const l = await candidatos(calle, municipios, señal, `&cod_postal_filter=${municipios.flatMap((m) => m.cp)}`);
  // Sin ese número exacto, los más cercanos de la calle.
  return l.length || municipios.length > 1 ? l : candidatos(`${calle}, ${municipios[0].nombre}`, municipios, señal);
}
async function lugares(texto, municipio, señal) {
  const l = await pedir(`https://photon.komoot.io/api/?limit=8&bbox=${CAJA}&q=${encodeURIComponent(texto)}`, señal);
  return l.features.flatMap(({ properties: p, geometry }) => {
    const m = MUNICIPIOS.find((x) => llano(x.nombre) === llano(p.city ?? ""));
    const calle = [p.street, p.housenumber].filter(Boolean).join(" ");
    if (!m || (municipio && m !== municipio) || !(p.name || calle)) return [];
    return [{ nombre: situar(p.name ?? calle, m), detalle: [p.name && calle, p.district].filter(Boolean).join(", "), punto: geometry.coordinates }];
  });
}

// Se cargan con la primera búsqueda. Si fallan, las direcciones siguen funcionando y se reintenta en la siguiente.
let comercios;
function cargar() {
  comercios ??= fetch("datos/lugares.json").then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then((d) => new Lugares(d, (ine) => MUNICIPIOS.find((m) => m.ine === ine).nombre)).catch(() => { comercios = null; });
  return comercios;
}
// Lo mismo con los portales, que solo hacen falta si fallan los buscadores de fuera.
let guardados;
function cargarPortales() {
  guardados ??= fetch("datos/portales.json").then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then((d) => new Portales(d)).catch(() => { guardados = null; });
  return guardados;
}
const sinConexion = () => globalThis.navigator?.onLine === false;
const lejos = (m) => m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1).replace(".", ",")} km`;
const VIA = /^(carrer|calle|c\/|avinguda|avenida|av\.?|avda\.?|passeig|paseo|pg\.?|placa|plaza|pl\.?|ronda|rambla|travessera|gran via|via|cami|camino|passatge|pasaje) /;

// `cerca`: desde dónde se ordena por cercanía. `medir`: si es la salida y tiene sentido decir la distancia.
export async function buscar(texto, señal, cerca = [2.17, 41.3873], medir = false) {
  const propios = (await cargar())?.buscar(texto, cerca) ?? { tipo: false, lugares: [] };
  señal.throwIfAborted();
  const sitios = propios.lugares.map((l) => ({
    seguro: l.seguro, exacto: l.exacto, marca: `${l.nombre}|${l.tipo}`, nombre: situar(l.nombre, MUNICIPIOS.find((m) => m.ine === l.ine)), punto: l.punto,
    detalle: [l.tipo, medir && lejos(l.metros), l.calle].filter(Boolean).join(" · "),
  }));
  const mostrar = (l) => l.map(({ nombre, detalle, punto }) => ({ nombre, detalle, punto }));
  // Se pide una clase de sitio: los más cercanos, sin consultar a nadie.
  if (propios.tipo) return mostrar(sitios);
  // Lo mismo si es una cadena: varios sitios de la misma clase con idéntico nombre.
  const cadena = sitios.filter((s) => s.seguro && s.marca === sitios[0].marca);
  if (cadena.length >= 3) return mostrar([...cadena, ...sitios.filter((s) => !cadena.includes(s))]);
  const esVia = /\d/.test(texto) || VIA.test(llano(texto));
  let direcciones = [];
  try { direcciones = await buscarDirecciones(texto, señal, cerca); } catch (e) {
    if (señal.aborted || !sitios.length) throw e;
  }
  // Si muchos sitios distintos se llaman igual, es que toman el nombre de un barrio o monumento, y ese va antes.
  const iguales = sitios.filter((s) => s.exacto), exactos = iguales.length <= 2 ? iguales : [];
  const otros = sitios.filter((s) => !exactos.includes(s));
  const repetido = (d) => sitios.some((s) => llano(s.nombre) === llano(d.nombre) && distancia(s.punto, d.punto) < 200);
  direcciones = direcciones.filter((d) => !repetido(d));
  if (!esVia && sitios.some((s) => s.seguro)) {
    // Photon devuelve también nombres parecidos ("Barcelona" por "Barkcelona"): si hay un sitio que coincide, van al final.
    const palabras = llano(texto).match(/[\p{L}\d]{3,}/gu) ?? [];
    const coincide = (d) => palabras.every((p) => llano(`${d.nombre} ${d.detalle}`).includes(p));
    const parecidas = direcciones.filter((d) => !coincide(d));
    direcciones = direcciones.filter(coincide);
    return mostrar([...exactos, ...direcciones.slice(0, 2), ...otros.slice(0, 5), ...direcciones.slice(2), ...otros.slice(5), ...parecidas]).slice(0, 12);
  }
  return mostrar(esVia ? [...direcciones, ...sitios] : [...exactos, ...direcciones.slice(0, 2), ...otros.slice(0, 5), ...direcciones.slice(2), ...otros.slice(5)]).slice(0, 12);
}

async function buscarDirecciones(texto, señal, cerca) {
  const { calle, municipio } = separar(texto);
  const grupos = municipio ? [[municipio]] : [[BARCELONA], MUNICIPIOS.slice(1)];
  const propias = async (g) => ((await cargarPortales())?.buscar(calle, g.map((m) => m.ine), cerca) ?? []).map((p) => ({
    nombre: situar(p.nombre, MUNICIPIOS.find((m) => m.ine === p.ine)), detalle: p.aproximado ? "Número más próximo" : "", punto: p.punto }));
  if (sinConexion()) return propias(municipio ? [municipio] : MUNICIPIOS);
  const res = await Promise.allSettled([lugares(texto, municipio, señal), ...grupos.map((g) => portales(calle, g, señal))]);
  señal.throwIfAborted();
  // Donde CartoCiudad no conteste, los portales guardados.
  if (res.slice(1).some((r) => r.status === "rejected")) await Promise.all(grupos.map(async (g, i) => {
    if (res[i + 1].status !== "rejected") return;
    const l = await propias(g);
    if (l.length) res[i + 1] = { status: "fulfilled", value: l };
  }));
  señal.throwIfAborted();
  if (res.some((r) => r.status === "rejected") && !res.some((r) => r.value?.length)) {
    throw new Error("El buscador no responde bien. Prueba con calle, número y municipio, o toca el punto en el mapa.");
  }
  const [b, a, otros = []] = res.map((r) => r.value ?? []);
  // Sin municipio, se alternan los de Barcelona y los de fuera para que se vean ambos.
  const direcciones = Array.from({ length: Math.max(a.length, otros.length) }, (_, i) => [a[i], otros[i]]).flat().filter(Boolean);
  const todos = /\d/.test(calle) ? [...direcciones, ...b] : [...b, ...direcciones];
  return todos.filter((x, i) => todos.findIndex((y) => y.nombre === x.nombre && y.detalle === x.detalle) === i).slice(0, 8);
}

// "Carrer de la Diputació" -> "C/ Diputació": en la lista de paradas del móvil tiene que caber el número.
const ABREVIADAS = [[/^(carrer|calle)/i, "C/"], [/^(avinguda|avenida)/i, "Av."], [/^(passeig|paseo)/i, "Pg."], [/^(plaça|plaza)/i, "Pl."],
  [/^(passatge|pasaje)/i, "Ptge."], [/^carretera/i, "Ctra."]];
const abreviar = (calle) => {
  const [via, corta] = ABREVIADAS.find(([v]) => v.test(calle)) ?? [];
  return via ? calle.replace(via, corta).replace(/^(\S+) (?:(?:de |del |d['’])?(?:la |les |los |las |els |el |l['’])?)(?=\S)/i, "$1 ") : calle;
};

// Calle y número más próximos a un punto del mapa; null si no hay ninguno cerca.
export async function direccionDe([lon, lat]) {
  const guardada = async () => {
    const p = (await cargarPortales())?.cerca([lon, lat]);
    return p ? situar(`${abreviar(p.calle)} ${p.numero}`, MUNICIPIOS.find((m) => m.ine === p.ine)) : null;
  };
  if (sinConexion()) return guardada();
  const [portal, cercanos] = (await Promise.allSettled([
    pedir(`https://www.cartociudad.es/geocoder/api/geocoder/reverseGeocode?lon=${lon}&lat=${lat}`),
    pedir(`https://photon.komoot.io/reverse?lon=${lon}&lat=${lat}&limit=5&layer=house`),
  ])).map((r) => r.value);
  const casas = (cercanos?.features ?? []).map(({ properties: p, geometry }) => ({ calle: p.street, numero: p.housenumber, punto: geometry.coordinates,
    muni: MUNICIPIOS.find((m) => llano(m.nombre) === llano(p.city ?? "")) })).filter((c) => c.calle && c.numero);
  const halladas = [];
  if (portal?.address && portal.portalNumber) {
    const numero = String(portal.portalNumber), palabra = llano(portal.address).split(/[^\p{L}\d]+/u).at(-1);
    // CartoCiudad acierta más con el número y Photon escribe mejor la calle: "Carrer de València" en vez de "Calle Valencia".
    const misma = casas.find((c) => llano(c.calle).includes(palabra));
    halladas.push({ calle: misma?.calle ?? bonito(`${portal.tip_via ?? ""} ${portal.address}`.trim()), numero, punto: [portal.lng, portal.lat],
      muni: MUNICIPIOS.find((m) => m.ine === portal.muniCode) });
  }
  for (const c of [...halladas, ...casas]) {
    const m = distancia([lon, lat], c.punto);
    if (m <= 150) return situar(`${abreviar(c.calle)} ${c.numero}`, c.muni ?? BARCELONA);
  }
  return guardada();
}
