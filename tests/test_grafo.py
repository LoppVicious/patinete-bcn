"""Comprueba el grafo generado contra las etiquetas crudas de OSM, sin pasar por reglas.py."""
import json
import pathlib
import sys
import unittest

RAIZ = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / "generador"))
import correcciones
import generar
import geo
from reglas import Municipal

FUERA = {"motorway", "motorway_link", "trunk", "trunk_link", "steps", "track", "busway", "bus_guideway",
         "construction", "proposed", "corridor", "elevator", "platform", "bridleway"}


def lee(ruta):
    return json.loads((RAIZ / ruta).read_text(encoding="utf-8"))


class Grafo(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        elementos = lee("datos/osm.json")["elements"]
        cls.vias = {e["id"]: e for e in elementos if e["type"] == "way"}
        cls.puntos = {e["id"]: geo.utm(e["lon"], e["lat"]) for e in elementos if e["type"] == "node"}
        cls.calles30 = geo.Indice(geo.leer_shp(RAIZ / "datos/calles30.shp"))
        cls.amb = {k: geo.Indice(v) for k, v in lee("datos/amb.json").items()}
        red = lee("web/datos/red.json")
        cls.nodos, cls.todas, cls.tabla = red["osm"], red["aristas"], red["vias"]
        # Lo que ha corregido el dueño manda sobre OSM: no se contrasta con él.
        corregidas = correcciones.leer()
        clave = lambda a: f"{cls.tabla[a[7]][0]}|{cls.nodos[a[0]]}|{cls.nodos[a[1]]}"
        cls.aristas = [a for a in cls.todas if (a[2] or a[3]) and clave(a) not in corregidas]

    def carril(self, t):
        return any(k.startswith("cycleway") and v in ("lane", "track", "opposite_lane", "opposite_track")
                   for k, v in t.items())

    def dice_amb(self, via, clase, tipos, radio=4):
        m = self.amb[clase].acompañan([self.puntos[n] for n in via["nodes"]], radio, 15)
        return sum(any(d in tipos for d, _ in x) for x in m) >= .7 * len(m)

    def test_ningun_tramo_prohibido(self):
        self.assertGreater(len(self.aristas), 15000)
        for a in self.aristas:
            t = self.vias[self.tabla[a[7]][0]]["tags"]
            aviso = f"way {self.tabla[a[7]][0]}: {t}"
            self.assertNotIn(t["highway"], FUERA, aviso)
            if not (t["highway"] == "cycleway" and t.get("bicycle") in ("yes", "designated")):
                self.assertNotIn(t.get("access"), ("no", "private", "psv"), aviso)
            self.assertNotIn(t.get("bicycle"), ("no", "dismount"), aviso)
            self.assertNotEqual(t.get("small_electric_vehicle"), "no", aviso)
            if t["highway"] in ("footway", "path"):
                self.assertTrue(t.get("bicycle") == "designated" or self.dice_amb(
                    self.vias[self.tabla[a[7]][0]], "acera", ("carril", "acera"), 4 if t.get("bicycle") == "yes" else 1)
                                or t.get("bicycle") == "yes" and self.dice_amb(self.vias[self.tabla[a[7]][0]], "carril", ("carril", "acera"), 4), aviso)
            elif t["highway"] not in ("cycleway", "pedestrian") and not self.carril(t):
                if int(t.get("maxspeed", "30")) > 30:  # solo si el Ayuntamiento o el AMB lo contradicen justo ahí
                    if self.dice_amb(self.vias[self.tabla[a[7]][0]], "calzada", ("calle30", "convivencia")):
                        continue
                    linea = [self.puntos[n] for n in self.vias[self.tabla[a[7]][0]]["nodes"]]
                    m = self.calles30.acompañan(linea, 5, 15)
                    self.assertGreaterEqual(sum(map(bool, m)), .7 * len(m), aviso)
                self.assertNotEqual(t.get("tunnel"), "yes", aviso)

    def test_calles_revisadas(self):
        # Por la calzada de varios carriles de estas calles, solo donde el Ayuntamiento diga que es de 30.
        nombres = generar.SIN_AMB["08019"]
        for via in {self.tabla[a[7]][0] for a in self.aristas if self.tabla[a[7]][1] in nombres}:
            t = self.vias[via]["tags"]
            if (t.get("name"), t["highway"]) in generar.ABIERTAS:
                self.assertEqual(t.get("maxspeed"), "30", f"way {via}")  # si OSM deja de darla de 30, hay que volver a mirarla
            elif int(t.get("maxspeed", 30)) >= 30 and t["highway"] in ("primary", "secondary", "tertiary") and int(t.get("lanes", 0)) > (1 if t.get("oneway") == "yes" else 2):
                m = self.calles30.acompañan([self.puntos[n] for n in self.vias[via]["nodes"]], 10, 15)
                self.assertTrue(self.carril(t) or sum(map(bool, m)) >= .7 * len(m), f"way {via}: {t}")

    def test_dudosa(self):
        t = {"highway": "primary", "lanes": "3", "oneway": "yes", "maxspeed": "30"}
        self.assertTrue(generar.dudosa(t, Municipal(), True))
        self.assertFalse(generar.dudosa(t, Municipal(True), True))
        self.assertFalse(generar.dudosa(t, Municipal(), False))  # sin lista municipal, basta con que OSM no lo contradiga
        self.assertTrue(generar.dudosa(t | {"maxspeed": "50"}, Municipal(), False))
        self.assertFalse(generar.dudosa(t | {"lanes": "1"}, Municipal(), True))

    def test_nunca_en_sentido_contrario(self):
        for a in self.aristas:
            via = self.vias[self.tabla[a[7]][0]]
            t, orden = via["tags"], via["nodes"]
            if self.carril(t):
                continue  # el carril bici puede ir a contramano; lo cubre test_reglas
            u, v = self.nodos[a[0]], self.nodos[a[1]]
            self.assertIn(u, orden)
            self.assertIn(v, orden)
            if orden.count(u) == orden.count(v) == 1:
                self.assertLess(orden.index(u), orden.index(v), f"way {self.tabla[a[7]][0]} dibujada al revés")
            if t.get("oneway") in ("yes", "1", "true") or t.get("junction") == "roundabout":
                self.assertEqual(a[3], 0, f"way {self.tabla[a[7]][0]}")
            elif t.get("oneway") == "-1":
                self.assertEqual(a[2], 0, f"way {self.tabla[a[7]][0]}")

    def test_velocidades(self):
        for a in self.aristas:
            t = self.vias[self.tabla[a[7]][0]]["tags"]
            self.assertTrue(0 < max(a[2], a[3]) <= 25)
            if t["highway"] == "pedestrian":
                self.assertLessEqual(max(a[2], a[3]), 10)

    def test_a_pie_sin_escaleras_ni_autovias(self):
        for a in self.todas:
            t = self.vias[self.tabla[a[7]][0]]["tags"]
            if a[4]:
                self.assertNotIn(t["highway"], FUERA, t)
                self.assertNotIn(t.get("foot"), ("no", "private"), t)
            self.assertTrue(a[2] or a[3] or a[4], "arista inservible")


if __name__ == "__main__":
    unittest.main()
