import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / "generador"))
from correcciones import aplicar, recoger
from vigilar import saltos


class Correcciones(unittest.TestCase):
    def test_solo_las_del_dueño(self):
        aviso = lambda n, quien, texto: {"number": n, "author": {"login": quien}, "body": texto}
        suyo = "Avisos\n\n- `1|2|3` no · Carrer Major\r\n- `4|5|6` doble · sin nombre\n- `7|8|9` borrar"
        correcciones, numeros = recoger([aviso(9, "yo", "- `1|2|3` ida"), aviso(5, "yo", suyo), aviso(6, "otro", "- `4|5|6` no"),
                                         aviso(7, "yo", "una duda")], "yo")
        self.assertEqual(correcciones, {"1|2|3": "ida", "4|5|6": "doble"})  # manda el último
        self.assertEqual(numeros, [5, 9])

    def test_aplicar(self):
        self.assertEqual(aplicar(None, 25, 0), (25, 0))
        self.assertEqual(aplicar("no", 25, 25), (0, 0))
        self.assertEqual(aplicar("vuelta", 25, 0), (0, 25))
        self.assertEqual(aplicar("doble", 0, 10), (10, 10))
        self.assertEqual(aplicar("ida", 0, 0), (20, 0))


class Vigilar(unittest.TestCase):
    def test_saltos(self):
        antes = {"km": 1000, "pocos": 10, "va": 40}
        self.assertEqual(saltos(antes, {"km": 1040, "pocos": 12, "va": 44}), [])
        self.assertEqual([k for k, *_ in saltos(antes, {"km": 940, "pocos": 0, "va": 47})], ["km", "pocos", "va"])


if __name__ == "__main__":
    unittest.main()
