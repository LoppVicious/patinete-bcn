import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / "generador"))
import geo
from generar import contraste
from reglas import Municipal


class Contraste(unittest.TestCase):
    indice = geo.Indice([("Dir 1", [[(0, 0), (100, 0)]])])

    def test_sentido_y_distancia(self):
        self.assertEqual(contraste(self.indice, [(0, 3), (100, 3)]), Municipal(True, True, False))
        self.assertEqual(contraste(self.indice, [(100, 3), (0, 3)]), Municipal(True, False, True))
        self.assertFalse(contraste(self.indice, [(0, 30), (100, 30)]).es30)
        self.assertFalse(contraste(self.indice, [(50, -50), (50, 50)]).es30)

    def test_tramo_corto_no_decide_sentido(self):
        self.assertEqual(contraste(self.indice, [(50, 3), (44, 3)]), Municipal(True, True, True))

    def test_prolongacion_no_va_al_lado(self):
        self.assertEqual(self.indice.acompañan([(105, 0), (115, 0)], 30, 15, al_lado=True), [[]])
        self.assertTrue(self.indice.acompañan([(40, 10), (60, 10)], 30, 15, al_lado=True)[0])

    def test_utm(self):
        # En el meridiano central y el ecuador, UTM vale exactamente (500000, 0).
        x, y = geo.utm(3, 0)
        self.assertAlmostEqual(x, 500000, 3)
        self.assertAlmostEqual(y, 0, 3)


if __name__ == "__main__":
    unittest.main()
