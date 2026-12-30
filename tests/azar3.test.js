import test from "node:test";
import { probarAlAzar } from "./comprobar.js";

test("50 rutas al azar, tanda 3: todas legales", () => probarAlAzar(987654));
