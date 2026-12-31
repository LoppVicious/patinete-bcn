// Guarda la app y la red de calles para abrirla sin conexión. VERSION y ARCHIVOS los escribe generador/empaquetar.py.
// No se llama version.js, como al principio: las versiones antiguas lo tienen en caché y no podrían actualizarse.
importScripts("huellas.js", "zona.js");
const CACHE = `patinete-${VERSION}`;

// Recién publicada, la web puede servir unos minutos archivos de dos versiones: si alguno no es el que toca,
// la instalación falla entera, se sigue con la anterior y se vuelve a intentar al abrir la app.
async function descargar(cache, archivo, huella) {
  // Lo que no ha cambiado se copia de la versión anterior, para no gastar datos.
  const vieja = await caches.match(archivo);
  if (vieja?.headers.get("X-Huella") === huella) return cache.put(archivo, vieja);
  const r = await fetch(`${archivo}?v=${huella.slice(0, 12)}`, { cache: "no-store" });
  const datos = await r.arrayBuffer();
  const suya = [...new Uint8Array(await crypto.subtle.digest("SHA-256", datos))].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (!r.ok || suya !== huella) throw new Error(`${archivo} no es de la versión ${VERSION}`);
  await cache.put(archivo, new Response(datos, { headers: { "Content-Type": r.headers.get("Content-Type"), "X-Huella": huella } }));
}
// La versión nueva releva a la anterior en cuanto está completa. La página abierta ya lo tiene todo cargado y sigue igual
// hasta que se recarga: así basta con recargar, sin tener que cerrar todas las pestañas.
self.addEventListener("install", (e) => e.waitUntil(
  caches.open(CACHE).then((c) => Promise.all(Object.entries(ARCHIVOS).map(([a, h]) => descargar(c, a, h)))).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((l) => Promise.all(l.filter((k) => k.startsWith("patinete-") && k !== CACHE).map((k) => caches.delete(k))))));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method === "GET" && e.request.url.startsWith(MAPA_BASE.SERVIDOR)) return e.respondWith(mapaBase(e));
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  const pedido = url.pathname.endsWith("/") ? "index.html" : e.request;
  e.respondWith(caches.open(CACHE).then((c) => c.match(pedido, { ignoreSearch: true })).then((r) => r ?? fetch(e.request)));
});

// Mapa de fondo: primero lo guardado, que sale al instante aunque haya mala cobertura, y se renueva por detrás si hay otro más nuevo.
async function mapaBase(e) {
  const pieza = MAPA_BASE.pieza(e.request.url);
  if (!pieza) return fetch(e.request);
  const cache = await caches.open(MAPA_BASE.CACHE), guardada = await cache.match(pieza.clave);
  const bajar = async () => {
    const r = await fetch(e.request);
    if (r.ok) e.waitUntil(MAPA_BASE.guardar(cache, pieza, r.clone()).catch(() => { /* sin sitio */ }));
    return r;
  };
  if (!guardada) return bajar();
  // El estilo y la lista de piezas no llevan versión: se renuevan siempre.
  if (pieza.version !== guardada.headers.get("X-Version") || /\/(styles\/\w+|planet)$/.test(pieza.clave)) e.waitUntil(bajar().catch(() => { /* sin conexión */ }));
  return guardada;
}
