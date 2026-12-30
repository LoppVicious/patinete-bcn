import test from "node:test";
import { probarTiempos } from "./comprobar.js";

test("tiempos entre paradas iguales a los de cada ruta suelta, tanda 1", () => probarTiempos([0, 1, 2]));
