// Qué se guarda del mapa de fondo para verlo sin conexión. Lo usan la página y el service worker, por eso no exporta nada.
self.MAPA_BASE = (() => {
  const SERVIDOR = "https://tiles.openfreemap.org/", CACHE = "mapa-base";
  const OESTE = 2.0, SUR = 41.29, ESTE = 2.3, NORTE = 41.52, ZOOMS = [10, 11, 12, 13, 14]; // más cerca se amplían las de 14
  const x = (lon, z) => Math.floor((lon + 180) / 360 * 2 ** z);
  const y = (lat, z) => Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** z);
  const dentro = (z, i, j) => ZOOMS.includes(z) && i >= x(OESTE, z) && i <= x(ESTE, z) && j >= y(NORTE, z) && j <= y(SUR, z);

  // La dirección de cada pieza lleva la fecha del mapa, que cambia cada semana: se guarda sin ella para encontrarla después.
  // null si no interesa guardarla.
  function pieza(url) {
    const t = url.match(/\/planet\/([^/]+)\/(\d+)\/(\d+)\/(\d+)\.pbf/);
    if (!t) return { clave: url.split("?")[0], version: "" };
    return dentro(...t.slice(2).map(Number)) ? { clave: `${SERVIDOR}pieza/${t[2]}/${t[3]}/${t[4]}`, version: t[1] } : null;
  }
  async function guardar(cache, { clave, version }, respuesta) {
    if (!respuesta.ok) throw new Error(`${clave}: ${respuesta.status}`);
    const tipo = respuesta.headers.get("Content-Type") ?? "";
    await cache.put(clave, new Response(await respuesta.arrayBuffer(), { headers: { "Content-Type": tipo, "X-Version": version } }));
  }
  function piezas(plantilla) {
    return ZOOMS.flatMap((z) => {
      const lista = [];
      for (let i = x(OESTE, z); i <= x(ESTE, z); i++) for (let j = y(NORTE, z); j <= y(SUR, z); j++) {
        lista.push(plantilla.replace("{z}", z).replace("{x}", i).replace("{y}", j));
      }
      return lista;
    });
  }
  return { SERVIDOR, CACHE, COMPLETO: `${SERVIDOR}completo`, pieza, guardar, piezas };
})();
