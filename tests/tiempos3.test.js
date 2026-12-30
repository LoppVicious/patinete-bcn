import test from "node:test";
import { probarTiempos } from "./comprobar.js";

test("tiempos entre paradas iguales a los de cada ruta suelta, tanda 3", () => probarTiempos([5, 6]));
