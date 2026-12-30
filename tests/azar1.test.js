import test from "node:test";
import { probarAlAzar } from "./comprobar.js";

test("50 rutas al azar, tanda 1: todas legales", () => probarAlAzar(7));
