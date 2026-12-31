// El cálculo va en segundo plano para que el mapa no se congele.
import { planificar } from "./orden.js";
import { ESTILOS, Red } from "./ruta.js";
const red = fetch("datos/red.json").then((r) => {
  if (!r.ok) throw new Error();
  return r.json();
}).then((d) => new Red(d)).catch(() => { throw new Error("No se ha podido cargar la red de calles. Recarga la página."); });
red.then((r) => postMessage({ lista: true, fecha: r.fecha }), (e) => postMessage({ fallo: e.message }));

let tiempos = new Map(); // se cambia por otro, en vez de vaciarlo, para no dejar a medias un cálculo en curso
let ultima = 0, estiloTiempos;
onmessage = async ({ data }) => {
  if (data.marcas) {
    const perdidas = (await red).marcar(data.marcas);
    tiempos = new Map();
    if (perdidas.length) postMessage({ perdidas });
    return;
  }
  if (data.ajustes) {
    (await red).ajustar(data.ajustes);
    tiempos = new Map();
    return;
  }
  if (data.semaforo) {
    (await red).cambiarSemaforo(data.semaforo);
    tiempos = new Map();
    return;
  }
  if (data.tramoEn) return postMessage({ tramo: (await red).tramoEn(data.tramoEn) });
  const { id, lugares, volver, fijo, desde, hasta, estilo = "recomendada" } = data;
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
    lista.cambiarEstilo(estilo);
    if (desde) {
      const { sentidos, ...etapa } = lista.calcular(desde, hasta);
      return postMessage({ id, etapa });
    }
    if (!lugares) return;
    if (estiloTiempos !== estilo) { tiempos = new Map(); estiloTiempos = estilo; }
    const plan = await planificar(lista, lugares, volver, tiempos, avanzar, fijo);
    if (!plan) return;
    postMessage({ id, plan });
    // Con la ruta ya en pantalla se buscan las otras, por las mismas paradas y en el mismo orden.
    const camino = [0, ...plan.etapas.map((e) => e.hasta)];
    for (const otro of Object.keys(ESTILOS)) {
      if (otro === estilo) continue;
      const etapas = [];
      for (let i = 1; i < camino.length; i++) {
        await new Promise((ok) => setTimeout(ok));
        if (id !== ultima) return;
        lista.cambiarEstilo(otro);
        const { sentidos, ...etapa } = lista.calcular(lugares[camino[i - 1]].punto, lugares[camino[i]].punto);
        etapas.push(etapa);
        lista.cambiarEstilo(estilo); // un tramo marcado o un semáforo pueden llegar entre medias
      }
      postMessage({ id, otras: { [otro]: etapas } });
    }
  } catch (e) {
    postMessage({ id, error: e.message });
  }
};
