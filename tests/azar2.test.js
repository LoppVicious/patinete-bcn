import test from "node:test";
import { probarAlAzar } from "./comprobar.js";

test("50 rutas al azar, tanda 2: todas legales", () => probarAlAzar(1234));
