// Sitúa las posiciones del GPS sobre una etapa: avance, próxima indicación, desvío y llegada. Sin mapa ni pantalla.
const KX = 111320 * Math.cos(41.4 * Math.PI / 180), KY = 111132;
export const distancia = (a, b) => Math.hypot((a[0] - b[0]) * KX, (a[1] - b[1]) * KY);
export const rumbo = (a, b) => (Math.atan2((b[0] - a[0]) * KX, (b[1] - a[1]) * KY) * 180 / Math.PI + 360) % 360;
const entre = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];

export const IMPRECISO = 60; // m: con peor precisión no se decide nada
const SEGUIDAS = 40; // m: a 25 km/h, menos de 6 s entre una maniobra y la siguiente
const LLEGADA = 25, ATRAS = 20, CERCA = 60, VENTANA = 150;

export class Seguimiento {
  constructor(etapa) {
    this.pts = [];
    this.en = []; // metros desde el inicio hasta cada punto
    this.tramos = [];
    const cruces = [];
    for (const t of etapa.tramos) {
      const base = this.pts.length, ini = this.en.at(-1) ?? 0;
      for (const p of t.linea) {
        this.en.push(this.pts.length ? this.en.at(-1) + distancia(this.pts.at(-1), p) : 0);
        this.pts.push(p);
      }
      if (base) cruces.push({ s: ini, cambio: true });
      for (const c of t.cruces) cruces.push({ s: this.en[base + c], cambio: false });
      this.tramos.push({ ...t, ini, fin: this.en.at(-1) });
    }
    this.total = this.en.at(-1) ?? 0;
    // Los giros no están en los tramos: se reparten para que la suma dé el tiempo de la etapa.
    this.escala = etapa.segundos / (etapa.tramos.reduce((n, t) => n + t.s, 0) || 1);
    this.cortes = [...new Set([0, ...cruces.map((c) => c.s), this.total])].sort((a, b) => a - b);
    this.maniobras = this.#maniobras(cruces);
    this.s = 0;
    this.fueraDesde = null;
    this.fueraVeces = 0;
    this.iniciado = false;
  }

  punto(s) {
    s = Math.max(0, Math.min(this.total, s));
    let i = this.en.findIndex((m) => m >= s);
    if (i <= 0) return this.pts[0];
    const l = this.en[i] - this.en[i - 1];
    return l ? entre(this.pts[i - 1], this.pts[i], (s - this.en[i - 1]) / l) : this.pts[i];
  }
  rumbo(s) {
    const a = Math.min(s, Math.max(0, this.total - 8));
    return rumbo(this.punto(a), this.punto(a + 8));
  }
  tramo(s) { return this.tramos.find((t) => s < t.fin) ?? this.tramos.at(-1); }

  #maniobras(cruces) {
    const lista = [];
    for (const { s, cambio } of cruces) {
      if (s < 3 || s > this.total - 3) continue;
      const antes = this.tramo(s - .01), luego = this.tramo(s + .01), via = this.tramo(s + 13);
      const giro = (rumbo(this.punto(s), this.punto(s + 12)) - rumbo(this.punto(s - 12), this.punto(s)) + 540) % 360 - 180;
      if (cambio && luego.pie && !antes.pie) {
        if (luego.fin - luego.ini >= 5) lista.push({ s, tipo: "bajar", giro, metros: luego.fin - luego.ini, final: luego === this.tramos.at(-1) });
      } else if (cambio && antes.pie && !luego.pie) {
        if (antes.fin - antes.ini >= 5) lista.push({ s, tipo: "subir", giro, via });
      } else if (!luego.pie && Math.abs(giro) >= 35) {
        // Un mismo giro partido en dos cruces muy juntos se cuenta una vez.
        const p = lista.at(-1);
        if (p?.tipo === "giro" && s - p.s < 15 && Math.sign(p.giro) === Math.sign(giro)) {
          p.via = via;
          if (Math.abs(giro) > Math.abs(p.giro)) p.giro = giro;
        } else lista.push({ s, tipo: "giro", giro, via });
      }
    }
    return [...lista, { s: this.total, tipo: "llegar", giro: 0 }];
  }

  // Centro del próximo tramo entre cruces por el que se circula, saltando los trocitos dentro de un cruce.
  proximoTramo() {
    for (let i = 1; i < this.cortes.length; i++) {
      const a = Math.max(this.cortes[i - 1], this.s), b = this.cortes[i];
      if (b < this.s + 15 || this.cortes[i] - this.cortes[i - 1] < 25) continue;
      if (!this.tramo((a + b) / 2).pie) return this.punto((a + b) / 2);
    }
    return this.punto(this.s);
  }

  #proyectar(p, desde, hasta) {
    let mejor = null;
    for (let i = 1; i < this.pts.length; i++) {
      if (this.en[i] < desde || this.en[i - 1] > hasta) continue;
      const a = this.pts[i - 1], b = this.pts[i], dx = (b[0] - a[0]) * KX, dy = (b[1] - a[1]) * KY, l2 = dx * dx + dy * dy;
      let s = this.en[i - 1] + (l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * KX * dx + (p[1] - a[1]) * KY * dy) / l2)) * Math.sqrt(l2) : 0);
      s = Math.max(desde, Math.min(hasta, s));
      const l = Math.sqrt(l2), d = distancia(p, l ? entre(a, b, (s - this.en[i - 1]) / l) : a);
      // Si la ruta pasa dos veces por el mismo sitio, manda lo más cercano a lo ya recorrido.
      const coste = d + .03 * Math.abs(s - this.s);
      if (!mejor || coste < mejor.coste) mejor = { s, d, coste };
    }
    return mejor;
  }

  // Nueva posición. `precision` en metros y `t` en milisegundos.
  mover(p, precision, t) {
    if (precision > IMPRECISO) return this.estado({ impreciso: true });
    const margen = Math.max(30, precision + 15);
    // Primero lo inmediato: en una vuelta cerrada, la ida y la vuelta casi se tocan y no hay que saltarse el lazo.
    let q = this.iniciado ? this.#proyectar(p, this.s - ATRAS, this.s + CERCA) : null;
    if (q && (q.d > margen / 2 || q.s >= this.s + CERCA)) q = this.#proyectar(p, this.s - ATRAS, this.s + VENTANA);
    if (!q || q.d > margen) {
      // Fuera de la ventana: puede haber atajado y estar otra vez en la ruta, más adelante.
      const lejos = this.#proyectar(p, this.s, this.total);
      if (lejos && lejos.d <= margen / 2) q = lejos;
      else q ??= lejos;
    }
    if (!q || q.d > margen) {
      this.fueraDesde ??= t;
      this.fueraVeces++;
      return this.estado({ separado: true, desviado: this.fueraVeces >= 3 && t - this.fueraDesde >= 2000 });
    }
    this.fueraDesde = null;
    this.fueraVeces = 0;
    this.iniciado = true;
    this.s = Math.max(this.s, q.s); // el temblor del GPS no hace retroceder
    return this.estado();
  }

  estado(extra = {}) {
    let segundos = 0;
    for (const t of this.tramos) if (t.fin > this.s) segundos += t.s * (t.fin - Math.max(this.s, t.ini)) / ((t.fin - t.ini) || 1);
    const k = this.maniobras.findIndex((m) => m.s > this.s + 2);
    const maniobra = this.maniobras.at(k), otra = k < 0 ? null : this.maniobras[k + 1];
    const llegado = this.iniciado && this.total - this.s <= LLEGADA;
    // `luego`: la maniobra que viene pegada a la próxima y no daría tiempo a leer, o null.
    const luego = otra && otra.s - maniobra.s <= SEGUIDAS && !llegado && !extra.separado ? otra : null;
    return {
      s: this.s, punto: this.punto(this.s), rumbo: this.rumbo(this.s), tramo: this.tramo(this.s),
      metros: this.total - this.s, segundos: segundos * this.escala, maniobra, falta: Math.max(0, maniobra.s - this.s),
      luego, llegado, separado: false, desviado: false, impreciso: false, ...extra,
    };
  }

  // Lo que queda por recorrer, para dibujarlo.
  resto() {
    return this.tramos.filter((t) => t.fin > this.s).map((t) => {
      if (t.ini >= this.s) return { pie: t.pie, linea: t.linea };
      const i = this.en.findIndex((m) => m > this.s), fin = this.pts.length - 1;
      const hasta = this.en.findIndex((m, k) => k >= i && m >= t.fin);
      return { pie: t.pie, linea: [this.punto(this.s), ...this.pts.slice(i, (hasta < 0 ? fin : hasta) + 1)] };
    });
  }
}

const HUECO = 12, PARADA_MIN = 4, PARADA_MAX = 120, ALEJARSE = 8; // s
const PASO = 10, EXTREMOS = 40, JUNTO_A_PIE = 20; // m

// Tiempo que se pierde parado en una etapa y semáforos por los que se ha pasado mientras se medía.
// Se mide a pasos de unos 10 m de avance: lo que se tarda de más en cada uno es lo parado.
export class Medidor {
  constructor(seguimiento) {
    this.g = seguimiento;
    this.segundos = this.semaforos = 0;
    this.paso = this.previa = this.parada = null;
  }

  // Lejos de los extremos (portales) y de los trozos a pie, donde pararse no es cosa de un semáforo.
  #mide(s) {
    return s >= EXTREMOS && s <= this.g.total - EXTREMOS
      && !this.g.tramos.some((t) => t.pie && t.fin - t.ini >= 5 && s > t.ini - JUNTO_A_PIE && s < t.fin + JUNTO_A_PIE);
  }
  #semaforos(a, b) {
    let n = 0;
    for (const t of this.g.tramos) if (!t.pie && t.fin > a && t.ini < b)
      n += (t.semaforos || 0) * (Math.min(b, t.fin) - Math.max(a, t.ini)) / ((t.fin - t.ini) || 1);
    return n;
  }
  #cerrarParada() {
    if (this.parada && this.parada.hasta - this.parada.desde <= PARADA_MAX * 1000) {
      this.segundos += this.parada.segundos;
      this.semaforos += this.parada.semaforos;
    }
    this.parada = null;
  }
  // Los pasos parados seguidos son una sola parada, aunque el GPS baile: así se sabe si es demasiado larga.
  #cerrarPaso(s, t) {
    const p = this.paso;
    this.paso = null;
    if (!p) return;
    const semaforos = this.#semaforos(p.s, s), perdido = p.segundos - (s - p.s) / ((this.g.tramo(p.s).v || 15) / 3.6);
    if (perdido < PARADA_MIN) {
      this.#cerrarParada();
      this.semaforos += semaforos;
      return;
    }
    this.parada ??= { desde: p.t, segundos: 0, semaforos: 0 };
    this.parada.hasta = t;
    this.parada.segundos += perdido;
    this.parada.semaforos += semaforos;
  }

  // Con cada estado del seguimiento y su hora en milisegundos.
  mover(e, t) {
    // Al salirse de la ruta, el avance se congela unos segundos antes de darse por separado: no era estar parado.
    if (e.separado && this.paso && this.previa && !this.previa.cortada) this.paso.segundos = Math.max(0, this.paso.segundos - ALEJARSE);
    if (e.separado || e.impreciso) return this.cortar();
    const { s } = e, antes = this.previa;
    if (!this.#mide(s)) {
      if (antes) this.#cerrarPaso(antes.s, antes.t);
      this.#cerrarParada();
      this.previa = null;
      return;
    }
    this.previa = { s, t };
    if (antes && this.paso) {
      const dt = (t - antes.t) / 1000;
      // Tras un hueco sin señal, o un salto del GPS, no se sabe qué ha pasado entre medias.
      if (antes.cortada || dt > HUECO || s - antes.s > 20 + 15 * dt) {
        if (s - this.paso.s < PASO) return;
        this.#cerrarPaso(antes.s, antes.t);
      } else {
        this.paso.segundos += dt;
        if (s - this.paso.s < PASO) return;
        this.#cerrarPaso(s, t);
      }
    }
    this.paso = { s, t, segundos: 0 };
  }
  // Se pierde la señal o la app deja de verse: el tiempo que pase hasta la próxima lectura no cuenta.
  cortar() { if (this.previa) this.previa.cortada = true; }
  terminar() {
    if (this.previa) this.#cerrarPaso(this.previa.s, this.previa.t);
    this.#cerrarParada();
    this.previa = null;
    return { segundos: this.segundos, semaforos: this.semaforos };
  }
}

export function describir(m) {
  if (m.tipo === "llegar") return "Llegada";
  if (m.tipo === "bajar") return `Baja y empuja ${Math.round(m.metros)} m`;
  const g = Math.abs(m.giro), lado = m.giro > 0 ? "la derecha" : "la izquierda";
  const giro = g > 150 ? "Da media vuelta" : g >= 60 ? `Gira a ${lado}` : g >= 35 ? `Gira un poco a ${lado}` : "Sigue recto";
  return m.tipo === "subir" ? `Sube. ${giro}` : giro;
}
// Lo mismo en corto, para detrás de «Luego, ».
export function describirLuego(m) {
  if (m.tipo === "llegar") return "llegas";
  if (m.tipo === "bajar") return `baja y empuja ${Math.round(m.metros)} m`;
  if (m.tipo === "subir") return "sube";
  const g = Math.abs(m.giro);
  return g > 150 ? "media vuelta" : `${g < 60 ? "un poco " : ""}a la ${m.giro > 0 ? "derecha" : "izquierda"}`;
}
export const nombreVia = (t) => !t ? "" : t.nombre || (/^bici/.test(t.tipo) ? "Carril bici" : "");
