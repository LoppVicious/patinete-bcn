// El cálculo va en segundo plano para que el mapa no se congele.
import { planificar } from "./orden.js";
import { Red } from "./ruta.js";
const red = fetch("datos/red.json").then((r) => {
  if (!r.ok) throw new Error();
  return r.json();
}).then((d) => new Red(d)).catch(() => { throw new Error("No se ha podido cargar la red de calles. Recarga la página."); });
red.then((r) => postMessage({ lista: true, fecha: r.fecha }), (e) => postMessage({ fallo: e.message }));

let tiempos = new Map(); // se cambia por otro, en vez de vaciarlo, para no dejar a medias un cálculo en curso
let ultima = 0;
onmessage = async ({ data }) => {
  if (data.marcas) {
    const perdidas = (await red).marcar(data.marcas);
    tiempos = new Map();
    if (perdidas.length) postMessage({ perdidas });
    return;
  }
  if (data.semaforo) {
    (await red).cambiarSemaforo(data.semaforo);
    tiempos = new Map();
    return;
  }
  if (data.tramoEn) return postMessage({ tramo: (await red).tramoEn(data.tramoEn) });
  const { id, lugares, volver, fijo, desde, hasta } = data;
  ultima = id;
  // Entre salida y salida se atienden los mensajes nuevos: si hay otra petición, esta se abandona.
  const avanzar = async (hechos, total) => {
    postMessage({ id, hechos, total });
    await new Promise((ok) => setTimeout(ok));
    return id === ultima;
  };
  try {
    const lista = await red;
    if (id !== ultima) return;
    if (desde) {
      const { sentidos, ...etapa } = lista.calcular(desde, hasta);
      return postMessage({ id, etapa });
    }
    if (!lugares) return;
    const plan = await planificar(lista, lugares, volver, tiempos, avanzar, fijo);
    if (plan) postMessage({ id, plan });
  } catch (e) {
    postMessage({ id, error: e.message });
  }
};
