// Indicaciones habladas: Avisos decide qué decir y cuándo (sin sonido); crearVoz lo pronuncia y lleva el botón.
import { describir, describirLuego, nombreVia } from "./seguir.js";

const LEJOS = 200, LEJOS_MIN = 80; // m: primer aviso; más cerca que el mínimo se pisaría con el segundo
const CERCA = 40, CERCA_A_PIE = 15; // m: a 25 km/h, 40 m son casi 6 s

const decirMetros = (m) => `${m < 95 ? Math.max(10, Math.round(m / 10) * 10) : Math.round(m / 50) * 50} metros`;
const ABREVIATURAS = [[/^C\/\s*/i, "calle "], [/^Avd?a?\.\s*/i, "avenida "], [/^(Pl|Pza|Plza)\.\s*/i, "plaza "], [/^(Pg|P\.º|Pº|Pso)\.?\s+/i, "paseo "],
  [/^Ctra\.\s*/i, "carretera "], [/^Rda\.\s*/i, "ronda "], [/\bDr\.\s*/g, "Doctor "], [/\bDra\.\s*/g, "Doctora "], [/\bSta\.\s*/g, "Santa "], [/\bSt\.\s*/g, "Sant "]];
export function pronunciar(nombre) {
  for (const [corto, largo] of ABREVIATURAS) nombre = nombre.replace(corto, largo);
  if (nombre === "Carril bici") return "el carril bici";
  return nombre.replace(/l·l/gi, "l").replace(/\s*\(([^)]*)\)/g, ", $1").trim();
}
const mayuscula = (t) => t[0].toUpperCase() + t.slice(1);

export class Avisos {
  #lejos = new WeakSet(); // maniobras ya avisadas de lejos y de cerca; una ruta nueva trae maniobras nuevas
  #cerca = new WeakSet();
  #recien = false; // acaba de sonar el comienzo de la etapa: lo siguiente espera a que termine

  // `parada`: número de la parada a la que se va, o null si se vuelve a la salida. `tramo`: el primero de la etapa.
  etapa(parada, tramo) {
    this.destino = parada ? `la parada ${parada}` : "la salida";
    this.llegado = false;
    this.#recien = true;
    const pie = tramo?.pie && tramo.fin - tramo.ini >= 5 ? ` Empieza a pie: empuja ${decirMetros(tramo.fin - tramo.ini)}.` : "";
    return `${parada ? "Vamos" : "Volvemos"} a ${this.destino}.${pie}`;
  }
  rutaNueva() {
    this.#recien = true;
    return "Nueva ruta.";
  }

  #accion(m) {
    if (m.tipo === "llegar") return `llegas a ${this.destino}`;
    if (m.tipo === "bajar") return `baja y empuja ${decirMetros(m.metros)}`;
    const t = describir(m).replace(/^Sube\. (.)/, (_, l) => `Sube y ${l.toLowerCase()}`);
    return t[0].toLowerCase() + t.slice(1);
  }
  #luego(m) { return m.tipo === "giro" ? describirLuego(m) : m.tipo === "subir" ? "sube" : this.#accion(m); }

  // Con cada estado del seguimiento: { texto, urgente } si toca decir algo, o null.
  mover(e) {
    if (e.separado || e.impreciso) return null;
    const urgente = !this.#recien;
    this.#recien = false;
    if (e.llegado) {
      if (this.llegado) return null;
      this.llegado = true;
      return { texto: `Has llegado a ${this.destino}.`, urgente };
    }
    const m = e.maniobra, via = m.via ? pronunciar(nombreVia(m.via)) : "", por = via && ` por ${via}`;
    // Mientras se empuja, «sube» se dice al acabar el trozo y no al bajarse.
    const luego = m.tipo === "bajar" && e.luego?.tipo === "subir" ? null : e.luego;
    const aPie = e.tramo.pie || m.tipo === "subir";
    if (e.falta <= (aPie ? CERCA_A_PIE : CERCA)) {
      const dicha = this.#cerca.has(m), nueva = luego && !this.#cerca.has(luego);
      this.#cerca.add(m);
      if (dicha && !nueva || m.tipo === "llegar") return null; // la llegada tiene su propio aviso
      if (nueva) this.#cerca.add(luego);
      if (dicha) return { texto: `Luego, ${this.#luego(luego)}.`, urgente: false };
      return { texto: `${mayuscula(this.#accion(m))}${this.#lejos.has(m) ? "" : por}${nueva ? `, y luego ${this.#luego(luego)}` : ""}.`, urgente };
    }
    if (aPie || e.falta > LEJOS || e.falta < LEJOS_MIN || this.#lejos.has(m)) return null;
    this.#lejos.add(m);
    return { texto: `En ${decirMetros(e.falta)}, ${this.#accion(m)}${por}.`, urgente: false };
  }
}

// `ritmo()` da la velocidad a la que habla: 1 es la normal.
export function crearVoz(boton, ritmo = () => 1) {
  const voz = globalThis.speechSynthesis;
  if (!voz || !globalThis.SpeechSynthesisUtterance) {
    boton.hidden = true;
    return { decir() {}, callar() {}, activar() {}, activada: false, disponible: false };
  }
  let activada = true, cola = [], espera = null, sonando;
  try { activada = localStorage.getItem("voz") !== "no"; } catch { /* sin almacenamiento */ }
  boton.setAttribute("aria-pressed", activada);

  function hablar(texto) {
    // Se guarda la referencia: hay navegadores que cortan la locución si se recoge de la memoria.
    sonando = Object.assign(new SpeechSynthesisUtterance(texto), { lang: "es-ES", rate: ritmo() });
    if (voz.paused) voz.resume();
    voz.speak(sonando);
  }
  // Lo urgente corta lo que suene; lo demás espera su turno, y nunca hay más de una frase esperando.
  function decir(texto, urgente = false) {
    if (!activada) return;
    if (espera) { cola = urgente ? [texto] : [...cola, texto]; return; }
    if (voz.pending || (urgente && voz.speaking)) {
      voz.cancel();
      cola = [texto];
      // Safari se traga lo que se le pide justo después de cancelar.
      espera = setTimeout(() => { espera = null; cola.forEach(hablar); cola = []; }, 100);
    } else hablar(texto); // sin esperas: en el iPhone la primera locución ha de salir dentro del toque
  }
  function callar() {
    clearTimeout(espera);
    espera = null;
    cola = [];
    voz.cancel();
  }
  function activar(si) {
    activada = si;
    boton.setAttribute("aria-pressed", activada);
    try { localStorage.setItem("voz", activada ? "si" : "no"); } catch { /* sin almacenamiento */ }
    if (activada) decir("Voz activada."); else callar();
  }
  boton.onclick = () => activar(!activada);
  return { decir, callar, activar, get activada() { return activada; }, disponible: true };
}
