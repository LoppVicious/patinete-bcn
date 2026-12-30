import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / "generador"))
import geo
from generar import contraste, nombres_de_carriles, tipo_amb, un_solo_sentido
from reglas import Municipal


class Contraste(unittest.TestCase):
    indice = geo.Indice([("Dir 1", [[(0, 0), (100, 0)]])])

    def test_sentido_y_distancia(self):
        self.assertEqual(contraste(self.indice, [(0, 3), (100, 3)]), Municipal(True, True, False, exacta=True))
        self.assertEqual(contraste(self.indice, [(100, 3), (0, 3)]), Municipal(True, False, True, exacta=True))
        self.assertFalse(contraste(self.indice, [(0, 30), (100, 30)]).es30)
        self.assertFalse(contraste(self.indice, [(50, -50), (50, 50)]).es30)

    def test_tramo_corto_no_decide_sentido(self):
        self.assertEqual(contraste(self.indice, [(50, 3), (44, 3)]), Municipal(True, True, True, exacta=True))

    def test_calzada_paralela_no_es_exacta(self):
        m = contraste(self.indice, [(0, 8), (100, 8)])
        self.assertEqual((m.es30, m.exacta), (True, False))

    def test_carriles_bici_de_un_sentido(self):
        ida = ("Carril bici unidireccional 1", [[(0, 0), (100, 0)]])
        vuelta = ("Carril bici unidireccional 2", [[(100, 4), (0, 4)]])
        doble = ("Carril bici bidireccional", [[(0, 0), (100, 0)]])
        linea = [(0, 2), (100, 2)]
        self.assertTrue(un_solo_sentido(geo.Indice([ida]), linea))
        self.assertFalse(un_solo_sentido(geo.Indice([ida, vuelta]), linea))
        self.assertFalse(un_solo_sentido(geo.Indice([doble]), linea))
        self.assertFalse(un_solo_sentido(geo.Indice([]), linea))

    def test_prolongacion_no_va_al_lado(self):
        self.assertEqual(self.indice.acompañan([(105, 0), (115, 0)], 30, 15, al_lado=True), [[]])
        self.assertTrue(self.indice.acompañan([(40, 10), (60, 10)], 30, 15, al_lado=True)[0])

    def test_nombre_de_un_carril_por_su_calle(self):
        def nombres(*carriles, calles=(("primary", "Gran", [(0, 0), (200, 0)]), ("residential", "Lateral", [(0, 18), (200, 18)]))):
            vias = [{"id": -i, "tags": {"highway": h, "name": n}} for i, (h, n, _) in enumerate(calles, 1)]
            lineas = {-i: l for i, (_, _, l) in enumerate(calles, 1)}
            bicis = []
            for i, (linea, tags) in enumerate(carriles, 1):
                bicis.append({"id": i, "tags": {"highway": "cycleway"} | tags, "nodes": linea})
                lineas[i] = linea
            hallados = nombres_de_carriles(vias + bicis, lineas, bicis)
            self.assertNotIn("name", bicis[0]["tags"])
            return [hallados.get(i) for i in range(1, len(carriles) + 1)]
        self.assertEqual(nombres(([(0, 4), (100, 4)], {})), ["Gran"])
        self.assertEqual(nombres(([(0, 9), (100, 9)], {})), [""])  # a medio camino de dos calles
        self.assertEqual(nombres(([(50, -30), (50, 30)], {})), [""])  # solo la cruza
        self.assertEqual(nombres(([(0, 0), (20, 0)], {})), [""])  # un trocito suelto
        ronda = (("trunk", "Ronda", [(0, 0), (200, 0)]), ("residential", "Lateral", [(0, 18), (200, 18)]))
        self.assertEqual(nombres(([(0, 4), (100, 4)], {}), calles=ronda), [""])
        self.assertEqual(nombres(([(0, 0), (100, 0)], {}), calles=(("primary", "Gran (lateral mar)", [(0, 3), (200, 3)]),)), ["Gran"])
        # El trocito que une dos carriles de la misma calle toma su nombre; el que une dos calles, no.
        cruce = ([(100, 4), (115, 4)], {})
        self.assertEqual(nombres(cruce, ([(0, 4), (100, 4)], {}), ([(115, 4), (200, 4)], {"name": "Gran"})), ["Gran", "Gran", None])
        self.assertEqual(nombres(cruce, ([(0, 4), (100, 4)], {}), ([(115, 4), (200, 4)], {"name": "Otra"})), ["", "Gran", None])

    def test_utm(self):
        # En el meridiano central y el ecuador, UTM vale exactamente (500000, 0).
        x, y = geo.utm(3, 0)
        self.assertAlmostEqual(x, 500000, 3)
        self.assertAlmostEqual(y, 0, 3)

    def test_una_acera_no_hereda_el_carril_de_al_lado(self):
        vacio = geo.Indice([])
        amb = {"calzada": vacio, "carril": geo.Indice([("carril", [[(0, 0), (100, 0)]])]),
               "acera": geo.Indice([("acera", [[(0, 50), (100, 50)]])])}
        self.assertEqual(tipo_amb(amb, "cycleway", [(0, 2), (100, 2)]), "carril")
        self.assertEqual(tipo_amb(amb, "footway", [(0, 2), (100, 2)]), "")
        self.assertEqual(tipo_amb(amb, "footway", [(0, 52), (100, 52)]), "")
        self.assertEqual(tipo_amb(amb, "footway", [(0, 50), (100, 50)]), "acera")
        # Acera que el AMB tiene por carril bici: hace falta que OSM admita bicis en ella.
        self.assertEqual(tipo_amb(amb, "footway", [(0, 0), (100, 0)]), "")
        self.assertEqual(tipo_amb(amb, "footway", [(0, 0), (100, 0)], bicis=True), "carril")
        self.assertEqual(tipo_amb(amb, "footway", [(0, 3), (100, 3)], bicis=True), "carril")
        self.assertEqual(tipo_amb(amb, "footway", [(0, 6), (100, 6)], bicis=True), "")

    def test_amb_cambia_de_tipo_a_mitad(self):
        mitad = lambda b: {"calzada": geo.Indice([("calle30", [[(0, 0), (50, 0)]]), (b, [[(50, 0), (100, 0)]])])}
        self.assertEqual(tipo_amb(mitad("convivencia"), "residential", [(0, 0), (100, 0)]), "pacificada")
        self.assertEqual(tipo_amb(mitad("otro"), "residential", [(0, 0), (100, 0)]), "")
        self.assertEqual(tipo_amb(mitad("calle30"), "residential", [(0, 0), (100, 0)]), "calle30")


if __name__ == "__main__":
    unittest.main()
