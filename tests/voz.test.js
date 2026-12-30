import test from "node:test";
import assert from "node:assert/strict";
import { Seguimiento } from "../web/seguir.js";
import { Avisos, crearVoz, pronunciar } from "../web/voz.js";
import { RUTAS, SITIOS } from "./barrios.js";
import { red } from "./comprobar.js";

const P = (x, y) => [2.15 + x / (111320 * Math.cos(41.4 * Math.PI / 180)), 41.4 + y / 111132];
const tramo = (nombre, linea, extra) => ({ pie: false, nombre, tipo: "calle30", v: 25, s: 30, cruces: [], linea, ...extra });

// Todo lo que se dice al recorrer la etapa a 6 m por lectura (1 a pie), con el GPS temblando.
function recorrer(etapa, parada = 2, ruido = 0) {
  const g = new Seguimiento(etapa), a = new Avisos(), dicho = [a.etapa(parada, g.tramos[0])];
  let semilla = 5, t = 0;
  const azar = () => ((semilla = (semilla * 16807) % 2147483647) / 2147483647 - .5) * 2 * ruido;
  for (let s = 0; s <= g.total; s += g.tramo(s).pie ? 1 : 6) for (let k = 0; k < 3; k++) {
    const p = g.punto(s), e = g.mover([p[0] + azar() / 83500, p[1] + azar() / 111132], 10, t += 1000), r = a.mover(e);
    if (r) dicho.push(r.texto);
  }
  return dicho;
}

test("avisa de lejos y de cerca, una vez, y junta las maniobras seguidas", () => {
  const etapa = { segundos: 200, tramos: [
    tramo("Carrer A", [P(0, 0), P(0, 500)]), tramo("Carrer B", [P(0, 500), P(-20, 500)]), tramo("Carrer C", [P(-20, 500), P(-20, 800)]),
    tramo("", [P(-20, 800), P(40, 800)], { pie: true }), tramo("Av. D", [P(40, 800), P(240, 800)])] };
  const esperado = [
    "Vamos a la parada 2.", "En 200 metros, gira a la izquierda por Carrer B.", "Gira a la izquierda, y luego a la derecha.",
    "En 200 metros, baja y empuja 60 metros.", "Baja y empuja 60 metros.", "Sube y sigue recto por avenida D.",
    "En 200 metros, llegas a la parada 2.", "Has llegado a la parada 2."];
  assert.deepEqual(recorrer(etapa), esperado);
  assert.deepEqual(recorrer(etapa, 2, 4), esperado, "con el GPS temblando");
  assert.equal(recorrer(etapa, null).at(-1), "Has llegado a la salida.");
});

test("si vienen tres seguidas, la tercera se dice al pasar la primera", () => {
  assert.deepEqual(recorrer({ segundos: 60, tramos: [
    tramo("A", [P(0, 0), P(0, 60)]), tramo("B", [P(0, 60), P(20, 60)]), tramo("C", [P(20, 60), P(20, 80)]), tramo("D", [P(20, 80), P(400, 80)])] }).slice(1, 3),
  ["Gira a la derecha por B, y luego a la izquierda.", "Luego, a la derecha."]);
});

test("calla fuera de la ruta y no corta el comienzo de la etapa", () => {
  const g = new Seguimiento({ segundos: 60, tramos: [tramo("A", [P(0, 0), P(0, 30)]), tramo("B", [P(0, 30), P(300, 30)])] }), a = new Avisos();
  a.etapa(1, g.tramos[0]);
  assert.equal(a.mover(g.estado({ separado: true })), null);
  assert.deepEqual(a.mover(g.estado()), { texto: "Gira a la derecha por B.", urgente: false });
  assert.equal(a.mover(g.estado()), null);
  assert.equal(new Avisos().etapa(1, new Seguimiento({ segundos: 9, tramos: [tramo("", [P(0, 0), P(0, 42)], { pie: true })] }).tramos[0]),
    "Vamos a la parada 1. Empieza a pie: empuja 40 metros.");
});

test("lee bien las abreviaturas", () => {
  assert.equal(pronunciar("Carril bici"), "el carril bici");
  assert.equal(pronunciar("C/ Mallorca"), "calle Mallorca");
  assert.equal(pronunciar("Av. Diagonal (lateral mar)"), "avenida Diagonal, lateral mar");
  assert.equal(pronunciar("Pl. de Gal·la Placídia"), "plaza de Gala Placídia");
  assert.equal(pronunciar("Carrer del Dr. Trueta"), "Carrer del Doctor Trueta");
  assert.equal(pronunciar("Passeig de Gràcia"), "Passeig de Gràcia");
});

test("en rutas reales ninguna frase se repite por una misma maniobra y siempre se llega", () => {
  for (const [a, b] of RUTAS) {
    const ruta = red.calcular(SITIOS[a], SITIOS[b]), dicho = recorrer(ruta, 1, 3), n = new Seguimiento(ruta).maniobras.length;
    assert.equal(dicho.filter((t) => t.startsWith("Has llegado")).length, 1, `${a} → ${b}`);
    assert.ok(dicho.length <= 2 * n + 2, `${a} → ${b}: ${dicho.length} avisos para ${n} maniobras`);
    for (const t of dicho) assert.doesNotMatch(t, /undefined|null|NaN|\d m\b/);
  }
});

test("la síntesis: habla en el acto, corta con lo urgente, se silencia y se recuerda", (c) => {
  c.mock.timers.enable({ apis: ["setTimeout"] });
  const boton = { atributos: {}, setAttribute(k, v) { this.atributos[k] = String(v); } }, guardado = {}, antes = {};
  const poner = (k, value) => { antes[k] = Object.getOwnPropertyDescriptor(globalThis, k); Object.defineProperty(globalThis, k, { value, configurable: true, writable: true }); };
  c.after(() => { for (const [k, d] of Object.entries(antes)) if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; });
  poner("speechSynthesis", undefined);
  const muda = crearVoz(boton);
  muda.decir("x"); muda.callar();
  assert.equal(boton.hidden, true);

  const s = { dicho: [], cortes: 0, speaking: false, pending: false, speak(u) { this.dicho.push(u.text); this.pending = this.speaking; this.speaking = true; }, cancel() { this.cortes++; this.speaking = this.pending = false; } };
  poner("speechSynthesis", s);
  poner("SpeechSynthesisUtterance", class { constructor(text) { this.text = text; } });
  poner("localStorage", { getItem: (k) => guardado[k] ?? null, setItem: (k, v) => { guardado[k] = v; } });
  const voz = crearVoz(boton);
  assert.equal(boton.atributos["aria-pressed"], "true");
  voz.decir("uno", true);
  assert.deepEqual([s.dicho, s.cortes], [["uno"], 0], "sin esperar ni cancelar: es el toque en Iniciar");
  voz.decir("dos");
  assert.deepEqual(s.dicho, ["uno", "dos"]);
  voz.decir("tres"); // ya había una esperando: se tira
  voz.decir("cuatro", true);
  voz.decir("cinco");
  c.mock.timers.tick(100);
  assert.deepEqual([s.dicho.slice(2), s.cortes], [["cuatro", "cinco"], 1]);
  voz.decir("seis", true);
  boton.onclick();
  c.mock.timers.tick(500);
  voz.decir("siete");
  assert.equal(s.dicho.length, 4);
  assert.equal(guardado.voz, "no");
  assert.equal(boton.atributos["aria-pressed"], "false");
  crearVoz(boton).decir("ocho");
  assert.equal(s.dicho.length, 4, "sigue silenciada al volver");
  boton.onclick();
  assert.equal(s.dicho.at(-1), "Voz activada.");
});
