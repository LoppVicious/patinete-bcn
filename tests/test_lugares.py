import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / "generador"))
from fuentes import _OVERTURE, CENSO, etiquetas_censo, etiquetas_overture
from lugares import TIPOS, Unicos, bonito


class Fuentes(unittest.TestCase):
    def test_todos_los_tipos_existen(self):
        for clave, valor in [x.split("=") for x in CENSO.values()] + [(k, v) for k, l in _OVERTURE.items() for v in l]:
            self.assertIn(valor, TIPOS[clave], clave)
        self.assertEqual(etiquetas_censo("Veterinaris / Mascotes"), ["amenity", "veterinary"])
        self.assertEqual(etiquetas_overture("pizza_restaurant"), ("amenity", "restaurant", "pizza"))
        self.assertIsNone(etiquetas_overture("beach"))

    def test_repetidos(self):
        u = Unicos()
        nuevo = lambda *a: u.buscar(*a, 0) is None
        self.assertTrue(nuevo("Barkcelona", "Mascotas", (0, 0)))
        self.assertFalse(nuevo("BARKCELONA El Born", "Empresa", (30, 0)))
        self.assertTrue(nuevo("Barkcelona", "Mascotas", (900, 0)))
        self.assertTrue(nuevo("Farmàcia Puig", "Farmacia", (0, 300)))
        self.assertFalse(nuevo("FARMACIA", "Farmacia", (20, 300)))
        self.assertTrue(nuevo("Bar Sol", "Bar", (300, 300)))
        self.assertTrue(nuevo("Sol Nails", "Centro de belleza", (310, 300)))

    def test_mayusculas(self):
        self.assertEqual(bonito("BAR L'ESPIGA"), "Bar L'Espiga")
        self.assertEqual(bonito("FRANKFURT'S"), "Frankfurt's")
        self.assertEqual(bonito("McDonald's"), "McDonald's")


if __name__ == "__main__":
    unittest.main()
