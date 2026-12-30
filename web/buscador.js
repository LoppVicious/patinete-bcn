// Direcciones de Barcelona: CartoCiudad (IGN) para portales y Photon (OSM) para lugares.
const CAJA = "2.05,41.31,2.23,41.47";

async function pedir(url, señal) {
  const r = await fetch(url, { signal: señal });
  if (!r.ok) throw new Error(r.status);
  return r.json();
}
const bonito = (s) => s.toLowerCase().replaceAll('"', "'").replace(/(^|[\s(·'-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());

async function portales(texto, señal) {
  const q = /barcelona/i.test(texto) ? texto : `${texto}, Barcelona`;
  const l = await pedir(`https://www.cartociudad.es/geocoder/api/geocoder/candidates?limit=6&q=${encodeURIComponent(q)}`, señal);
  return l.filter((c) => c.muniCode === "08019" && c.lat && c.type === "portal")
    .map((c) => ({ nombre: bonito(c.address.split(",")[0]), detalle: c.postalCode ?? "", punto: [c.lng, c.lat] }));
}
async function lugares(texto, señal) {
  const l = await pedir(`https://photon.komoot.io/api/?limit=5&bbox=${CAJA}&q=${encodeURIComponent(texto)}`, señal);
  return l.features.filter((f) => f.properties.city === "Barcelona").map(({ properties: p, geometry }) => {
    const calle = [p.street, p.housenumber].filter(Boolean).join(" ");
    return { nombre: p.name ?? calle, detalle: [p.name && calle, p.district].filter(Boolean).join(", "), punto: geometry.coordinates };
  }).filter((x) => x.nombre);
}

export async function buscar(texto, señal) {
  const res = await Promise.allSettled([portales(texto, señal), lugares(texto, señal)]);
  señal.throwIfAborted();
  if (res.every((r) => r.status === "rejected")) throw new Error("El buscador no responde. Puedes tocar el punto en el mapa.");
  const [a, b] = res.map((r) => r.value ?? []);
  // Con número se busca un portal; sin él, un lugar o una calle.
  return (/\d/.test(texto) ? [...a, ...b] : [...b, ...a]).slice(0, 7);
}
