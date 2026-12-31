import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / "generador"))
import geo
from lugares import Calles, bonito, palabras
from portales import construir

MUNICIPIOS = {"08019": "Barcelona", "08015": "Badalona"}


class Portales(unittest.TestCase):
    def test_nombre_y_numeros(self):
        cerca = lambda d: geo.utm(2.17 + d, 41.39)
        calles = Calles([("Carrer del Rosselló", [cerca(0), cerca(.002)]), ("Passatge del Rosselló", [cerca(0), cerca(.002)])])
        fila = lambda via, n, muni="Barcelona", d=0: [via, n, muni, 2.17 + d, 41.39]
        dato = construir([fila("CALLE ROSSELLO", "10", d=.001), fila("CALLE ROSSELLO", "2 BIS", d=.0005), fila("CALLE ROSSELLO", "2"), fila("CALLE ROSSELLO", "S-N"),
                          fila("CALLE INVENTADA", "3"), fila("CALLE ROSSELLO", "7", "Gavà")], calles, MUNICIPIOS, palabras, bonito)
        self.assertEqual(dato["calles"], [["Calle Inventada", 0, [3, 217000, 4139000]], ["Carrer del Rosselló", 0, [2, 217000, 4139000, 8, 100, 0]]])


if __name__ == "__main__":
    unittest.main()
