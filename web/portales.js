// Calles y números guardados con la app, para buscar direcciones sin conexión. Los genera generador/portales.py.
import { llano } from "./lugares.js";
import { distancia } from "./seguir.js";

// Sin letras dobles: "Rosello", "Rosselló", "paral.lel" y "Paral·lel" se escriben de muchas maneras.
const trocear = (s) => llano(s).replace(/l[·.]l/g, "l").replace(/(\p{L})\1/gu, "$1").match(/[\p{L}\d]+/gu) ?? [];
const VACIAS = new Set("de del dels de la les los las el els l d i y a en s c".split(" "));
// Cómo se puede escribir cada tipo de vía. Solo sirve para desempatar: quien busca "calle Balmes" y quien busca "Balmes" quieren lo mismo.
const TIPOS = [["carrer", "calle", "cl"], ["avinguda", "avenida", "av", "avda"], ["passeig", "paseo", "pg", "pso"], ["placa", "plaza", "pl"],
  ["passatge", "pasaje", "ptge"], ["carretera", "ctra"], ["cami", "camino"]].map((t) => t.flatMap(trocear));
const tipoDe = (p) => TIPOS.find((t) => t.includes(p))?.[0];
// "arago" y "aragon", "balm" y "balmes".
const casa = (escrita, real) => real === escrita || (escrita.length > 2 && real.startsWith(escrita)) || (real.length > 4 && escrita.startsWith(real));

export class Portales {
  constructor({ municipios, calles }) {
    this.calles = calles.map(([nombre, muni, plano]) => {
      const portales = []; // [número, lon, lat]
      let n = 0, x = 0, y = 0;
      for (let i = 0; i < plano.length; i += 3) portales.push([n += plano[i], (x += plano[i + 1]) / 1e5, (y += plano[i + 2]) / 1e5]);
      const palabras = trocear(nombre);
      return { nombre, ine: municipios[muni], portales, tipo: tipoDe(palabras[0]), palabras: palabras.filter((p, i) => !VACIAS.has(p) && !(i === 0 && tipoDe(p))) };
    });
  }

  // [{ nombre, ine, punto, aproximado }]: `aproximado` si la calle no tiene ese número y se da el más próximo.
  buscar(texto, ines, centro, cuantos = 6) {
    let palabras = trocear(texto).filter((p) => !/^0\d{4}$/.test(p)); // sin código postal
    const nombra = (p) => !VACIAS.has(p) && !tipoDe(p);
    // El primer número tras el nombre; "Plaça 11 de Setembre 5" es el 5.
    const i = palabras.findIndex((p, k) => /^\d{1,4}[a-z]?$/.test(p) && palabras.slice(0, k).some(nombra)), numero = i > 0 ? parseInt(palabras[i]) : null;
    if (numero) palabras = palabras.slice(0, i); // lo que va detrás es el piso y la puerta
    const tipo = palabras.length > 1 ? tipoDe(palabras[0]) : undefined;
    palabras = palabras.filter((p, k) => !VACIAS.has(p) && !(k === 0 && tipo));
    if (!palabras.length) return [];
    const halladas = [];
    for (const c of this.calles) {
      if (!ines.includes(c.ine) || !palabras.every((p) => c.palabras.some((r) => casa(p, r)))) continue;
      const exactas = palabras.filter((p) => c.palabras.includes(p)).length;
      // Sin número, el portal de en medio. Con uno que no existe, el más próximo, y mejor en la misma acera.
      const lejos = ([n]) => Math.abs(n - numero) + ((n - numero) % 2 ? 6 : 0);
      const p = numero ? c.portales.reduce((a, b) => lejos(b) < lejos(a) ? b : a) : c.portales[c.portales.length >> 1];
      halladas.push({ nombre: numero ? `${c.nombre} ${p[0]}` : c.nombre, ine: c.ine, punto: [p[1], p[2]], aproximado: Boolean(numero) && p[0] !== numero,
        // Lo que más pesa: que el nombre sea ese y no otro que lo contiene; después, que exista el número.
        peso: [c.palabras.length - exactas, numero ? Math.min(lejos(p), 40) : 0, tipo && c.tipo !== tipo ? 1 : 0, distancia(centro, [p[1], p[2]])] });
    }
    halladas.sort((a, b) => { const k = a.peso.findIndex((x, j) => x !== b.peso[j]); return k < 0 ? 0 : a.peso[k] - b.peso[k]; });
    return halladas.slice(0, cuantos).map(({ peso, ...r }) => r);
  }

  // Portal más próximo a un punto, { calle, numero, ine, punto }; null si no hay ninguno a menos de `max` metros.
  cerca([lon, lat], max = 150) {
    let mejor = null;
    for (const c of this.calles) for (const [n, x, y] of c.portales) {
      if (Math.abs(x - lon) > .003 || Math.abs(y - lat) > .003) continue;
      const m = distancia([lon, lat], [x, y]);
      if (m < max) { max = m; mejor = { calle: c.nombre, numero: n, ine: c.ine, punto: [x, y] }; }
    }
    return mejor;
  }
}
