// Cálculo de la ruta más rápida en patinete por vías permitidas, con trozos cortos a pie.
// Funciona igual en el navegador y en Node (tests).

export const AJUSTES = {
  piePorSegundo: 4 / 3.6, // empujando el patinete
  pieMax: 150,            // m seguidos a pie en mitad de la ruta
  extremos: [150, 300, 600, 1200, 2500], // m a pie al salir o llegar: solo se amplía si no hay ruta
  bajarse: 20, giro: 3, mediaVuelta: 10, // s
  subida: 4,              // s que «cuesta» cada metro subido al elegir camino, por la batería; no se suman al tiempo
  motor: 500, masa: 110, rodadura: .015, // W en la rueda y kg en total: lo que frena una cuesta fuerte
  peaje: 0,               // s que «cuesta» además cada metro a pie al elegir camino; tampoco se suman al tiempo
  semaforo: 10,           // s de espera en cada semáforo
  lejos: 300,             // m: más allá, el punto se considera fuera de la red
  tope: 25,               // km/h que alcanza el patinete
  peatonales: true,       // si se puede circular por las calles peatonales
};
// Qué se prefiere al elegir camino. La recomendada mira el tiempo y, un poco, la batería.
export const ESTILOS = { recomendada: { subida: 4, peaje: 0 }, rapida: { subida: 0, peaje: 0 }, llana: { subida: 20, peaje: 1.5 }, sinpie: { subida: 4, peaje: 3 } };
const SIN_LIMITE = 20; // km/h en las calles que solo abre el usuario: no consta su límite, como en correcciones.py
const LON0 = 2.15, LAT0 = 41.4, KX = 111320 * Math.cos(LAT0 * Math.PI / 180), KY = 111132;
const aXY = ([lon, lat]) => [(lon - LON0) * KX, (lat - LAT0) * KY];
const aLonLat = ([x, y]) => [x / KX + LON0, y / KY + LAT0];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

class Monticulo {
  a = [];
  meter(e) {
    const a = this.a;
    let i = a.push(e) - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].f <= e.f) break;
      a[i] = a[p]; i = p;
    }
    a[i] = e;
  }
  sacar() {
    const a = this.a, r = a[0], e = a.pop();
    if (a.length) {
      let i = 0;
      for (;;) {
        let h = 2 * i + 1;
        if (h >= a.length) break;
        if (h + 1 < a.length && a[h + 1].f < a[h].f) h++;
        if (a[h].f >= e.f) break;
        a[i] = a[h]; i = h;
      }
      a[i] = e;
    }
    return r;
  }
}

export class Red {
  constructor(datos, ajustes = {}) {
    this.k = { ...AJUSTES, ...ajustes };
    this.vias = datos.vias;
    this.fecha = datos.fecha; // del mapa de OpenStreetMap
    this.osm = datos.osm; // id de OSM de cada nodo
    this.marcadas = new Map(); // arista marcada por el usuario -> sus velocidades originales
    this.xy = [];
    for (let i = 0; i < datos.nodos.length; i += 2) this.xy.push(aXY([datos.nodos[i] / 1e6, datos.nodos[i + 1] / 1e6]));
    // Sentidos (2·arista, +1 si es de vuelta) que parten de cada nodo, rodando y a pie.
    this.rueda = this.xy.map(() => []);
    this.anda = this.xy.map(() => []);
    this.entra = new Set(); // nodos a los que se puede llegar rodando
    // Copia compacta por sentido de lo que la búsqueda consulta sin parar; sobra sitio para salidas y llegadas.
    const hueco = 2 * datos.aristas.length + 4000;
    this.fin = new Int32Array(hueco);       // nodo al que llega
    this.seg = new Float64Array(hueco);     // segundos rodando, semáforos incluidos
    this.largo = new Float64Array(hueco);   // metros
    this.sube = new Float64Array(hueco);    // metros de subida
    this.aristas = [];
    for (const [u, v, ida, vuelta, pie, m, sem, via, g, sube = 0, baja = 0] of datos.aristas) {
      let lon = datos.nodos[2 * u], lat = datos.nodos[2 * u + 1];
      const pts = [this.xy[u]];
      for (let i = 0; i < g.length; i += 2) pts.push(aXY([(lon += g[i]) / 1e6, (lat += g[i + 1]) / 1e6]));
      pts.push(this.xy[v]);
      this.#unir({ u, v, ida, vuelta, pie, m, sem, via, pts, sube: sube / 10, baja: baja / 10 });
    }
    this.vistos = new Map();
    this.puntoDesde = Infinity; // los nodos a partir de este son salidas o llegadas, no calles
    this.puntoHasta = Infinity;
    this.giroNodo = new Map();
    this.giroVia = new Map();
    for (const [a, medio, b, esNodo, solo] of datos.giros) {
      const mapa = esNodo ? this.giroNodo : this.giroVia, clave = `${a}|${medio}`;
      if (!mapa.has(clave)) mapa.set(clave, { no: new Set(), solo: new Set() });
      mapa.get(clave)[solo ? "solo" : "no"].add(b);
    }
  }

  // Segundos rodando por un tramo a `v` km/h como mucho: en las cuestas fuertes el motor no da para tanto.
  #rodando(m, v, sube) {
    const { motor, masa, rodadura } = this.k, pendiente = m ? Math.min(.25, sube / m) : 0;
    return m / Math.min(v / 3.6, motor / (masa * 9.81 * (rodadura + pendiente)));
  }
  // Segundos por un sentido, con sus semáforos; Infinity si no se circula. La red trae `sem` a 10 s por semáforo.
  #segundos(d) {
    const a = this.aristas[d >> 1], v = this.velocidad(d);
    return v ? this.#rodando(a.m, Math.min(v, this.k.tope), this.sube[d]) + a.sem * (this.k.semaforo / 10) : Infinity;
  }
  // Cambia lo que se espera en cada semáforo, sin tocar los tramos marcados. La búsqueda sigue siendo exacta:
  // la distancia que la guía no cuenta semáforos.
  cambiarSemaforo(segundos) {
    this.k.semaforo = segundos;
    for (let d = 0; d < 2 * this.aristas.length; d++) this.seg[d] = this.#segundos(d);
  }
  // Lo que ha elegido el usuario: metros a pie en mitad de la ruta, si usa calles peatonales y la velocidad del patinete.
  // Al salir y al llegar se anda más si hace falta, para no dejar un portal sin acceso.
  ajustar({ pie, peatonales, velocidad }) {
    Object.assign(this.k, { pieMax: pie, extremos: [...(pie < 150 ? [50] : []), ...AJUSTES.extremos], peatonales, tope: velocidad });
    this.vistos.clear();
    this.entra.clear();
    for (const l of this.rueda) l.length = 0;
    for (let d = 0; d < 2 * this.aristas.length; d++) {
      this.seg[d] = this.#segundos(d);
      if (this.velocidad(d)) { this.rueda[this.desde(d)].push(d); this.entra.add(this.fin[d]); }
    }
  }
  cambiarEstilo(nombre) { Object.assign(this.k, ESTILOS[nombre]); }
  #unir(a) {
    const i = this.aristas.push(a) - 1;
    for (const [d, de, a_, sube = 0] of [[2 * i, a.u, a.v, a.sube], [2 * i + 1, a.v, a.u, a.baja]]) {
      this.fin[d] = a_;
      this.largo[d] = a.m;
      this.sube[d] = sube;
      this.seg[d] = this.#segundos(d);
      if (this.velocidad(d)) { this.rueda[de].push(d); this.entra.add(a_); }
      if (a.pie) this.anda[de].push(d);
    }
  }
  desde(d) { const a = this.aristas[d >> 1]; return d & 1 ? a.v : a.u; }
  // km/h permitidos en un sentido; 0 si no se circula.
  velocidad(d) {
    const a = this.aristas[d >> 1];
    return !this.k.peatonales && this.vias[a.via]?.[2] === "peatonal" ? 0 : d & 1 ? a.vuelta : a.ida;
  }
  puntos(d) { const p = this.aristas[d >> 1].pts; return d & 1 ? p.slice().reverse() : p; }

  // Rumbo al salir (o al llegar) de un tramo, medido en unos 8 m para no depender de un vértice suelto.
  #rumbo(d, final) {
    const a = this.aristas[d >> 1], reves = d & 1, clave = (final ? 2 : 0) + reves;
    a.rumbos ??= [];
    if (a.rumbos[clave] !== undefined) return a.rumbos[clave];
    const p = a.pts, desdeFin = Boolean(reves) !== final, n = p.length - 1;
    const q = (i) => p[desdeFin ? n - i : i];
    let i = 1;
    while (i < n && dist(q(0), q(i)) < 8) i++;
    const s = final ? -1 : 1;
    return a.rumbos[clave] = Math.atan2(s * (q(i)[1] - q(0)[1]), s * (q(i)[0] - q(0)[0]));
  }
  #angulo(a, b) {
    const g = Math.abs(this.#rumbo(b, false) - this.#rumbo(a, true)) * 180 / Math.PI;
    return g > 180 ? 360 - g : g;
  }

  // Tramos más cercanos a un punto: el mejor para ir a pie y hasta tres por los que se puede circular.
  #cercanos(p) {
    const clave = p.join();
    if (!this.vistos.has(clave)) {
      if (this.vistos.size > 200) this.vistos.clear();
      this.vistos.set(clave, this.#buscarCercanos(p));
    }
    return this.vistos.get(clave);
  }
  #buscarCercanos(p) {
    const hallados = [];
    let pie = null;
    this.aristas.forEach((a, i) => {
      const rueda = this.velocidad(2 * i) || this.velocidad(2 * i + 1);
      let mejor = null, antes = 0;
      for (let k = 1; k < a.pts.length; k++) {
        const s = a.pts[k - 1], t = a.pts[k], dx = t[0] - s[0], dy = t[1] - s[1], l2 = dx * dx + dy * dy;
        const f = l2 ? Math.max(0, Math.min(1, ((p[0] - s[0]) * dx + (p[1] - s[1]) * dy) / l2)) : 0;
        const q = [s[0] + f * dx, s[1] + f * dy], d = dist(p, q), l = Math.sqrt(l2);
        if (d < this.k.lejos && (!mejor || d < mejor.d)) mejor = { i, d, q, k, s: antes + f * l };
        antes += l;
      }
      if (!mejor) return;
      mejor.f = antes ? mejor.s / antes : 0;
      if (a.pie && (!pie || mejor.d < pie.d)) pie = mejor;
      if (rueda) hallados.push(mejor);
    });
    hallados.sort((a, b) => a.d - b.d);
    const minimo = Math.min(pie?.d ?? Infinity, hallados[0]?.d ?? Infinity);
    const res = hallados.filter((h) => h.d <= minimo + 15).slice(0, 3);
    if (pie && !res.some((h) => h.i === pie.i)) res.push(pie);
    return res;
  }

  // Inserta los puntos de salida y llegada en la red. Devuelve sus nodos y cómo deshacerlo.
  #insertar(puntos) {
    const nNodos = this.xy.length, nAristas = this.aristas.length, tocados = new Map();
    const tocar = (n) => { if (n < nNodos && !tocados.has(n)) tocados.set(n, [this.rueda[n].length, this.anda[n].length]); };
    const nodo = (p) => { this.rueda.push([]); this.anda.push([]); return this.xy.push(p) - 1; };
    const cortes = new Map();
    const cercanos = puntos.map((p) => this.#cercanos(p));
    const ids = puntos.map(nodo);
    this.puntoDesde = nNodos;
    this.puntoHasta = nNodos + puntos.length;
    cercanos.forEach((lista, i) => lista.forEach((c) => {
      const n = nodo(c.q);
      this.#unir({ u: ids[i], v: n, ida: 0, vuelta: 0, pie: 1, m: c.d, sem: 0, via: -1, pts: [puntos[i], c.q] });
      if (!cortes.has(c.i)) cortes.set(c.i, []);
      cortes.get(c.i).push({ ...c, n });
    }));
    // Mismo portal o el de al lado: se va andando directamente, sin salir hasta la calle y volver.
    puntos.forEach((p, i) => puntos.slice(0, i).forEach((q, j) => {
      const m = dist(p, q);
      if (m < 30 && cercanos[i].length && cercanos[j].length) this.#unir({ u: ids[j], v: ids[i], ida: 0, vuelta: 0, pie: 1, m, sem: 0, via: -1, pts: [q, p] });
    }));
    for (const [i, lista] of cortes) {
      const a = this.aristas[i];
      tocar(a.u); tocar(a.v);
      lista.sort((x, y) => x.f - y.f);
      let previo = { n: a.u, k: 1, f: 0, q: a.pts[0] };
      for (const c of [...lista, { n: a.v, k: a.pts.length - 1, f: 1, q: a.pts.at(-1) }]) {
        const f = c.f - previo.f;
        this.#unir({ ...a, rumbos: undefined, u: previo.n, v: c.n, m: a.m * f, sem: a.sem * f, sube: a.sube * f, baja: a.baja * f,
          pts: [previo.q, ...a.pts.slice(previo.k, c.k), c.q] });
        previo = c;
      }
    }
    return { ids, deshacer: () => {
      this.puntoDesde = this.puntoHasta = Infinity;
      for (let n = nNodos; n < this.xy.length; n++) this.entra.delete(n);
      this.xy.length = this.rueda.length = this.anda.length = nNodos;
      this.aristas.length = nAristas;
      for (const [n, [r, p]] of tocados) { this.rueda[n].length = r; this.anda[n].length = p; }
    } };
  }

  #esPunto(n) { return n >= this.puntoDesde && n < this.puntoHasta; }

  // Distancias a pie desde un nodo hasta `max` metros: nodo -> { m, d: sentido por el que se llega }.
  #andando(origen, max) {
    const res = new Map(), cola = new Monticulo();
    cola.meter({ f: 0, n: origen, d: -1 });
    while (cola.a.length) {
      const { f, n, d } = cola.sacar();
      if (res.has(n)) continue;
      res.set(n, { m: f, d });
      if (n !== origen && this.#esPunto(n)) continue; // no se atraviesa un portal para acortar
      for (const s of this.anda[n]) {
        const m = f + this.largo[s];
        if (m <= max && !res.has(this.fin[s])) cola.meter({ f: m, n: this.fin[s], d: s });
      }
    }
    return res;
  }

  // Segundos que añade pasar del tramo `e.d` al `d`; Infinity si el giro no está permitido.
  #maniobra(e, d) {
    const via = this.aristas[e.d >> 1].via, otra = this.aristas[d >> 1].via, n = this.desde(d);
    const g = this.#angulo(e.d, d), vuelta = g > 150;
    if (vuelta && via === otra) {
      const salida = this.rueda[n].some((s) => !(this.aristas[s >> 1].via === via && this.#angulo(e.d, s) > 150));
      if (salida) return Infinity; // media vuelta solo al final de una calle sin salida
    }
    const vetado = (r) => r && ((r.no.has(otra) && (otra !== via || vuelta)) || (r.solo.size > 0 && !r.solo.has(otra)));
    if (vetado(this.giroNodo.get(`${via}|${n}`))) return Infinity;
    if (this.giroVia.size && otra !== via) {
      let p = e;
      while (p && p.t === "rueda" && this.aristas[p.d >> 1].via === via) p = p.p;
      if (p?.t === "rueda" && vetado(this.giroVia.get(`${this.aristas[p.d >> 1].via}|${via}`))) return Infinity;
    }
    return vuelta ? this.k.mediaVuelta : g > 45 ? this.k.giro : 0;
  }

  // Mejor camino de O a cada destino, ampliando lo que se anda en los extremos solo si hace falta.
  #caminos(O, destinos) {
    const res = destinos.map(() => null);
    let faltan = destinos.map((_, k) => k), visto = null;
    for (const max of this.k.extremos) {
      const r = this.#buscar(O, faltan.map((k) => destinos[k]), max, visto);
      r.res.forEach((x, i) => { res[faltan[i]] = x; });
      visto = r.visto ?? visto;
      faltan = faltan.filter((k) => !res[k]);
      if (!faltan.length) break;
    }
    return res;
  }

  // Nodos a los que se llega rodando si además se puede salir por `salidas`. Solo explora lo que no estaba
  // visto, y sin mirar giros prohibidos: puede sobrar algún nodo, nunca faltar.
  #ampliar({ mejor, nodos }, salidas) {
    const res = new Set(nodos), hechos = new Set(), cola = [...salidas];
    while (cola.length) {
      const d = cola.pop(), n = this.fin[d];
      if (mejor[d] < Infinity || hechos.has(d)) continue;
      hechos.add(d);
      if (res.has(n) && !nodos.has(n)) continue;
      res.add(n);
      for (const m of this.#andando(n, this.k.pieMax).keys()) cola.push(...this.rueda[m]);
    }
    return res;
  }

  // Un intento con hasta `max` metros a pie en los extremos; null en los destinos sin camino.
  // `visto`: { mejor, nodos } de un intento anterior que recorrió todo lo alcanzable sin encontrarlos.
  #buscar(O, destinos, max, visto) {
    // `c` es lo que cuesta el camino (segundos más la batería de las subidas y el peaje de andar); `alto`, los metros subidos, y `s`, solo los segundos.
    const { piePorSegundo: vp, pieMax, bajarse, subida, peaje } = this.k, porMetro = 1 / vp + peaje;
    const ini = this.#andando(O, max), fines = destinos.map((D) => this.#andando(D, max));
    // Sin calles por las que circular al alcance de la salida o la llegada, no hace falta buscar.
    const directo = destinos.map((D) => ini.has(D));
    const salidas = [...ini.keys()].flatMap((n) => this.rueda[n]), sale = salidas.length > 0;
    const accesibles = visto ? this.#ampliar(visto, salidas) : this.entra;
    const llega = fines.map((fin) => [...fin.keys()].some((n) => accesibles.has(n)));
    const viables = destinos.map((_, k) => directo[k] || (sale && llega[k]));
    const llegadas = new Map();
    fines.forEach((fin, k) => { for (const [n, { m }] of fin) llegadas.has(n) ? llegadas.get(n).push([k, m]) : llegadas.set(n, [[k, m]]); });
    const res = destinos.map(() => null);
    let quedan = viables.filter(Boolean).length;
    if (!quedan) return { res };
    const mejor = new Float64Array(2 * this.aristas.length).fill(Infinity), pies = new Map(), cola = new Monticulo();
    // Con un solo destino se busca hacia él; con varios, en todas direcciones.
    const meta = destinos.length === 1 ? this.xy[destinos[0]] : null;
    const h = (n) => meta ? dist(this.xy[n], meta) / (25 / 3.6) : 0;
    const terminar = (e, k, m) => { if (!res[k]) { const c = (e?.c ?? 0) + m * porMetro; cola.meter({ t: "fin", c, f: c, n: e?.n ?? O, p: e, k, alto: e?.alto ?? 0, s: (e?.s ?? 0) + m / vp }); } };
    const rodar = (e, d, giro) => {
      const s = giro + this.seg[d], c = e.c + s + subida * this.sube[d];
      if (c < mejor[d]) { const n = this.fin[d]; mejor[d] = c; cola.meter({ t: "rueda", c, f: c + h(n), n, d, p: e, alto: e.alto + this.sube[d], s: e.s + s }); }
    };
    const andar = (e, n, c, m, d, s) => {
      const lista = pies.get(n) ?? [];
      if (lista.some((l) => l.c <= c && l.m <= m)) return;
      pies.set(n, [...lista.filter((l) => l.c < c || l.m < m), { c, m }]);
      cola.meter({ t: "pie", c, f: c + h(n), n, m, d, p: e, alto: e.alto + (d < 0 ? 0 : this.sube[d]), s: e.s + s });
    };
    for (const [n, { m }] of ini) cola.meter({ t: "inicio", c: m * porMetro, f: m * porMetro + h(n), n, alto: 0, s: m / vp });
    destinos.forEach((D, k) => { if (directo[k]) terminar(null, k, ini.get(D).m); });
    while (cola.a.length) {
      const e = cola.sacar();
      if (e.t === "fin") {
        if (res[e.k]) continue;
        res[e.k] = { e, ini, fin: fines[e.k] };
        if (!--quedan) break;
        continue;
      }
      if (e.t === "rueda") {
        if (e.c > mejor[e.d]) continue;
        for (const [k, m] of llegadas.get(e.n) ?? []) terminar(e, k, m);
        for (const d of this.rueda[e.n]) rodar(e, d, this.#maniobra(e, d));
        andar(e, e.n, e.c + bajarse, 0, -1, bajarse);
      } else {
        // Bajarse y subirse sin andar no sirve para esquivar un giro prohibido.
        if (e.m !== 0) for (const d of this.rueda[e.n]) rodar(e, d, 0);
        if (e.t === "pie") for (const d of this.anda[e.n]) {
          const m = this.largo[d], n = this.fin[d];
          if (e.m + m <= pieMax && !this.#esPunto(n) && !this.aristas[d >> 1].cortada) andar(e, n, e.c + m * porMetro + subida * this.sube[d], e.m + m, d, m / vp); // empujar cuesta arriba tampoco sale gratis
        }
      }
    }
    if (!quedan) return { res };
    const nodos = new Set();
    mejor.forEach((c, d) => { if (c < Infinity) nodos.add(this.fin[d]); });
    return { res, visto: { mejor, nodos } };
  }

  // --- Tramos marcados por el usuario ---
  // La clave usa ids de OSM para que siga valiendo al regenerar la red.
  #clave(a) { return `${this.vias[a.via][0]}|${this.osm[a.u]}|${this.osm[a.v]}`; }

  // Tramo entre cruces más cercano, a menos de 30 m; null si no hay. Tienen preferencia los que ya se usan o están marcados;
  // los demás (calles excluidas y aceras) solo salen si se señala justo ahí, y antes los que tienen nombre.
  tramoEn(punto) {
    const p = aXY(punto);
    let mejor = null;
    this.aristas.forEach((a, i) => {
      const estorbo = a.ida || a.vuelta || this.marcadas.has(i) ? 0 : this.vias[a.via]?.[1] ? 15 : 25;
      for (let k = 1; k < a.pts.length; k++) {
        const s = a.pts[k - 1], dx = a.pts[k][0] - s[0], dy = a.pts[k][1] - s[1], l2 = dx * dx + dy * dy;
        const f = l2 ? Math.max(0, Math.min(1, ((p[0] - s[0]) * dx + (p[1] - s[1]) * dy) / l2)) : 0;
        const d = dist(p, [s[0] + f * dx, s[1] + f * dy]) + estorbo;
        if (d < 30 && (!mejor || d < mejor.d)) mejor = { d, a, i };
      }
    });
    if (!mejor) return null;
    const { a, i } = mejor, [, nombre, tipo] = this.vias[a.via], { ida, vuelta } = this.marcadas.get(i) ?? a;
    return { clave: this.#clave(a), nombre, tipo, metros: a.m, linea: a.pts.map(aLonLat), ida: Boolean(ida), vuelta: Boolean(vuelta) };
  }

  // Aplica exactamente estas marcas: { clave, cortada, arreglo }. `arreglo` dice por dónde se puede circular según el dibujo:
  // "no" (o nada), "ida", "vuelta" o "doble". Por los cortados tampoco se pasa a pie en mitad de la ruta, pero sí al salir o
  // llegar, para no dejar un portal sin acceso. Devuelve las claves que ya no existen o que el mapa ya trae así.
  marcar(marcas) {
    const poner = (i, ida, vuelta, cortada) => {
      const a = this.aristas[i];
      Object.assign(a, { ida, vuelta, cortada });
      for (const [d, n] of [[2 * i, a.u], [2 * i + 1, a.v]]) {
        this.seg[d] = this.#segundos(d);
        this.rueda[n] = this.rueda[n].filter((x) => x !== d);
        if (this.velocidad(d)) { this.rueda[n].push(d); this.entra.add(this.fin[d]); }
      }
    };
    for (const [i, v] of this.marcadas) poner(i, v.ida, v.vuelta, false);
    this.marcadas.clear();
    this.vistos.clear();
    const buscadas = new Map(marcas.map((m) => [m.clave, m]));
    if (buscadas.size) this.aristas.forEach((a, i) => {
      const clave = this.#clave(a), m = buscadas.get(clave);
      if (!m) return;
      const { arreglo = "no" } = m, v = Math.max(a.ida, a.vuelta) || SIN_LIMITE;
      const ida = arreglo === "ida" || arreglo === "doble" ? v : 0, vuelta = arreglo === "vuelta" || arreglo === "doble" ? v : 0;
      if (!ida === !a.ida && !vuelta === !a.vuelta) return;
      this.marcadas.set(i, { ida: a.ida, vuelta: a.vuelta, clave });
      poner(i, ida, vuelta, Boolean(m.cortada));
    });
    const halladas = new Set([...this.marcadas.values()].map((v) => v.clave));
    return marcas.filter((m) => !halladas.has(m.clave)).map((m) => m.clave);
  }

  // ¿Hay calles de la red cerca de este punto?
  cubre(punto) { return this.#cercanos(aXY(punto)).length > 0; }

  // Segundos desde un origen a cada destino; Infinity si no hay ruta. Coincide con calcular().
  segundos(origen, destinos) { return this.costes(origen, destinos).map((x) => x.s); }

  // Lo mismo con { s: segundos, c: coste, alto: metros subidos }: el coste añade lo que penaliza el estilo y sirve para elegir el orden.
  costes(origen, destinos) {
    const { ids: [O, ...D], deshacer } = this.#insertar([origen, ...destinos].map(aXY));
    try {
      return this.#caminos(O, D).map((r) => r ? { s: r.e.s, c: r.e.c, alto: r.e.alto } : { s: Infinity, c: Infinity, alto: 0 });
    } finally {
      deshacer();
    }
  }

  // Ruta entre dos puntos [lon, lat]. Lanza un Error con un mensaje para el usuario si no es posible.
  calcular(origen, destino) {
    const { ids: [O, D], deshacer } = this.#insertar([aXY(origen), aXY(destino)]);
    try {
      if (!this.anda[O].length) throw new Error("El origen está fuera de la zona cubierta (Barcelona y municipios vecinos).");
      if (!this.anda[D].length) throw new Error("El destino está fuera de la zona cubierta (Barcelona y municipios vecinos).");
      const [r] = this.#caminos(O, [D]);
      if (!r) throw new Error("No hay ninguna ruta legal, ni siquiera andando los últimos 2,5 km.");
      return this.#montar(r, D);
    } finally {
      deshacer();
    }
  }

  #montar({ e, ini, fin }, D) {
    const { piePorSegundo: vp } = this.k;
    const pasos = []; // [sentido, a pie]
    // Cadena de `#andando` hasta el nodo de partida, en orden de alejarse.
    const cadena = (mapa, n) => {
      const r = [];
      for (let d = mapa.get(n).d; d >= 0; d = mapa.get(n).d) { r.push(d); n = this.desde(d); }
      return r.reverse();
    };
    if (!e.p) pasos.push(...cadena(ini, D).map((d) => [d, true]));
    else {
      const medio = [];
      let q = e.p;
      for (; q.t !== "inicio"; q = q.p) if (q.d >= 0) medio.push([q.d, q.t === "pie"]);
      pasos.push(...cadena(ini, q.n).map((d) => [d, true]), ...medio.reverse(),
        ...cadena(fin, e.n).reverse().map((d) => [d ^ 1, true]));
    }
    const tramos = [];
    for (const [d, pie] of pasos) {
      const a = this.aristas[d >> 1];
      if (a.m < .5) continue; // restos de proyectar el punto sobre la calle
      const [osm, nombre, tipo] = this.vias[a.via] ?? [0, "", "pie"], v = pie ? 0 : this.velocidad(d);
      const s = pie ? a.m / vp : this.seg[d], semaforos = pie ? 0 : a.sem / 10, linea = this.puntos(d).map(aLonLat);
      const t = tramos.at(-1);
      const calle = pie ? "" : nombre;
      if (t && t.pie === pie && t.nombre === calle && t.tipo === (pie ? "pie" : tipo) && t.v === v) {
        t.cruces.push(t.linea.length - 1); t.m += a.m; t.s += s; t.semaforos += semaforos; t.linea.push(...linea.slice(1)); t.osm.push(osm);
      } else tramos.push({ pie, nombre: calle, tipo: pie ? "pie" : tipo, v, m: a.m, s, semaforos, linea, cruces: [], osm: [osm] });
    }
    // Dos puntos en el mismo portal: una etapa sin recorrido, pero que se puede seguir igual.
    if (!tramos.length) tramos.push({ pie: true, nombre: "", tipo: "pie", v: 0, m: 0, s: 0, semaforos: 0, linea: [0, 1].map(() => aLonLat(this.xy[D])), cruces: [], osm: [] });
    const suma = (l, c) => l.reduce((n, t) => n + t[c], 0), aPie = tramos.filter((t) => t.pie);
    return {
      tramos, metros: suma(tramos, "m"), segundos: e.s, subida: e.alto, metrosPie: suma(aPie, "m"),
      piePrincipio: tramos[0]?.pie ? tramos[0].m : 0,
      pieFinal: tramos.length > 1 && tramos.at(-1).pie ? tramos.at(-1).m : 0,
      sentidos: pasos.map(([d, pie]) => ({ via: this.aristas[d >> 1].via, pie, v: this.velocidad(d), pts: this.puntos(d).map(aLonLat) })),
    };
  }
}
