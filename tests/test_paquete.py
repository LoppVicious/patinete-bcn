import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / "generador"))
import empaquetar


class Paquete(unittest.TestCase):
    def test_version_al_dia(self):
        actual = (empaquetar.WEB / "version.js").read_text(encoding="utf8")
        self.assertEqual(actual, empaquetar.contenido(), "Ejecuta: py generador/empaquetar.py")

    def test_no_falta_ningun_modulo(self):
        import re
        for a in empaquetar.ARCHIVOS:
            if a.endswith(".js") and not a.startswith("lib/"):
                for otro in re.findall(r'from "\./([\w-]+\.js)"', (empaquetar.WEB / a).read_text(encoding="utf8")):
                    self.assertIn(otro, empaquetar.ARCHIVOS, a)
