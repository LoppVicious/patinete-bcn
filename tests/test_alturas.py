import pathlib
import sys
import unittest

RAIZ = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / "generador"))
from alturas import Alturas, desnivel


class Cuestas(unittest.TestCase):
    def test_desnivel(self):
        self.assertEqual(desnivel([10, 15, 20]), (10, 0))
        self.assertEqual(desnivel([20, 15, 10]), (0, 10))
        self.assertEqual(desnivel([10, 20, 12]), (10, 8))
        self.assertEqual(desnivel([10, 10.5, 10, 10.6, 10]), (0, 0))
        for p in ([5, 9, 6, 14, 3], [1, 0, 7, 6.5, 9]):
            sube, baja = desnivel(p)
            self.assertAlmostEqual(sube - baja, p[-1] - p[0])
            self.assertEqual(desnivel(p[::-1]), (baja, sube))

    def test_alturas_conocidas(self):
        a = Alturas(RAIZ / "datos/alturas.bin")
        for lon, lat, h in ((2.1187, 41.4225, 512), (2.1701, 41.3870, 20), (2.1900, 41.3790, 3), (2.1615, 41.4193, 255)):
            self.assertAlmostEqual(a.en(lon, lat), h, delta=14)


if __name__ == "__main__":
    unittest.main()
