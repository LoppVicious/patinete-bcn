import { buscar, direccionDe } from "./buscador.js";
import { borrarMapa, estiloMapa, guardarMapa, mapaGuardado, vestirMapa } from "./estilo-mapa.js";
import { llano } from "./lugares.js";
import { OPCIONES, diasRestantes, esDeNoche, leerAjustes, repartoVigente, ritmoSemaforos, sumarSemaforos } from "./memoria.js";
import { crearNavegacion } from "./navegar.js";
import { MAX_PARADAS, alternativas } from "./orden.js";
import { rumbo } from "./seguir.js";

const $ = (id) => document.getElementById(id);
const crear = (etiqueta, props = {}) => Object.assign(document.createElement(etiqueta), props);
const TIPOS = { bici: "Carril bici", bici_acera: "Carril bici junto a peatones", peatonal: "Calle peatonal", calle20: "Calle sin nombre", calle30: "Calle sin nombre", pie: "Calle o acera sin nombre" };
const REPOSITORIO = "https://github.com/LoppVicious/patinete-bcn";
let salida = null, paradas = []; // { nombre, punto: [lon, lat] }; las paradas, en el orden en que se harán
let manual = false; // el orden lo ha puesto el usuario arrastrando; si no, se busca el más rápido
let marcas = [], peticion = 0, etapasListas = null;
const ajustes = leerAjustes((() => { try { return localStorage.getItem("ajustes"); } catch { return null; } })()); // se cambia en su sitio: la navegación lo lee en marcha
let estilo = ajustes.estilo, planes = {}, ahorroPlan; // qué ruta se prefiere y las calculadas para esta lista, por estilo
const rapidez = new URLSearchParams(location.search).get("simular");
const simulador = rapidez === null ? null : (await import("./simulador.js")).simular(Number(rapidez) || 1);

const duracion = (s) => {
  const m = Math.max(1, Math.round(s / 60));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ""}`.trim();
};
const metros = (m) => m < 1000 ? `${m < 20 ? Math.round(m) : Math.round(m / 10) * 10} m`
  : `${(m / 1000).toLocaleString("es", { maximumFractionDigits: 1 })} km`;

// --- Modo noche ---
// En automático va con la puesta de sol y no con el móvil: un mapa oscuro no se lee al sol.
let modoNoche = "auto", noche = null;
try { modoNoche = localStorage.getItem("noche") ?? "auto"; } catch { /* sin almacenamiento */ }
function vestir() {
  const toca = modoNoche === "si" || (modoNoche === "auto" && esDeNoche());
  $("noche").value = modoNoche;
  if (toca === noche) return;
  noche = toca;
  document.documentElement.classList.toggle("noche", noche);
  document.querySelector("meta[name=theme-color]").content = noche ? "#1b2230" : "#f5f5f3";
  cargado?.then(() => vestirMapa(mapa, noche));
}
let cargado;
vestir();
setInterval(vestir, 60000);
document.addEventListener("visibilitychange", vestir);
$("noche").onchange = () => {
  modoNoche = $("noche").value;
  try { localStorage.setItem("noche", modoNoche); } catch { /* sin almacenamiento */ }
  vestir();
};

const mapa = new maplibregl.Map({
  container: "mapa", style: await estiloMapa(noche), center: [2.166, 41.395], zoom: 12.6, minZoom: 10, pitchWithRotate: false, touchPitch: false,
  attributionControl: false,
});
mapa.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: "Ajuntament de Barcelona · AMB · Overture Maps · CartoCiudad y alturas (IGN) · Photon" }), "bottom-left");
const brujula = new maplibregl.NavigationControl({ showZoom: false });
mapa.addControl(new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true, fitBoundsOptions: { maxZoom: 16 } }), "bottom-right");
mapa.addControl({ onAdd: () => $("evitados"), onRemove() {} }, "bottom-right"); // se apila con los demás botones del mapa
mapa.addControl(brujula, "bottom-right");
const girar = () => brujula._container.classList.toggle("norte", Math.abs(mapa.getBearing()) < 1);
brujula._container.classList.add("brujula");
mapa.on("rotate", girar);
girar();
// Los créditos se ven al abrir y luego quedan plegados en su botón.
const plegarCreditos = () => document.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
setTimeout(plegarCreditos, 5000);
const medir = () => document.documentElement.style.setProperty("--hoja", $("hoja").hidden ? "env(safe-area-inset-bottom)" : `${$("hoja").offsetHeight}px`);
new ResizeObserver(medir).observe($("hoja"));
const vacio = { type: "FeatureCollection", features: [] };
cargado = new Promise((ok) => mapa.once("load", () => {
  for (const fuente of ["luego", "ruta"]) mapa.addSource(fuente, { type: "geojson", data: vacio });
  // Por debajo de los nombres de las calles, para que se sigan leyendo.
  const nombres = mapa.getStyle().layers.find((l) => l.type === "symbol" && /name/.test(l.id) && !/^water/.test(l.id))?.id;
  const capa = (fuente, id, filtro, paint) => mapa.addLayer({ id: `${fuente}-${id}`, type: "line", source: fuente, filter: filtro, layout: { "line-cap": "round", "line-join": "round" },
    paint: { ...paint, "line-opacity": fuente === "luego" ? 0.3 : 1 } }, nombres);
  const grueso = (a, b) => ["interpolate", ["linear"], ["zoom"], 12, a, 17, b];
  // Las otras rutas para elegir, en gris y debajo de la elegida.
  mapa.addSource("otras", { type: "geojson", data: vacio });
  mapa.addLayer({ id: "otras", type: "line", source: "otras", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#8494ab", "line-width": grueso(5, 10) } }, nombres);
  for (const fuente of ["luego", "ruta"]) {
    capa(fuente, "borde", ["!", ["get", "pie"]], { "line-color": "#0d47b5", "line-width": grueso(7, 13) });
    capa(fuente, "rodar", ["!", ["get", "pie"]], { "line-color": "#2f7bff", "line-width": grueso(5, 10) });
    capa(fuente, "andar", ["get", "pie"], { "line-color": "#e06c00", "line-width": grueso(5, 8), "line-dasharray": [0, 1.6] });
  }
  // Tramos marcados y el que se está eligiendo, por encima de la ruta.
  mapa.addSource("marcados", { type: "geojson", data: vacio });
  mapa.addLayer({ id: "marcados", type: "line", source: "marcados", layout: { "line-cap": "butt", "line-join": "round" },
    paint: { "line-color": ["case", ["get", "abre"], "#188038", "#d93025"], "line-width": grueso(3, 9), "line-dasharray": ["case", ["get", "elegido"], ["literal", [1, 0]], ["literal", [1, 0.6]]] } }, nombres);
  ok();
}));

const trabajador = new Worker("trabajador.js", { type: "module" });
trabajador.onerror = () => decir("No se ha podido iniciar el cálculo de rutas. Recarga la página.", true);
trabajador.onmessage = ({ data }) => {
  if (data.fallo) decir(data.fallo, true);
  else if (data.lista) fechar(data.fecha);
  else if (data.perdidas) {
    // Ya corregidos en el mapa, o en calles que han cambiado: la marca sobra.
    guardarMarcados(marcados.filter((m) => !data.perdidas.includes(m.clave)));
    pintarMarcados();
    avisar(data.perdidas.length === 1 ? "Quito un tramo marcado: el mapa ya ha cambiado ahí." : `Quito ${data.perdidas.length} tramos marcados: el mapa ya ha cambiado ahí.`);
  }
  else if ("tramo" in data) elegirTramo(data.tramo);
  else if (data.id !== peticion) return;
  else if (nuevaEtapa?.id === data.id) {
    if (data.etapa) nuevaEtapa.bien(data.etapa); else nuevaEtapa.mal(new Error(data.error));
    nuevaEtapa = null;
  } else if (data.error) {
    const estrictos = /^No hay ninguna ruta/.test(data.error) && (ajustes.pie < 150 || !ajustes.peatonales);
    sinRuta();
    decir(data.error + (estrictos ? " Prueba a permitir en Ajustes más tramos a pie o las calles peatonales." : ""), true);
  }
  else if (data.plan) {
    planes = { [estilo]: data.plan.etapas };
    ahorroPlan = data.plan.ahorro;
    pintar(data.plan);
  } else if (data.otras) {
    Object.assign(planes, data.otras);
    if (etapasListas) listarOpciones(); // si no, lo hará al pintarse
  }
  else if (!manual && data.total > 3 && data.hechos < data.total) decir(`Buscando el mejor orden… ${data.hechos} de ${data.total}`);
};

// Durante la navegación solo se recalcula la etapa en curso: el orden de las paradas no cambia en marcha.
let nuevaEtapa = null;
const pedirEtapa = (desde, hasta) => new Promise((bien, mal) => {
  nuevaEtapa?.mal(new Error("Se ha pedido otra ruta."));
  nuevaEtapa = { bien, mal, id: ++peticion };
  trabajador.postMessage({ id: peticion, desde, hasta, estilo });
});
// `fuente`: "ruta" o "luego", que son las etapas que esperan mientras se navega. Van aparte para no redibujarlas en marcha.
const dibujar = (fuente, tramos) => mapa.getSource(fuente).setData({ type: "FeatureCollection", features: tramos.map((t) => ({
  type: "Feature", properties: { pie: t.pie }, geometry: { type: "LineString", coordinates: t.linea } })) });

const dibujarOtras = (opciones) => mapa.getSource("otras").setData({ type: "FeatureCollection", features: opciones.flatMap((o) => o.etapas.flatMap((e) => e.tramos.map((t) => ({
  type: "Feature", properties: { estilo: o.estilo }, geometry: { type: "LineString", coordinates: t.linea } })))) });

// --- Rutas para elegir ---
const ESTILO = { recomendada: "Recomendada", rapida: "Más rápida", llana: "Menos cuestas", sinpie: "Menos a pie" };
function listarOpciones() {
  const opciones = planes.recomendada && Object.keys(planes).length > 1 ? alternativas(planes, estilo) : [];
  $("opciones").hidden = opciones.length < 2;
  if (!navegacion.activa) dibujarOtras(opciones.filter((o) => o.estilo !== estilo));
  $("opciones").replaceChildren(...opciones.map((o) => {
    const b = crear("button", { type: "button", textContent: ESTILO[o.estilo] });
    const extra = { llana: `↑ ${Math.round(o.subida)} m`, sinpie: `${metros(o.pie)} a pie` }[o.estilo];
    b.append(crear("small", { textContent: [duracion(o.segundos), extra].filter(Boolean).join(" · ") }));
    b.setAttribute("aria-pressed", o.estilo === estilo);
    b.onclick = () => preferir(o.estilo);
    return b;
  }));
}
// Se cambia de ruta sin volver a calcular: mismas paradas y mismo orden. La elección vale para lo que se calcule después.
function preferir(cual) {
  if (cual === estilo || !planes[cual] || !etapasListas) return;
  estilo = cual;
  // Las otras rutas llegan sin saber a qué parada va cada etapa: es la misma que en la ruta que se ve.
  pintar({ etapas: planes[cual].map((e, k) => ({ ...e, hasta: etapasListas[k].lugar ? k + 1 : 0 })), ahorro: ahorroPlan });
}

// Los datos se renuevan cada semana: si son de hace mucho, algo ha fallado o hace tiempo que no hay conexión.
function fechar(fecha) {
  const dia = new Date(`${fecha}T12:00`), dias = Math.floor((Date.now() - dia) / 864e5);
  if (dias >= 0) $("fecha-mapa").textContent = `Mapa de calles del ${dia.toLocaleDateString("es", { day: "numeric", month: "long" })}${dias > 21 ? `, hace ${dias} días` : ""}.`;
}

let callar;
function decir(texto, error = false) {
  clearTimeout(callar);
  $("mensaje").hidden = !texto;
  $("mensaje").textContent = texto;
  $("mensaje").classList.toggle("error", error);
}
function avisar(texto) { decir(texto); callar = setTimeout(decir, 4000, ""); }

function sinRuta() {
  cargado.then(() => { dibujar("ruta", []); dibujar("luego", []); dibujarOtras([]); });
  $("opciones").hidden = true;
  $("hoja").classList.remove("pendiente");
  $("recorrido").hidden = $("iniciar").hidden = true;
  etapasListas = null;
  for (const id of ["pie", "aviso", "notas", "distancia"]) $(id).textContent = "";
  $("tiempo").textContent = paradas.length === 1 ? "1 parada" : `${paradas.length} paradas`;
}
function desplegar(si) {
  $("detalle").hidden = !si;
  $("viaje").classList.toggle("breve", si); // con el panel abierto no caben las dos listas
  $("asa").setAttribute("aria-expanded", si);
  if (!si) $("hoja").scrollTop = 0;
}

function marcar(l, texto) {
  if (texto === undefined) return new maplibregl.Marker({ element: crear("div", { className: "salida" }) }).setLngLat(l.punto).addTo(mapa);
  return new maplibregl.Marker({ element: crear("div", { className: "numero", textContent: texto }) }).setLngLat(l.punto).addTo(mapa);
}

// Lista y marcas. `datos`: de cada parada, su número y los segundos hasta llegar; sin él, aún por calcular.
function listar(datos) {
  marcas.forEach((m) => m.remove());
  marcas = salida ? [marcar(salida)] : [];
  const nuevas = paradas.map((p, i) => {
    const { numero = i + 1, s } = datos?.get(p) ?? {}, f = fila(p);
    marcas.push(marcar(p, String(numero)));
    f.querySelector(".numero").textContent = numero;
    f.querySelector("small").textContent = s === undefined ? "" : duracion(s);
    return f;
  });
  // Solo se toca la lista si cambia, para no quitar el teclado a quien esté escribiendo en ella.
  if (nuevas.length !== $("paradas").children.length || nuevas.some((f, i) => f !== $("paradas").children[i])) {
    const foco = document.activeElement;
    $("paradas").replaceChildren(...nuevas);
    if (foco !== document.activeElement && $("paradas").contains(foco)) foco.focus();
  }
  $("hoja").hidden = !paradas.length;
  if (!paradas.length) desplegar(false);
  medir();
  $("desde").hidden = !salida && !paradas.length;
  $("parada").placeholder = paradas.length ? "Añadir otra parada" : "¿A dónde vas?";
  $("invertir").hidden = !(salida && paradas.length === 1);
}

// Cada parada conserva su fila mientras exista: asa con el número, dirección editable, minutos hasta llegar y quitar.
const filas = new WeakMap();
function fila(p) {
  if (filas.has(p)) return filas.get(p);
  const li = crear("li", { className: "campo" });
  const coger = crear("button", { type: "button", className: "coger", innerHTML: '<i aria-hidden="true"></i><span class="numero"></span>' });
  coger.setAttribute("aria-label", `Mover ${p.nombre}: arrastra, o usa las flechas arriba y abajo`);
  const campo = crear("input", { type: "search", value: p.nombre, spellcheck: false, enterKeyHint: "search" });
  campo.setAttribute("aria-label", "Dirección de la parada");
  campo.setAttribute("autocorrect", "off");
  preparar(campo, (l) => cambiar(p, l), () => { campo.value = p.nombre; });
  const quitar = crear("button", { type: "button", className: "quitar", textContent: "×" });
  quitar.setAttribute("aria-label", `Quitar ${p.nombre}`);
  quitar.onclick = () => { cerrar(); paradas = paradas.filter((x) => x !== p); calcular(); };
  coger.onkeydown = (e) => {
    const a = paradas.indexOf(p) + ({ ArrowUp: -1, ArrowDown: 1 }[e.key] ?? 0);
    if (a === paradas.indexOf(p)) return;
    e.preventDefault();
    if (a >= 0 && a < paradas.length) mover(p, a);
  };
  coger.onpointerdown = (e) => { if (e.isPrimary && e.button === 0 && paradas.length > 1) arrastrar(e, p, li, coger); };
  li.append(coger, campo, crear("small"), quitar);
  filas.set(p, li);
  return li;
}

// Mientras se arrastra, una ruta recién calculada espera a que se suelte para no mover la lista bajo el dedo.
let suelta = Promise.resolve();
function arrastrar(e, p, li, coger) {
  e.preventDefault();
  cerrar();
  document.activeElement?.blur();
  let soltada;
  suelta = new Promise((ok) => { soltada = ok; });
  const lista = $("paradas"), todas = [...lista.children], de = todas.indexOf(li), alto = li.offsetHeight;
  const y0 = e.clientY + lista.scrollTop, caja = lista.getBoundingClientRect();
  let y = e.clientY, a = de, cuadro;
  coger.setPointerCapture(e.pointerId);
  li.classList.add("cogida");
  lista.classList.add("moviendo");
  const colocar = () => {
    // Cerca de un borde, la lista se desplaza sola.
    lista.scrollTop += y < caja.top + 24 ? -6 : y > caja.bottom - 24 ? 6 : 0;
    const d = Math.max(-de * alto, Math.min((todas.length - 1 - de) * alto, y + lista.scrollTop - y0));
    a = de + Math.round(d / alto);
    todas.forEach((f, i) => {
      const hueco = i > de && i <= a ? -alto : i < de && i >= a ? alto : 0;
      f.style.transform = `translateY(${f === li ? d : hueco}px)`;
    });
  };
  const paso = () => { colocar(); cuadro = requestAnimationFrame(paso); };
  paso();
  const soltar = (vale) => {
    cancelAnimationFrame(cuadro);
    coger.onpointermove = coger.onpointerup = coger.onpointercancel = null;
    li.classList.remove("cogida");
    lista.classList.remove("moviendo");
    for (const f of todas) f.style.transform = "";
    if (vale && a !== de) mover(p, a);
    soltada();
  };
  coger.onpointermove = (m) => { y = m.clientY; };
  coger.onpointerup = () => { colocar(); soltar(true); };
  coger.onpointercancel = () => soltar(false);
}

// Un punto tocado en el mapa se llama como la calle y el número más próximos en cuanto se saben.
// Sin conexión se queda como "Punto del mapa" y se vuelve a intentar al recuperarla.
const PUNTO = "Punto del mapa";
async function bautizar(l, direccion = direccionDe(l.punto)) {
  const nombre = await direccion;
  if (!nombre) return;
  l.nombre = nombre;
  if (l === salida && activo !== $("origen")) $("origen").value = nombre;
  if (!paradas.includes(l)) return guardar();
  const [coger, campo, , quitar] = fila(l).children;
  if (activo !== campo) campo.value = nombre;
  coger.setAttribute("aria-label", `Mover ${nombre}: arrastra, o usa las flechas arriba y abajo`);
  quitar.setAttribute("aria-label", `Quitar ${nombre}`);
  etapasListas?.forEach((e, n) => {
    if (e.lugar !== l) return;
    e.nombre = nombre;
    $("pasos").querySelectorAll("h3")[n].textContent = `${n + 1}. ${nombre}`;
  });
  guardar();
}
const bautizarPendientes = () => { for (const l of [salida, ...paradas]) if (l?.nombre === PUNTO) bautizar(l); };
addEventListener("online", bautizarPendientes);

function salirDe(l) {
  salida = l;
  $("origen").value = l?.nombre ?? "";
  calcular();
}

function añadir(l) {
  $("parada").value = "";
  if (paradas.some((p) => p.punto.join() === l.punto.join())) return avisar("Esa parada ya está en la lista.");
  if (paradas.length === MAX_PARADAS) return avisar(`Como máximo, ${MAX_PARADAS} paradas. Quita alguna para añadir otra.`);
  paradas = [...paradas, l];
  calcular();
}
function cambiar(p, l) {
  if (paradas.some((x) => x !== p && x.punto.join() === l.punto.join())) return avisar("Esa parada ya está en la lista.");
  paradas = paradas.map((x) => x === p ? l : x);
  calcular();
}
function mover(p, a) {
  paradas = paradas.filter((x) => x !== p).toSpliced(a, 0, p);
  manual = true;
  calcular();
}
$("mejorar").onclick = () => { manual = false; calcular(); };

function calcular() {
  peticion++;
  if (paradas.length < 2) manual = false;
  if (!paradas.length) { estilo = ajustes.estilo; $("volver").checked = ajustes.volver; }
  planes = {};
  $("mejorar").hidden = !manual;
  $("mejorar").textContent = "Usar el orden más rápido";
  nuevaEtapa = null;
  listar();
  guardar();
  etapasListas = null;
  $("iniciar").hidden = true;
  const lista = salida && paradas.length > 0;
  // Sin lugares, el mensaje solo sirve para que abandone el cálculo anterior.
  trabajador.postMessage({ id: peticion, lugares: lista ? [salida, ...paradas] : null, volver: $("volver").checked, fijo: manual, estilo });
  decir("");
  if (!lista) {
    sinRuta();
    if (salida || paradas.length) mapa.easeTo({ center: (salida ?? paradas.at(-1)).punto, zoom: Math.max(mapa.getZoom(), 14) });
    return;
  }
  // La ruta anterior sigue a la vista, atenuada, hasta tener la nueva.
  if ($("distancia").textContent) $("hoja").classList.add("pendiente");
  callar = setTimeout(decir, 400, "Calculando la ruta…");
}
$("volver").onchange = calcular;

async function pintar({ etapas, ahorro }) {
  const pedida = peticion;
  await Promise.all([cargado, suelta]);
  if (pedida !== peticion) return;
  const tramos = etapas.flatMap((e) => e.tramos), suma = (l, c) => l.reduce((n, x) => n + x[c], 0);
  const nombre = (e) => e.hasta ? paradas[e.hasta - 1].nombre : "Vuelta a la salida";
  dibujar("ruta", tramos);
  dibujar("luego", []);
  const mejora = manual && ahorro.c >= 60;
  $("mejorar").hidden = !mejora;
  if (mejora) {
    const minutos = Math.round(ahorro.s / 60), subida = Math.round(ahorro.alto);
    const signo = (n) => n > 0 ? "menos" : "más";
    $("mejorar").textContent = `Mejor orden: ${[minutos && `${duracion(Math.abs(ahorro.s))} ${signo(minutos)}`, Math.abs(subida) >= 5 && `${Math.abs(subida)} m ${signo(subida)} de subida`].filter(Boolean).join(", ")}`;
  }
  etapasListas = etapas.map((e) => ({ ...e, nombre: nombre(e), lugar: e.hasta ? paradas[e.hasta - 1] : null, punto: (e.hasta ? paradas[e.hasta - 1] : salida).punto }));

  let reloj = 0;
  const datos = new Map(etapasListas.map((e, k) => [e.lugar, { s: reloj += e.segundos, numero: k + 1 }]));
  paradas = etapasListas.filter((e) => e.lugar).map((e) => e.lugar);
  guardar();
  listar(datos);
  $("tiempo").textContent = duracion(reloj);
  const subida = Math.round(suma(etapas, "subida"));
  $("distancia").textContent = metros(suma(etapas, "metros")) + (subida >= 5 ? ` · ↑ ${subida} m` : "");
  const pie = tramos.filter((t) => t.pie && t.m >= 15);
  $("pie").textContent = pie.length ? `${metros(suma(pie, "m"))} a pie empujando, en ${pie.length} ${pie.length === 1 ? "trozo" : "trozos"}` : "";
  const avisos = [], notas = paradas.length > 1 ? ["Los tiempos no incluyen lo que tardes en cada entrega."] : [];
  if (etapas[0].piePrincipio > 150) avisos.push(`Desde la salida no se puede circular: anda ${metros(etapas[0].piePrincipio)} hasta empezar.`);
  for (const e of etapasListas) if (e.pieFinal > 150) {
    const ultima = e.tramos.filter((t) => !t.pie).at(-1);
    avisos.push(`${e.lugar ? `A «${e.nombre}»` : "A la salida, a la vuelta,"} no se puede llegar circulando: baja en ${ultima.nombre || "el punto marcado"} y anda ${metros(e.pieFinal)}.`);
  }
  if (tramos.some((t) => t.tipo === "peatonal")) notas.push("Pasa por calles peatonales: 10 km/h como máximo y prioridad al peatón.");
  $("aviso").textContent = avisos.join(" ");
  if (semaforos.n >= 20) notas.push(`Semáforos: ${Math.round(ritmoSemaforos(semaforos))} s de media según tus trayectos.`);
  $("notas").textContent = notas.join(" ");
  listarOpciones();

  $("pasos").replaceChildren(...etapasListas.flatMap((e, n) => {
    const titulo = crear("li");
    titulo.append(crear("h3", { textContent: e.lugar ? `${n + 1}. ${e.nombre}` : e.nombre }));
    return [titulo, ...pasos(e.tramos)];
  }));
  decir("");
  avisarCaducados();
  $("hoja").classList.remove("pendiente");
  $("recorrido").hidden = $("iniciar").hidden = false;
  plegarCreditos();
  const caja = new maplibregl.LngLatBounds();
  for (const l of [salida, ...paradas]) caja.extend(l.punto);
  for (const t of tramos) for (const p of t.linea) caja.extend(p);
  const ancho = innerWidth >= 700;
  mapa.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
  mapa.fitBounds(caja, { maxZoom: 17, bearing: 0, pitch: 0, padding: ancho ? { top: 40, right: 60, bottom: 40, left: 450 }
    : { top: Math.min($("arriba").offsetHeight + 45, innerHeight - $("hoja").offsetHeight - 175), right: 45, bottom: $("hoja").offsetHeight + 35, left: 45 } });
}

function pasos(tramos) {
  const grupos = [];
  for (const t of tramos) {
    const nombre = t.pie ? "A pie, empujando el patinete" : t.nombre || TIPOS[t.tipo], g = grupos.at(-1);
    if (g?.nombre === nombre) g.m += t.m;
    else if (t.m >= 5 || t.pie) grupos.push({ nombre, pie: t.pie, m: t.m, punto: t.linea[0] });
  }
  return grupos.map((g) => {
    const b = crear("button", { type: "button", className: g.pie ? "pie" : "" });
    b.append(crear("span", { textContent: g.nombre }), crear("small", { textContent: metros(g.m) }));
    b.onclick = () => mapa.easeTo({ center: g.punto, zoom: 17 });
    const li = crear("li");
    li.append(b);
    return li;
  });
}

// --- Buscador ---
// `activo`: campo en el que se escribe. `elecciones`: qué hacer en cada campo al elegir una dirección o al dejarlo.
let espera, corte, activo;
const elecciones = new WeakMap();
function cerrar() {
  clearTimeout(espera);
  espera = null;
  corte?.abort();
  $("sugerencias").hidden = true;
  $("viaje").classList.remove("buscando");
  if (anotando) {
    activo.placeholder = anotando.placeholder;
    activo.value = activo === $("origen") ? salida?.nombre ?? "" : "";
    anotando = null;
  }
  elecciones.get(activo)?.dejar();
}
// Al salir los resultados, solo se ven ellos y el campo que se está escribiendo.
function resultados(...hijos) {
  $("sugerencias").replaceChildren(...hijos);
  $("sugerencias").hidden = false;
  for (const c of $("viaje").querySelectorAll(".campo")) c.classList.toggle("activo", c.contains(activo));
  $("viaje").classList.add("buscando");
}
const nota = (texto) => resultados(crear("p", { textContent: texto }));

function opcion(l, alElegir) {
  const b = crear("button", { type: "button", textContent: l.nombre }), li = crear("li");
  b.append(crear("small", { textContent: l.detalle }));
  b.onclick = alElegir;
  li.append(b);
  return li;
}

// --- Casa y favoritos ---
// Se guardan solo en este dispositivo: la web es pública y las direcciones no deben estar en ella.
// anotando: se está escribiendo la dirección de casa o de un favorito en el campo activo; con `lugar`, ya solo falta su nombre.
let casa = null, favoritos = [], anotando = null;
const MAX_FAVORITOS = 20;
try { const l = JSON.parse(localStorage.getItem("favoritos")); if (Array.isArray(l)) favoritos = l.filter((f) => Array.isArray(f?.punto)); } catch { /* sin almacenamiento */ }
try { const c = JSON.parse(localStorage.getItem("casa")); if (Array.isArray(c?.punto)) casa = c; } catch { /* sin almacenamiento */ }
function filaCasa(campo) {
  if (!casa) return opcion({ nombre: "Añadir casa", detalle: "Se guarda solo en este dispositivo" }, () => anotar(campo));
  const li = opcion(casa, () => { cerrar(); elegir(campo, { nombre: casa.nombre, punto: casa.punto }); });
  const otra = crear("button", { type: "button", className: "cambiar", textContent: "Cambiar" });
  otra.setAttribute("aria-label", "Cambiar la dirección de casa");
  otra.onclick = () => anotar(campo);
  li.className = "casa";
  li.append(otra);
  return li;
}
function filaFavorito(campo, f) {
  const li = opcion(f, () => { cerrar(); elegir(campo, { nombre: f.nombre, punto: f.punto }); });
  const borrar = crear("button", { type: "button", className: "borrar", textContent: "×" });
  borrar.setAttribute("aria-label", `Quitar ${f.nombre} de favoritos`);
  borrar.onclick = () => { guardarFavoritos(favoritos.filter((x) => x !== f)); li.remove(); };
  li.className = "casa";
  li.append(borrar);
  return li;
}
function ofrecerSitios(campo) {
  $("sugerencias").replaceChildren(filaCasa(campo), ...favoritos.map((f) => filaFavorito(campo, f)),
    ...(favoritos.length < MAX_FAVORITOS ? [opcion({ nombre: "Añadir favorito", detalle: "Almacén, trabajo, un cliente habitual…" }, () => anotar(campo, true))] : []));
  $("sugerencias").hidden = false;
}
function guardarFavoritos(l) {
  favoritos = l;
  try { localStorage.setItem("favoritos", JSON.stringify(l)); return true; } catch { avisar("No se ha podido guardar: se perderá al cerrar."); return false; }
}
// Segundo paso de un favorito: con la dirección ya elegida, cómo se llama.
function nombrar(campo) {
  const { lugar, cambia, alGuardar } = anotando, nombre = campo.value.trim();
  resultados(opcion({ nombre: `Guardar como «${nombre || lugar.nombre}»`, detalle: nombre ? lugar.nombre : "O escribe antes un nombre corto" }, () => {
    const f = { nombre: nombre || lugar.nombre, detalle: nombre ? lugar.nombre : "", punto: lugar.punto };
    if (guardarFavoritos(cambia ? favoritos.map((x) => x === cambia ? f : x) : [...favoritos, f])) avisar("Favorito guardado en este dispositivo.");
    cerrar();
    alGuardar(campo);
  }));
}
// `cambia`: favorito al que sustituye. `alGuardar(campo)`: a dónde se vuelve después.
function anotar(campo, favorito = false, cambia = null, alGuardar = ofrecerSitios) {
  activo = campo;
  anotando = { placeholder: campo.placeholder, favorito, cambia, alGuardar };
  campo.value = "";
  campo.placeholder = favorito ? "Dirección del favorito" : "Dirección de tu casa";
  campo.focus();
  nota("Escribe calle, número y municipio, y elígela.");
}
function guardarCasa(campo, l, alGuardar) {
  casa = { nombre: "Casa", detalle: l.nombre, punto: l.punto };
  try { localStorage.setItem("casa", JSON.stringify(casa)); avisar("Casa guardada en este dispositivo."); } catch { avisar("No se ha podido guardar: se perderá al cerrar."); }
  alGuardar(campo);
}

async function sugerir(campo) {
  const texto = campo.value.trim();
  espera = null;
  corte?.abort();
  corte = new AbortController();
  const { signal } = corte;
  if (!anotando && texto.toLowerCase() === "casa") return resultados(filaCasa(campo));
  nota("Buscando…");
  // Lo guardado por el usuario va delante y sale aunque falle la búsqueda.
  const propios = anotando ? [] : [casa, ...favoritos].filter((f) => f && llano(f.nombre).startsWith(llano(texto)))
    .map((f) => f === casa ? filaCasa(campo) : filaFavorito(campo, f));
  try {
    // Se ordena desde la última parada, que es donde estarás; si no hay, desde la salida o lo que se ve en el mapa.
    const desde = campo === $("origen") ? null : (paradas.at(-1) ?? salida)?.punto;
    const lista = await buscar(texto, signal, desde ?? mapa.getCenter().toArray(), !!desde);
    if (!lista.length && !propios.length) return nota("Sin resultados. Prueba con otro nombre, o con calle, número y municipio.");
    resultados(...propios, ...lista.map((l) => opcion(l, () => {
      if (anotando?.favorito) {
        anotando.lugar = l;
        campo.value = anotando.cambia?.nombre ?? "";
        campo.placeholder = "Ponle un nombre";
        campo.focus();
        return nombrar(campo);
      }
      const usar = anotando ? guardarCasa : elegir, alGuardar = anotando?.alGuardar;
      cerrar();
      usar(campo, l, alGuardar);
    })));
  } catch (e) {
    if (signal.aborted) return;
    if (propios.length) resultados(...propios); else nota(e.message);
  }
}
function elegir(campo, l) {
  document.activeElement?.blur();
  elecciones.get(campo).elegir(l);
  if (!salida) salirDeAqui(); else if (!paradas.length) $("parada").focus();
}
function preparar(campo, elegir, dejar = () => {}) {
  elecciones.set(campo, { elegir, dejar });
  campo.onfocus = () => { if (activo !== campo) cerrar(); activo = campo; campo.select(); if (!anotando) ofrecerSitios(campo); };
  campo.oninput = () => {
    clearTimeout(espera);
    espera = null;
    corte?.abort();
    activo = campo;
    if (anotando?.lugar) return nombrar(campo);
    if (!$("viaje").classList.contains("buscando")) $("sugerencias").hidden = true;
    if (campo.value.trim().length >= 3) espera = setTimeout(sugerir, 450, campo);
    else { $("sugerencias").hidden = true; $("viaje").classList.remove("buscando"); }
  };
}
preparar($("origen"), salirDe);
preparar($("parada"), añadir);
$("origen").addEventListener("input", () => {
  if (salida && !anotando) { const texto = $("origen").value; salirDe(null); $("origen").value = texto; }
});
// Con los botes del patinete, el iPhone cree que se agita el móvil y pregunta si «Deshacer texto escrito». Safari olvida lo
// escrito en toda la página cuando se cierra un marco cualquiera, así que se abre y se cierra uno vacío.
function olvidarEscrito() {
  const marco = crear("iframe", { hidden: true });
  document.body.append(marco);
  marco.remove();
}
document.addEventListener("focusout", () => setTimeout(olvidarEscrito));
$("viaje").onsubmit = (e) => {
  e.preventDefault();
  const primera = $("sugerencias").querySelector("button");
  // Con texto recién escrito, lo que se ve aún es de la búsqueda anterior.
  if (!espera && !$("sugerencias").hidden && primera) primera.click();
  else if (activo && (anotando || !(activo === $("origen") && salida)) && activo.value.trim().length >= 3) { clearTimeout(espera); sugerir(activo); }
};
$("invertir").onclick = () => {
  cerrar();
  const [antes] = paradas;
  paradas = [salida];
  salirDe(antes);
};

// --- Ubicación y navegación ---
// Sin salida elegida se sale de donde estés; si no se puede saber, se escribe.
function salirDeAqui() {
  const escribir = () => { if (!salida && paradas.length) { decir("Escribe desde dónde sales."); $("origen").focus(); } };
  if (!navigator.geolocation) return escribir();
  decir("Buscando tu ubicación…");
  navigator.geolocation.getCurrentPosition(({ coords: c }) => {
    if (!salida && paradas.length && !$("origen").value) salirDe({ nombre: "Tu ubicación", punto: [c.longitude, c.latitude] });
  }, escribir, { enableHighAccuracy: true, maximumAge: 15000, timeout: 8000 });
}

// Lo que se espera en los semáforos, medido al navegar: solo se guardan dos números, segundos y semáforos.
let semaforos = { s: 0, n: 0 };
try { semaforos = sumarSemaforos(semaforos, ...["s", "n"].map((k) => JSON.parse(localStorage.getItem("semaforos"))[k])); } catch { /* nada medido */ }
const enviarSemaforos = () => trabajador.postMessage({ semaforo: ritmoSemaforos(semaforos) });
enviarSemaforos();
trabajador.postMessage({ ajustes });

const navegacion = crearNavegacion({
  mapa, dibujar, pedirEtapa, avisar, metros, duracion, simulador, ajustes,
  alEntregar(l) {
    paradas = paradas.filter((p) => p !== l);
    // Si la página se recarga a medio reparto, se sigue desde la última entrega y no desde el principio.
    if (l && !$("volver").checked) { salida = l; $("origen").value = l.nombre; }
    guardar();
    listar(new Map(etapasListas.map((e, k) => [e.lugar, { numero: k + 1 }])));
  },
  // Vale para lo que se calcule a partir de ahora; la ruta en curso no se toca.
  alMedir(segundosParado, cuantos) {
    semaforos = sumarSemaforos(semaforos, segundosParado, cuantos);
    try { localStorage.setItem("semaforos", JSON.stringify(semaforos)); } catch { /* sin almacenamiento */ }
    enviarSemaforos();
  },
  alTerminar(punto, completo) {
    // Si queda reparto, se sigue desde donde estás, salvo que haya que volver a la salida.
    if (completo) { paradas = []; salirDe(null); avisar("Reparto terminado."); }
    else if (punto && !$("volver").checked) salirDe({ nombre: "Tu ubicación", punto });
    else calcular();
  },
});
$("iniciar").onclick = () => {
  if (!etapasListas) return;
  cerrar();
  document.activeElement?.blur();
  olvidarEscrito();
  desplegar(false);
  globo?.remove();
  cerrarTramo();
  cerrarEvitados();
  dibujarOtras([]);
  navegacion.empezar(etapasListas);
};
$("desviar").hidden = !simulador;
$("desviar").onclick = () => simulador.desviar();

// La lista sobrevive a una recarga y a que el móvil cierre la app. Son direcciones de clientes: se borra al quedarse
// sin paradas y a las 12 horas del último cambio.
let guardado = ""; // sin la hora: volver a abrir la app o recalcular no alarga el plazo
function guardar() {
  const reparto = { salida, paradas, volver: $("volver").checked, manual, estilo }, texto = paradas.length ? JSON.stringify(reparto) : "";
  if (texto === guardado) return;
  guardado = texto;
  try {
    if (texto) localStorage.setItem("reparto", JSON.stringify({ ...reparto, hora: Date.now() }));
    else localStorage.removeItem("reparto");
  } catch { /* sin almacenamiento */ }
}
function recuperar() {
  try {
    // Hasta diciembre de 2026 se guardaba en sessionStorage, sin hora.
    const viejo = sessionStorage.getItem("reparto");
    sessionStorage.removeItem("reparto");
    if (viejo && !localStorage.getItem("reparto")) localStorage.setItem("reparto", JSON.stringify({ ...JSON.parse(viejo), hora: Date.now() }));
  } catch { /* nada que pasar */ }
  try {
    const r = repartoVigente(localStorage.getItem("reparto"));
    if (!r) return localStorage.removeItem("reparto");
    paradas = r.paradas;
    manual = Boolean(r.manual);
    if (r.estilo in ESTILO) estilo = r.estilo;
    $("volver").checked = r.volver;
    guardado = JSON.stringify({ salida: r.salida, paradas, volver: $("volver").checked, manual, estilo });
    salirDe(r.salida);
    bautizarPendientes();
  } catch { /* nada que recuperar */ }
}

// --- Tramos marcados ---
// Se guardan en este dispositivo: solo la calle y el motivo, nunca direcciones de clientes. Los cortes caducan solos.
let marcados = [], elegido = null;
try { const l = JSON.parse(localStorage.getItem("tramos-marcados")); if (Array.isArray(l)) marcados = l; } catch { /* sin almacenamiento */ }
const pintarMarcados = () => cargado.then(() => mapa.getSource("marcados").setData({ type: "FeatureCollection",
  features: [...marcados, ...(elegido ? [{ ...elegido, elegido: true }] : [])].map((m) => ({
    type: "Feature", properties: { clave: m.clave, elegido: Boolean(m.elegido), abre: Boolean(m.arreglo) && m.arreglo !== "no" }, geometry: { type: "LineString", coordinates: m.linea } })) }));

const motivo = (m) => m.cortada ? "Cortado" : { doble: "Doble sentido", ida: "Un solo sentido", vuelta: "Un solo sentido" }[m.arreglo] ?? "No se puede circular";
const caducidad = (m) => { const d = diasRestantes(m); return d === Infinity ? "no caduca" : d === 1 ? "queda 1 día" : `quedan ${d} días`; };
function elegirTramo(t) {
  if (!t) return avisar("Aquí no hay ninguna calle.");
  const marca = marcados.find((m) => m.clave === t.clave);
  elegido = t;
  cerrarEvitados();
  $("tramo-nombre").textContent = t.nombre || TIPOS[t.tipo];
  $("tramo-datos").textContent = marca ? `${motivo(marca)}. Marcado el ${new Date(marca.fecha).toLocaleDateString("es")}; ${caducidad(marca)}.`
    : t.ida || t.vuelta ? `${metros(t.metros)}, entre dos cruces, ${t.ida && t.vuelta ? "de doble sentido" : "de un solo sentido"}. Si está cortado, se evitará 14 días.`
      : `${metros(t.metros)}, entre dos cruces. La app no pasa por aquí.`;
  $("tramo-marcar").hidden = Boolean(marca) || !(t.ida || t.vuelta);
  $("marcar-abierto").hidden = Boolean(marca) || t.ida || t.vuelta;
  $("tramo-sentidos").hidden = true;
  $("quitar-marca").hidden = !marca;
  $("renovar-marca").hidden = !marca?.cortada;
  $("tramo").hidden = false;
  pintarMarcados();
}
function cerrarTramo() {
  elegido = null;
  $("tramo").hidden = true;
  pintarMarcados();
}
function guardarMarcados(lista) {
  marcados = lista;
  try { localStorage.setItem("tramos-marcados", JSON.stringify(marcados)); } catch { avisar("No se ha podido guardar: la marca se perderá al cerrar."); }
  listarEvitados();
}
function cambiarMarcados(lista) {
  guardarMarcados(lista);
  trabajador.postMessage({ marcas: marcados });
  cerrarTramo();
  if (navegacion.activa) navegacion.rehacer(); else if (paradas.length) calcular();
}
const marcarTramo = (cortada, arreglo = "no") => {
  const { clave, nombre, tipo, metros: m, linea } = elegido;
  cambiarMarcados([...marcados, { clave, nombre, tipo, metros: m, linea, cortada, arreglo, fecha: Date.now() }]);
};
$("marcar-cortado").onclick = () => marcarTramo(true);
$("marcar-mal").onclick = () => marcarTramo(false);
// Las flechas apuntan hacia donde va la calle en la pantalla, para no tener que saber qué sentido es cuál.
$("marcar-abierto").onclick = $("marcar-sentido").onclick = () => {
  const { linea, ida, vuelta } = elegido, giro = rumbo(linea[0], linea.at(-1)) - mapa.getBearing();
  $("tramo-marcar").hidden = $("marcar-abierto").hidden = true;
  $("tramo-sentidos").hidden = false;
  for (const b of $("tramo-sentidos").children) {
    b.hidden = b.dataset.arreglo === (ida && vuelta ? "doble" : ida ? "ida" : vuelta ? "vuelta" : "");
    b.firstElementChild.style.transform = `rotate(${giro}deg)`;
    b.onclick = () => marcarTramo(false, b.dataset.arreglo);
  }
};
$("quitar-marca").onclick = () => cambiarMarcados(marcados.filter((m) => m.clave !== elegido.clave));
$("renovar-marca").onclick = () => {
  guardarMarcados(marcados.map((m) => m.clave === elegido.clave ? { ...m, fecha: Date.now() } : m));
  cerrarTramo();
  avisar("Se evitará 14 días más.");
};
$("cancelar-tramo").onclick = cerrarTramo;
$("cortado").onclick = () => {
  const p = navegacion.delante();
  if (p) trabajador.postMessage({ tramoEn: p }); else avisar("Aún no hay señal GPS.");
};

// Botón del mapa con el número de tramos marcados y su lista.
function listarEvitados() {
  $("evitados").hidden = !marcados.length;
  $("evitados").lastElementChild.textContent = marcados.length;
  $("evitados").setAttribute("aria-label", `Tramos marcados: ${marcados.length}`);
  if (!marcados.length) cerrarEvitados();
  $("lista-evitados").querySelector("ul").replaceChildren(...marcados.map((m) => {
    const nombre = m.nombre || TIPOS[m.tipo], fecha = new Date(m.fecha).toLocaleDateString("es", { day: "numeric", month: "short" });
    const ver = crear("button", { type: "button", className: "ver", textContent: nombre });
    ver.append(crear("small", { textContent: `${motivo(m)} · ${fecha} · ${m.enviado ? "enviado" : caducidad(m)}` }));
    ver.onclick = () => {
      elegirTramo(m);
      mapa.easeTo({ center: m.linea[m.linea.length >> 1], zoom: 16, offset: [0, -innerHeight * .1] }); // por encima de la ficha
    };
    const quitar = crear("button", { type: "button", className: "quitar", textContent: "×" });
    quitar.setAttribute("aria-label", `Quitar la marca de ${nombre}`);
    quitar.onclick = () => { cambiarMarcados(marcados.filter((x) => x !== m)); if (marcados.length) $("cerrar-evitados").focus(); };
    const li = crear("li");
    li.append(ver, quitar);
    return li;
  }));
  // Los cortes son pasajeros: solo se envía lo que está mal en el mapa. Lo aplica generador/correcciones.py cada semana.
  const avisos = marcados.filter((m) => !m.cortada), nuevos = avisos.filter((m) => !m.enviado), lote = (nuevos.length ? nuevos : avisos).slice(0, 40);
  $("nota-avisos").hidden = $("enviar-avisos").hidden = !lote.length;
  $("enviar-avisos").textContent = !nuevos.length ? "Volver a enviar" : lote.length === 1 ? "Enviar 1 aviso" : `Enviar ${lote.length} avisos`;
  $("enviar-avisos").href = `${REPOSITORIO}/issues/new?${new URLSearchParams({ title: "Avisos del mapa",
    body: lote.map((m) => `- \`${m.clave}\` ${m.arreglo ?? "no"} · ${m.nombre || TIPOS[m.tipo]}`).join("\n") })}`;
  // Después de abrir el enlace, que si no cambiaría antes de usarse.
  $("enviar-avisos").onclick = () => setTimeout(() => guardarMarcados(marcados.map((m) => lote.includes(m) ? { ...m, enviado: true } : m)));
}
function cerrarEvitados() { $("lista-evitados").hidden = true; }
function verEvitados() {
  despejar();
  listarEvitados(); // los días que quedan, al día
  $("lista-evitados").hidden = false;
  $("cerrar-evitados").focus();
}
$("evitados").onclick = verEvitados;
$("cerrar-evitados").onclick = () => { cerrarEvitados(); $("evitados").focus(); };

// Quita los cortes caducados. El aviso espera a que la ruta esté calculada, para que su mensaje no lo tape.
let caducados = 0;
function caducarMarcados() {
  const quedan = marcados.filter((m) => diasRestantes(m) > 0), n = marcados.length - quedan.length;
  caducados += n;
  if (n) cambiarMarcados(quedan);
  return n;
}
function avisarCaducados() {
  if (!caducados || (salida && paradas.length && !etapasListas)) return;
  avisar(caducados === 1 ? "Un tramo cortado ha caducado: ya no se evita." : `${caducados} tramos cortados han caducado: ya no se evitan.`);
  caducados = 0;
}

// --- Ajustes ---
// Cierra lo que esté abierto sobre el mapa.
function despejar() {
  cerrar();
  globo?.remove();
  cerrarTramo();
  cerrarEvitados();
  desplegar(false);
}
const controles = [...$("ajustes").querySelectorAll("[data-ajuste]")];
const guardarAjustes = () => { try { localStorage.setItem("ajustes", JSON.stringify(ajustes)); } catch { /* sin almacenamiento */ } };
const agrandar = () => document.documentElement.classList.toggle("grande", ajustes.grande);
let alAbrir; // cómo estaban al abrir la pantalla: la ruta se rehace una sola vez, al cerrarla
for (const c of controles) c.onchange = () => {
  const k = c.dataset.ajuste;
  ajustes[k] = c.type === "checkbox" ? c.checked : OPCIONES[k].find((v) => String(v) === c.value);
  guardarAjustes();
  if (k === "grande") agrandar();
  if (k === "ritmo") navegacion.voz.decir("En 100 metros, gira a la derecha.", true);
};
$("con-voz").onchange = () => navegacion.voz.activar($("con-voz").checked);
$("con-voz").parentElement.hidden = $("ajustes").querySelector("[data-ajuste=ritmo]").parentElement.hidden = !navegacion.voz.disponible;

function abrirAjustes() {
  despejar();
  document.activeElement?.blur();
  alAbrir = { ...ajustes };
  for (const c of controles) if (c.type === "checkbox") c.checked = ajustes[c.dataset.ajuste]; else c.value = String(ajustes[c.dataset.ajuste]);
  $("con-voz").checked = navegacion.voz.activada;
  $("ver-marcados").disabled = !marcados.length;
  $("ver-marcados").textContent = marcados.length ? `Tramos marcados: ${marcados.length}` : "Sin tramos marcados: mantén pulsado el mapa para marcar uno";
  preguntar(false);
  listarSitios();
  $("ajustes").showModal();
  $("ajustes").scrollTop = 0;
}
$("abrir-ajustes").onclick = abrirAjustes;
$("cerrar-ajustes").onclick = () => $("ajustes").close();
$("ajustes").onclick = (e) => { if (e.target === $("ajustes")) $("ajustes").close(); }; // fuera de la pantalla, en el ordenador
$("ajustes").addEventListener("close", () => {
  const cambia = (...claves) => claves.some((k) => ajustes[k] !== alAbrir[k]);
  if (cambia("pie", "peatonales", "velocidad")) trabajador.postMessage({ ajustes });
  if (cambia("estilo")) estilo = ajustes.estilo;
  if (cambia("volver")) $("volver").checked = ajustes.volver;
  if (paradas.length && cambia("estilo", "pie", "peatonales", "velocidad", "volver")) calcular();
});
$("ver-marcados").onclick = () => { $("ajustes").close(); verEvitados(); };

// Casa y favoritos: la dirección se escribe en el buscador y al guardarla se vuelve aquí.
function listarSitios() {
  const escribir = (...que) => { $("ajustes").close(); anotar($("parada"), ...que, abrirAjustes); };
  const sitio = (l, cambiar, quitar) => {
    const li = crear("li"), texto = crear("span", { textContent: l.nombre });
    if (l.detalle) texto.append(crear("small", { textContent: l.detalle }));
    const otro = crear("button", { type: "button", className: "cambiar", textContent: "Cambiar", onclick: cambiar });
    const fuera = crear("button", { type: "button", className: "quitar", textContent: "×", onclick: () => { quitar(); listarSitios(); $("cerrar-ajustes").focus(); } });
    otro.setAttribute("aria-label", `Cambiar ${l.nombre}`);
    fuera.setAttribute("aria-label", `Borrar ${l.nombre}`);
    li.append(texto, otro, fuera);
    return li;
  };
  const nuevo = (texto, onclick) => {
    const li = crear("li");
    li.append(crear("button", { type: "button", className: "nuevo", textContent: texto, onclick }));
    return li;
  };
  $("sitios").replaceChildren(
    casa ? sitio(casa, () => escribir(false, null), () => { casa = null; try { localStorage.removeItem("casa"); } catch { /* sin almacenamiento */ } })
      : nuevo("Añadir casa", () => escribir(false, null)),
    ...favoritos.map((f) => sitio(f, () => escribir(true, f), () => guardarFavoritos(favoritos.filter((x) => x !== f)))),
    ...(favoritos.length < MAX_FAVORITOS ? [nuevo("Añadir favorito", () => escribir(true, null))] : []));
}

function preguntar(si) {
  $("seguro").hidden = !si;
  $("borrar-todo").hidden = si;
  if (si) { $("seguro").scrollIntoView({ block: "nearest" }); $("no-borrar").focus(); }
}
$("borrar-todo").onclick = () => preguntar(true);
$("no-borrar").onclick = () => { preguntar(false); $("borrar-todo").focus(); };
$("si-borrar").onclick = async () => {
  // Una por una: otras webs de la misma dirección comparten el almacenamiento.
  try { for (const k of ["ajustes", "casa", "favoritos", "mapa-ofrecido", "noche", "reparto", "semaforos", "tramos-marcados", "voz"]) localStorage.removeItem(k); } catch { /* sin almacenamiento */ }
  try { await borrarMapa(); } catch { /* sin mapa guardado */ }
  location.reload();
};
agrandar();
$("volver").checked = ajustes.volver;

$("vaciar").onclick = () => { paradas = []; salirDe(null); };

// Panel: se abre tocando la cabecera o arrastrándola.
let agarre = null, arrastrado = false;
$("asa").onpointerdown = (e) => { agarre = e.clientY; arrastrado = false; $("asa").setPointerCapture(e.pointerId); };
$("asa").onpointerup = (e) => {
  const d = e.clientY - agarre;
  if (Math.abs(d) > 20) { arrastrado = true; desplegar(d < 0); }
};
$("asa").onclick = () => { if (!arrastrado) desplegar($("detalle").hidden); arrastrado = false; };

mapa.on("click", (e) => {
  if (pulsado) { pulsado = false; return; }
  globo?.remove();
  cerrarEvitados();
  cerrar();
  document.activeElement?.blur();
  const { x, y } = e.point;
  const [marca] = mapa.getLayer("marcados") ? mapa.queryRenderedFeatures([[x - 12, y - 12], [x + 12, y + 12]], { layers: ["marcados"] }) : [];
  if (marca && !elegido) return elegirTramo(marcados.find((m) => m.clave === marca.properties.clave));
  const [otra] = !navegacion.activa && mapa.getLayer("otras") ? mapa.queryRenderedFeatures([[x - 10, y - 10], [x + 10, y + 10]], { layers: ["otras"] }) : [];
  if (otra) preferir(otra.properties.estilo);
});

// Mantener pulsado el mapa (o clic derecho) para elegir un punto.
let pulsacion, pulsado = false; // pulsado: el menú acaba de salir y al levantar el dedo no debe cerrarse
const soltar = () => clearTimeout(pulsacion);
mapa.on("touchstart", (e) => {
  soltar();
  pulsado = false;
  if (e.points.length === 1) pulsacion = setTimeout(() => { pulsado = true; elegirPunto(e.lngLat); }, 500);
});
for (const t of ["touchend", "touchcancel", "touchmove", "movestart"]) mapa.on(t, soltar);
mapa.on("contextmenu", (e) => { soltar(); elegirPunto(e.lngLat); });

let globo;
function elegirPunto(punto) {
  if (navegacion.activa) return;
  cerrar();
  globo?.remove();
  const caja = crear("div"), titulo = crear("p", { textContent: "Buscando la dirección…" });
  caja.append(titulo);
  const direccion = direccionDe(punto.toArray());
  let nombre = null;
  direccion.then((d) => { nombre = d; titulo.textContent = d ?? PUNTO; });
  globo = new maplibregl.Popup({ closeButton: false, closeOnClick: false, maxWidth: "none" }).setLngLat(punto).setDOMContent(caja).addTo(mapa);
  for (const [cual, texto] of [["origen", "Salir de aquí"], ["parada", "Añadir parada"]]) {
    const b = crear("button", { type: "button", textContent: texto });
    b.onclick = () => { globo.remove(); const l = { nombre: nombre ?? PUNTO, punto: punto.toArray() }; elegir($(cual), l); if (!nombre) bautizar(l, direccion); };
    caja.append(b);
  }
  const b = crear("button", { type: "button", textContent: "Cortado o mal en el mapa" });
  b.onclick = () => { globo.remove(); trabajador.postMessage({ tramoEn: punto.toArray() }); };
  caja.append(b);
}
listar();
if (!caducarMarcados() && marcados.length) { trabajador.postMessage({ marcas: marcados }); listarEvitados(); pintarMarcados(); }
recuperar();
avisarCaducados();
// En el móvil la app puede quedarse días abierta de fondo: volver a ella cuenta como abrirla.
document.addEventListener("visibilitychange", () => {
  if (document.hidden || navegacion.activa) return;
  try {
    const texto = localStorage.getItem("reparto");
    if (texto && !repartoVigente(texto)) { paradas = []; salirDe(null); }
  } catch { /* sin almacenamiento */ }
  caducarMarcados();
  avisarCaducados();
});

// Instalable y utilizable sin conexión. En local no se activa, para no servir código antiguo mientras se desarrolla.
if (location.protocol === "https:" || new URLSearchParams(location.search).has("sw")) {
  const sw = navigator.serviceWorker, habia = Boolean(sw?.controller);
  // Con algo a medias se avisa; si no, se pasa a la versión nueva sin molestar.
  const renovar = () => {
    if (salida || paradas.length || navegacion.activa || document.activeElement?.matches("input") || $("ajustes").open) $("actualizar").hidden = false;
    else location.reload();
  };
  if (sw && self.caches) ofrecerMapa();
  $("actualizar").onclick = () => location.reload(); // el reparto sigue en localStorage tras la recarga
  if (!habia) repasarCache().then((cambiado) => { if (cambiado) renovar(); }, () => { /* sin conexión */ });
  sw?.addEventListener("controllerchange", () => { if (habia) renovar(); });
  sw?.register("sw.js", { updateViaCache: "none" }).then((reg) => {
    // En el móvil la app suele quedarse abierta de fondo: se mira si hay versión nueva cada vez que se vuelve a ella.
    document.addEventListener("visibilitychange", () => { if (!document.hidden) reg.update().catch(() => { /* sin conexión */ }); });
  }, () => { /* sin uso sin conexión, pero la app funciona */ });
}

// Mapa de fondo para cuando no haya cobertura: se ofrece una vez sobre el mapa y siempre en Ajustes.
async function ofrecerMapa() {
  const boton = $("guardar-mapa");
  const poner = (texto, activo) => { boton.textContent = texto; boton.disabled = !activo; boton.hidden = false; $("borrar-mapa").hidden = texto !== LISTO; };
  const LISTO = "Mapa guardado: se ve sin cobertura", OFERTA = "Guardar el mapa para verlo sin cobertura (25 MB)";
  const rechazar = () => { $("ofrecer-mapa").hidden = true; try { localStorage.setItem("mapa-ofrecido", "si"); } catch { /* sin almacenamiento */ } };
  $("ahora-no").onclick = rechazar;
  $("guardar-ya").onclick = boton.onclick = async () => {
    rechazar();
    poner("Guardando el mapa…", false);
    const lento = setTimeout(avisar, 300, "Guardando el mapa. Puedes seguir usando la app.");
    try {
      await guardarMapa((f) => poner(`Guardando el mapa… ${Math.round(100 * f)} %`, false));
      poner(LISTO, false);
      if (!navegacion.activa) avisar("Mapa guardado: ya se ve sin cobertura.");
    } catch {
      poner("No se ha podido guardar entero. Volver a intentarlo", true);
      avisar("No se ha podido guardar el mapa entero. Inténtalo con mejor conexión.");
    } finally { clearTimeout(lento); }
  };
  $("borrar-mapa").onclick = async () => { await borrarMapa(); poner(OFERTA, true); boton.focus(); };
  if (await mapaGuardado()) return poner(LISTO, false);
  poner(OFERTA, true);
  try { $("ofrecer-mapa").hidden = localStorage.getItem("mapa-ofrecido") === "si"; } catch { /* sin almacenamiento */ }
}

// Sin service worker, el navegador puede tener en su caché archivos de otra versión: se cambian los que no coincidan.
async function repasarCache() {
  const texto = await (await fetch("huellas.js", { cache: "no-store" })).text();
  const [, version] = texto.match(/VERSION = "(\w+)"/), archivos = JSON.parse(texto.match(/ARCHIVOS = (\{[^]*?\});/)[1]);
  if (sessionStorage.getItem("repasada") === version) return false; // una vez por versión, para no recargar en bucle
  sessionStorage.setItem("repasada", version);
  const cambios = await Promise.all(Object.entries(archivos).map(async ([a, huella]) => {
    const datos = await (await fetch(a)).arrayBuffer();
    const suya = [...new Uint8Array(await crypto.subtle.digest("SHA-256", datos))].map((b) => b.toString(16).padStart(2, "0")).join("");
    if (suya === huella) return false;
    await (await fetch(a, { cache: "reload" })).arrayBuffer();
    return true;
  }));
  return cambios.includes(true);
}
