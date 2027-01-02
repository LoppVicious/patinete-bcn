// Modo navegación: sigue la posición, da las indicaciones, pide otra ruta al desviarse y mantiene la pantalla encendida.
import { Medidor, Seguimiento, describir, describirLuego, distancia, nombreVia, rumbo } from "./seguir.js";
import { Avisos, crearVoz } from "./voz.js";

const $ = (id) => document.getElementById(id);
const FLECHAS = {
  recto: "M12 21V4M6 10l6-6 6 6", derecha: "M7 21v-8a4 4 0 0 1 4-4h9M15 4l5 5-5 5", izquierda: "M17 21v-8a4 4 0 0 0-4-4H4M9 4 4 9l5 5",
  vuelta: "M17 21V9a5 5 0 0 0-10 0v7M3 12l4 4 4-4", llegar: "M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5",
  pie: "M13 4.5v.01M10 21l2-6-2.5-2.5L11 8l3 3h3M9.5 8.5 7 12M12 15l3 2 1 4",
};
const flecha = (m) => m.tipo === "llegar" ? "llegar" : m.tipo === "bajar" ? "pie" : Math.abs(m.giro) < 35 ? "recto"
  : Math.abs(m.giro) > 150 ? "vuelta" : m.giro > 0 ? "derecha" : "izquierda";
const RECALCULAR_CADA = 8000, SIN_SENAL = 12000, RECENTRAR = 10000;
const QUIETO = 1, QUIETO_GIRO = 3; // m y grados: con menos cambio que esto el mapa no se mueve
// Lo que más gasta después de la pantalla es redibujar el mapa. `cada`: ms entre imágenes; `linea`: m entre recortes de la ruta.
const NORMAL = { cada: 33, nitidez: 2, linea: 5 }, AHORRO = { cada: 100, nitidez: 1.5, linea: 15 };

// `pedirEtapa(desde, hasta)` devuelve la etapa nueva; `alTerminar(entregadas, posicion, completo)` se llama al salir.
// `ajustes`: { ritmo } de la voz, { norte }, si el mapa va con el norte arriba en vez de girar, y { ahorro } de batería.
// `alMedir(segundosParado, semaforos)`, opcional, recibe lo medido en cada trozo de ruta recorrido.
export function crearNavegacion({ mapa, dibujar, pedirEtapa, avisar, metros, duracion, alEntregar, alTerminar, alMedir, simulador, ajustes }) {
  const puck = Object.assign(document.createElement("div"), { className: "yo" });
  const marca = new maplibregl.Marker({ element: puck, rotationAlignment: "map", pitchAlignment: "map" });
  let etapas, n, g, vigilante, reloj, bloqueo, ultima, pidiendo, ultimoCalculo, centrado, vuelve, cuadro, vista, situado, seguro, caducas, medidor, avisos, meta, trazado, gasto = NORMAL, activa = false;
  const voz = crearVoz($("voz"), () => ajustes.ritmo);

  // --- Pantalla encendida ---
  async function encender() {
    if (!activa || document.visibilityState !== "visible" || (bloqueo && !bloqueo.released)) return;
    try {
      const b = await navigator.wakeLock.request("screen");
      if (activa) bloqueo = b; else b.release();
    } catch {
      avisar("Este navegador no puede mantener la pantalla encendida: desactiva el bloqueo automático en Ajustes.");
    }
  }
  // El sistema la suelta al cambiar de aplicación: hay que volver a pedirla.
  document.addEventListener("visibilitychange", encender);

  // El iPhone puede dejar muerto el GPS de una app instalada al volver a ella: se pide de nuevo.
  function vigilar() {
    if (!activa || document.hidden) return;
    navigator.geolocation.clearWatch(vigilante);
    vigilante = navigator.geolocation.watchPosition(lectura, fallo, { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 });
  }
  document.addEventListener("visibilitychange", vigilar);
  document.addEventListener("visibilitychange", () => medidor?.cortar());

  // --- Batería ---
  // En marcha, los nombres de las calles aparecen y se van fundiendo, y con eso el mapa se redibujaría sin descanso: se le
  // pone un ritmo máximo. Al salir vuelve a ir como siempre, para que moverlo con el dedo sea fluido.
  let turno = null, dibujado = 0;
  function frenar() {
    mapa.setPixelRatio(Math.min(devicePixelRatio, gasto.nitidez));
    mapa.triggerRepaint = () => {
      turno ??= setTimeout(() => {
        turno = null;
        dibujado = performance.now();
        maplibregl.Map.prototype.triggerRepaint.call(mapa);
      }, Math.max(0, dibujado + gasto.cada - 8 - performance.now()));
    };
  }
  function soltarFreno() {
    clearTimeout(turno);
    turno = null;
    delete mapa.triggerRepaint;
    mapa.setPixelRatio(undefined); // la de la pantalla
  }

  // --- Movimiento suave entre lecturas del GPS ---
  const encuadrar = () => mapa.jumpTo({ center: vista.punto, bearing: ajustes.norte ? 0 : vista.giro });
  function mover(punto, giro) {
    const ahora = performance.now();
    if (vista && distancia(meta.punto, punto) < QUIETO && Math.abs(((giro - meta.giro + 540) % 360) - 180) < QUIETO_GIRO) {
      vista.t = ahora;
      return;
    }
    meta = { punto, giro };
    const de = vista ?? { punto, giro };
    const salto = distancia(de.punto, punto) > 200;
    const dura = salto || !vista ? 0 : Math.min(1500, Math.max(300, ahora - (vista.t ?? ahora - 1000)));
    const dg = ((giro - de.giro + 540) % 360) - 180, inicio = { punto: de.punto, giro: de.giro };
    vista = { ...inicio, t: ahora };
    cancelAnimationFrame(cuadro);
    let pintado = -Infinity;
    const paso = (t) => {
      const f = dura ? Math.max(0, Math.min(1, (t - ahora) / dura)) : 1;
      if (f < 1 && t - pintado < gasto.cada - 4) { cuadro = requestAnimationFrame(paso); return; }
      pintado = t;
      vista.punto = [inicio.punto[0] + (punto[0] - inicio.punto[0]) * f, inicio.punto[1] + (punto[1] - inicio.punto[1]) * f];
      vista.giro = inicio.giro + dg * Math.min(1, f * 1.5);
      marca.setLngLat(vista.punto).setRotation(vista.giro);
      if (centrado) encuadrar();
      if (f < 1) cuadro = requestAnimationFrame(paso);
    };
    paso(ahora);
  }
  function centrar() {
    clearTimeout(vuelve);
    $("centrar").hidden = true;
    if (!vista) { centrado = true; return; }
    centrado = false;
    // Con el norte arriba se puede ir hacia cualquier lado de la pantalla: sin inclinar y en el centro.
    mapa.easeTo({ center: vista.punto, zoom: 17, duration: 700, ...(ajustes.norte ? { bearing: 0, pitch: 0 } : { bearing: vista.giro, pitch: ajustes.ahorro ? 0 : 45 }),
      padding: { top: ajustes.norte ? 0 : innerHeight * .35, bottom: 0, left: 0, right: 0 } });
    vuelve = setTimeout(() => { if (activa) { centrado = true; encuadrar(); } }, 720);
  }
  // Tocar el mapa lo suelta para mirar alrededor; se recentra solo.
  function soltar() {
    if (!activa) return;
    centrado = false;
    $("centrar").hidden = false;
    clearTimeout(vuelve);
    vuelve = setTimeout(centrar, RECENTRAR);
  }
  mapa.getCanvasContainer().addEventListener("pointerdown", soltar);
  mapa.getCanvasContainer().addEventListener("wheel", soltar, { passive: true });
  $("centrar").onclick = centrar;

  // --- Indicaciones ---
  const poner = (id, texto) => { if ($(id).textContent !== texto) $(id).textContent = texto; };
  function mostrar(e) {
    const m = e.maniobra, destino = etapas[n].nombre;
    let icono = flecha(m), titulo = describir(m), lejos = `En ${metros(e.falta)}`, via = m.tipo === "llegar" ? destino : nombreVia(m.via);
    if (m.tipo === "bajar") via = m.final ? `hasta ${destino}` : "Trozo en el que no se puede circular";
    if (e.tramo.pie && m.tipo !== "llegar") { lejos = `A pie ${metros(e.falta)}`; icono = "pie"; }
    if (e.falta < 15 && m.tipo !== "llegar") lejos = "Ahora";
    if (e.llegado) { icono = "llegar"; lejos = "Has llegado"; titulo = destino; via = ""; }
    if (e.separado && !e.llegado) { icono = "recto"; lejos = pidiendo ? "Recalculando…" : "Fuera de la ruta"; titulo = "Vuelve a la ruta"; via = ""; }
    $("flecha").firstElementChild.setAttribute("d", FLECHAS[icono]);
    poner("lejos", lejos); poner("titulo", titulo); poner("via", via);
    poner("luego", e.luego ? `Luego, ${describirLuego(e.luego)}` : "");
    $("limite").hidden = e.tramo.pie || e.separado;
    poner("limite", String(e.tramo.v));
    poner("queda", duracion(e.segundos));
    poner("quedan", `${metros(e.metros)} · ${new Date(Date.now() + e.segundos * 1000).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" })}`);
    poner("hacia", etapas.length > 1 ? `${n + 1} de ${etapas.length} · ${destino}` : destino);
    $("siguiente").classList.toggle("lista", e.llegado);
  }

  function pintar() {
    if (g.s - trazado < gasto.linea) return;
    trazado = g.s;
    dibujar("ruta", g.resto());
  }
  function medir() {
    const m = medidor?.terminar();
    medidor = null;
    if (m?.semaforos > 0) alMedir(m.segundos, m.semaforos);
  }
  const anunciar = () => voz.decir(avisos.etapa(etapas[n].lugar ? n + 1 : null, g.tramos[0]), true);
  function empezarEtapa(etapa) {
    medir();
    g = new Seguimiento(etapa);
    if (alMedir && !simulador) medidor = new Medidor(g);
    rotular();
    simulador?.seguir(etapa);
    trazado = -Infinity;
    pintar();
    dibujar("luego", etapas.slice(n + 1).flatMap((e) => e.tramos));
  }

  async function recalcular(desde) {
    if (pidiendo || Date.now() - ultimoCalculo < RECALCULAR_CADA) return;
    const esta = pidiendo = Symbol(), destino = etapas[n];
    ultimoCalculo = Date.now();
    try {
      const nueva = await pedirEtapa(desde, destino.punto);
      if (!activa || pidiendo !== esta) return;
      etapas[n] = { ...destino, ...nueva };
      empezarEtapa(etapas[n]);
      voz.decir(avisos.rutaNueva(), true);
      if (ultima) situar(ultima);
    } catch (e) {
      if (activa && pidiendo === esta) avisar(e.message);
    } finally {
      if (pidiendo === esta) pidiendo = null;
    }
  }

  function situar({ punto, precision, t, giro }) {
    const e = g.mover(punto, precision, t);
    medidor?.mover(e, t);
    if (e.impreciso) return avisar("GPS poco preciso. Sigue las señales mientras se recupera.");
    if (e.separado) mover(punto, giro ?? vista?.giro ?? 0);
    else mover(e.punto, e.rumbo);
    // Al llegar te mueves por el portal: ahí no se recalcula.
    if (e.desviado && distancia(punto, g.punto(g.total)) > 40) recalcular(punto);
    mostrar(e);
    const aviso = avisos.mover(e);
    if (aviso) voz.decir(aviso.texto, aviso.urgente);
    if (!e.separado) pintar();
  }
  function lectura({ coords: c }) {
    const punto = [c.longitude, c.latitude], previo = ultima, t = Date.now();
    const giro = c.speed > 1 && c.heading != null && !Number.isNaN(c.heading) ? c.heading
      : previo && distancia(previo.punto, punto) > 4 ? rumbo(previo.punto, punto) : previo?.giro;
    ultima = { punto, precision: c.accuracy, t, giro };
    situar(ultima);
    if (vista && !situado) { situado = true; marca.addTo(mapa); centrar(); }
  }
  function fallo(e) {
    if (e.code !== 1) return avisar("Sin señal GPS. Buscando…");
    salir();
    avisar("Para navegar hace falta tu ubicación. Permítela en los ajustes del navegador.");
  }

  function siguiente() {
    if (!activa) return;
    alEntregar(etapas[n].lugar);
    if (++n === etapas.length) return salir(true);
    pidiendo = null;
    ultimoCalculo = 0;
    empezarEtapa(etapas[n]);
    anunciar();
    if (ultima) situar(ultima); else mostrar(g.estado());
    // Las etapas que quedaban se calcularon antes de marcar el tramo y podrían pasar por él.
    if (caducas && !pidiendo) recalcular(ultima?.punto ?? g.punto(0));
    centrar();
  }
  // Lejos del portal hace falta un segundo toque: con guantes es fácil darle sin querer y perder la parada.
  function entregado() {
    if (g.total - g.s > 150 && !seguro) {
      $("siguiente").textContent = "¿Seguro?";
      seguro = setTimeout(rotular, 3000);
      return;
    }
    siguiente();
  }
  function rotular() {
    clearTimeout(seguro);
    seguro = null;
    $("siguiente").textContent = etapas[n]?.lugar ? "Entregado" : "Terminar";
  }
  $("siguiente").onclick = entregado;
  $("salir").onclick = () => salir();

  function salir(completo = false) {
    if (!activa) return;
    activa = false;
    voz.callar();
    medir();
    navigator.geolocation.clearWatch(vigilante);
    clearInterval(reloj);
    clearTimeout(vuelve);
    clearTimeout(seguro);
    seguro = null;
    cancelAnimationFrame(cuadro);
    bloqueo?.release();
    bloqueo = null;
    simulador?.seguir(null);
    marca.remove();
    soltarFreno();
    document.body.classList.remove("navegando");
    mapa.stop();
    mapa.easeTo({ pitch: 0, bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 400 });
    alTerminar(ultima?.punto, completo);
  }

  return {
    // Cada etapa: la calculada, más { nombre, punto, lugar } de su destino.
    empezar(lista) {
      if (!navigator.geolocation) return avisar("Este navegador no da la ubicación.");
      etapas = lista; n = 0; ultima = vista = pidiendo = null; situado = caducas = false; ultimoCalculo = 0; centrado = false;
      activa = true;
      gasto = ajustes.ahorro ? AHORRO : NORMAL;
      frenar();
      document.body.classList.add("navegando");
      $("centrar").hidden = true;
      avisos = new Avisos();
      empezarEtapa(etapas[0]);
      anunciar(); // dentro del toque en Iniciar: si no, el iPhone no deja hablar después
      mostrar(g.estado());
      vigilar();
      reloj = setInterval(() => { if (ultima && Date.now() - ultima.t > SIN_SENAL) avisar("Sin señal GPS. Buscando…"); }, 5000);
      encender();
    },
    // Lo que se ve cortado es la manzana que viene; si vas a pie, la calle a la que ibas a subir.
    delante() { return ultima ? g.proximoTramo() : null; },
    // Tras marcar un tramo, la ruta en curso ya no vale.
    rehacer() { caducas = true; ultimoCalculo = 0; pidiendo = null; recalcular(ultima?.punto ?? g.punto(0)); },
    voz,
    get activa() { return activa; },
    get pantallaEncendida() { return Boolean(bloqueo && !bloqueo.released); },
  };
}
