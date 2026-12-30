// Comercios y servicios de OpenStreetMap, guardados con la app: se buscan aquí mismo, sin enviar nada y sin conexión.
import { distancia } from "./seguir.js";

export const llano = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replaceAll("’", "'").trim();
const trocear = (s) => llano(s).match(/[\p{L}\d]+/gu) ?? [];
// "restaurantes", "restaurante" y "restaurant" son lo mismo; "bar" y "bares", también.
const raiz = (p) => p.length > 3 ? p.replace(/(es|s|e)$/, "") : p;
const VACIAS = new Set("de del la las el els los les l d i y a en un una mi cerca cercano cercana aqui tienda tiendas".split(" "));

export class Lugares {
  constructor({ tipos, municipios, lugares }, nombres) {
    const claves = tipos.map((t) => new Set(trocear(t.join(" ")).filter((p) => !VACIAS.has(p)).map(raiz)));
    const munis = municipios.map((m) => new Set(trocear(nombres(m))));
    this.lista = lugares.map(([nombre, tipo, muni, lon, lat, calle, extra]) => ({
      nombre, tipo: tipos[tipo][0], ine: municipios[muni], calle, punto: [lon / 1e5, lat / 1e5],
      // Con y sin apóstrofo: "McDonald's" también es "mcdonalds".
      junto: [...new Set([trocear(nombre), trocear(nombre.replace(/['’]/g, ""))].map((x) => x.join(" ")))].join(" "), claves: claves[tipo], extra: new Set(trocear(extra).map(raiz)), muni: munis[muni],
    }));
  }

  // { tipo, lugares }: `tipo` indica que se ha pedido una clase de sitio ("farmacia") y no uno en concreto.
  // Lo más cercano a `centro`, primero. `seguro`: el nombre empieza por lo escrito o el sitio es de la clase pedida.
  // `exacto`: se llama justo así.
  buscar(texto, centro, cuantos = 15) {
    const todas = trocear(texto), utiles = todas.filter((p) => !VACIAS.has(p)), frase = todas.join(" ");
    const palabras = (utiles.length ? utiles : todas).map((p) => [p, raiz(p)]);
    if (!palabras.length) return { tipo: false, lugares: [] };
    // Las palabras cortas van enteras: "bar" no es "Barcelona".
    const patrones = palabras.map(([p]) => new RegExp(`(^| )${p}${p.length > 3 ? "" : "( |$)"}`));
    const hallados = [];
    let tipo = false;
    for (const l of this.lista) {
      let clase = 0, nombre = 0, vale = true;
      for (let i = 0; vale && i < palabras.length; i++) {
        const [p, r] = palabras[i];
        if (l.claves.has(r) || l.extra.has(r)) clase++;
        else if (patrones[i].test(l.junto)) nombre++;
        else vale = l.muni.has(p);
      }
      if (!vale || !(clase || nombre)) continue;
      const esTipo = clase > 0 && !nombre;
      tipo ||= esTipo;
      hallados.push({ l, esTipo, seguro: esTipo || `${l.junto} `.startsWith(frase), m: distancia(centro, l.punto) });
    }
    hallados.sort((a, b) => b.seguro - a.seguro || a.m - b.m);
    return { tipo, lugares: hallados.slice(0, cuantos)
      .map(({ l, seguro, m }) => ({ ...l, seguro, exacto: trocear(l.nombre).join(" ") === frase, metros: m })) };
  }
}
