// Orden de paradas que minimiza el tiempo total (Held-Karp: óptimo exacto, válido con sentidos únicos).
export const MAX_PARADAS = 15;

// t[i][j]: segundos de i a j; el 0 es la salida. Devuelve los índices de las paradas en orden.
export function ordenar(t, volver = false) {
  const n = t.length - 1, total = 1 << n;
  const coste = new Float64Array(total * n).fill(Infinity), previo = new Int8Array(total * n).fill(-1);
  for (let j = 0; j < n; j++) coste[(1 << j) * n + j] = t[0][j + 1];
  for (let s = 1; s < total; s++) for (let j = 0; j < n; j++) {
    const c = coste[s * n + j];
    if (c === Infinity) continue;
    for (let k = 0; k < n; k++) {
      if (s & (1 << k)) continue;
      const i = (s | (1 << k)) * n + k, d = c + t[j + 1][k + 1];
      if (d < coste[i]) { coste[i] = d; previo[i] = j; }
    }
  }
  let s = total - 1, ultimo = -1, mejor = Infinity;
  for (let j = 0; j < n; j++) {
    const c = coste[s * n + j] + (volver ? t[j + 1][0] : 0);
    if (c < mejor) { mejor = c; ultimo = j; }
  }
  if (ultimo < 0) return null;
  const orden = [];
  for (let j = ultimo; j >= 0;) {
    orden.push(j + 1);
    const p = previo[s * n + j];
    s ^= 1 << j;
    j = p;
  }
  return { orden: orden.reverse(), segundos: mejor };
}

export function duracion(t, orden, volver = false) {
  const camino = [0, ...orden, ...(volver ? [0] : [])];
  return camino.slice(1).reduce((n, j, i) => n + t[camino[i]][j], 0);
}

// Orden óptimo y ruta de cada etapa. `lugares`: [salida, ...paradas], cada uno { nombre, punto }.
// Con `fijo` se respeta el orden recibido y `ahorro` dice cuánto se ganaría con el óptimo:
// segundos `s`, metros de subida `alto` y el conjunto de los dos, `c`.
// `tiempos` guarda lo ya calculado entre dos puntos, para que añadir una parada no repita el resto.
// `avanzar(hechos, total)` se espera tras cada salida; si devuelve false, se abandona y devuelve null.
export async function planificar(red, lugares, volver, tiempos, avanzar, fijo = false) {
  const fuera = lugares.find((l) => !red.cubre(l.punto));
  if (fuera) throw new Error(`«${fuera.nombre}» está fuera de la zona cubierta (Barcelona y municipios vecinos).`);
  const n = lugares.length - 1;
  let orden = [1], ahorro = { s: 0, alto: 0, c: 0 };
  if (n > 1) {
    const clave = (i, j) => `${lugares[i].punto}|${lugares[j].punto}`;
    for (let i = 0; i <= n; i++) {
      const faltan = lugares.map((_, j) => j).filter((j) => j !== i && (j || volver) && !tiempos.has(clave(i, j)));
      if (faltan.length) red.costes(lugares[i].punto, faltan.map((j) => lugares[j].punto))
        .forEach((x, k) => tiempos.set(clave(i, faltan[k]), x));
      if (!await avanzar(i + 1, n + 1)) return null;
    }
    const tabla = (que) => lugares.map((_, i) => lugares.map((_, j) => i === j ? 0 : tiempos.get(clave(i, j))?.[que] ?? Infinity));
    const mejor = ordenar(tabla("c"), volver);
    if (!mejor) throw new Error("No hay ninguna ruta legal que pase por todas las paradas.");
    const recibido = lugares.slice(1).map((_, i) => i + 1);
    orden = fijo ? recibido : mejor.orden;
    for (const que in ahorro) ahorro[que] = duracion(tabla(que), recibido, volver) - duracion(tabla(que), mejor.orden, volver);
  }
  const camino = [0, ...orden, ...(volver ? [0] : [])];
  const etapas = camino.slice(1).map((j, i) => {
    const { sentidos, ...ruta } = red.calcular(lugares[camino[i]].punto, lugares[j].punto);
    return { hasta: j, ...ruta };
  });
  return { etapas, ahorro };
}

// Rutas entre las que elegir: { estilo, etapas, segundos, subida, pie }. `planes`: { estilo: etapas }. La recomendada y las que de verdad
// ganan algo en lo suyo; dos iguales no salen dos veces. La que está en uso, `actual`, sale siempre.
export function alternativas(planes, actual) {
  const suma = (l, c) => l.reduce((n, e) => n + e[c], 0);
  const medir = ([estilo, etapas]) => ({ estilo, etapas, segundos: suma(etapas, "segundos"), subida: suma(etapas, "subida"), pie: suma(etapas, "metrosPie") });
  const todas = Object.entries(planes).map(medir), base = todas.find((x) => x.estilo === "recomendada");
  const mejora = { rapida: (x) => base.segundos - x.segundos >= Math.max(30, .02 * base.segundos), llana: (x) => base.subida - x.subida >= Math.max(8, .15 * base.subida),
    sinpie: (x) => base.pie - x.pie >= Math.max(20, .15 * base.pie) };
  const iguales = (a, b) => Math.abs(a.segundos - b.segundos) < 5 && Math.abs(a.subida - b.subida) < 1 && Math.abs(a.pie - b.pie) < 5;
  const res = [];
  for (const x of [base, ...["rapida", "llana", "sinpie"].map((e) => todas.find((y) => y.estilo === e))]) {
    if (!x) continue;
    if (x.estilo === actual || x === base || (mejora[x.estilo](x) && !res.some((y) => iguales(x, y)))) res.push(x);
  }
  return res;
}
