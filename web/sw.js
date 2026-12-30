// Guarda la app y la red de calles para abrirla sin conexión. VERSION y ARCHIVOS los escribe generador/empaquetar.py.
importScripts("version.js");
const CACHE = `patinete-${VERSION}`;

self.addEventListener("install", (e) => e.waitUntil(
  caches.open(CACHE).then((c) => c.addAll(ARCHIVOS.map((a) => new Request(a, { cache: "reload" }))))));
// La versión nueva entra al volver a abrir la app o al tocar «Actualizar», nunca por su cuenta a mitad de un reparto.
self.addEventListener("message", (e) => { if (e.data === "actualizar") self.skipWaiting(); });
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((l) => Promise.all(l.filter((k) => k.startsWith("patinete-") && k !== CACHE).map((k) => caches.delete(k))))));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  const pedido = url.pathname.endsWith("/") ? "index.html" : e.request;
  e.respondWith(caches.open(CACHE).then((c) => c.match(pedido, { ignoreSearch: true })).then((r) => r ?? fetch(e.request)));
});
