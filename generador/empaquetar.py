"""Escribe web/huellas.js: qué archivos guarda la app para funcionar sin conexión y la huella de cada uno.

Hay que ejecutarlo después de cualquier cambio en web/; si no, los móviles seguirían con la versión anterior.
"""
import hashlib
import json
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent / "web"
ARCHIVOS = ["index.html", "app.css", "app.js", "buscador.js", "estilo-mapa.js", "lugares.js", "memoria.js", "navegar.js", "orden.js", "portales.js", "ruta.js",
            "seguir.js", "trabajador.js", "voz.js", "zona.js", "lib/maplibre-gl.js", "lib/maplibre-gl.css", "datos/red.json", "datos/lugares.json", "datos/portales.json",
            "manifest.webmanifest", "iconos/180.png", "iconos/192.png", "iconos/512.png"]


def contenido():
    huellas = {a: hashlib.sha256((WEB / a).read_bytes()).hexdigest() for a in ["sw.js", *ARCHIVOS]}
    version = hashlib.sha256(json.dumps(huellas).encode()).hexdigest()[:12]
    del huellas["sw.js"]
    return f'self.VERSION = "{version}";\nself.ARCHIVOS = {json.dumps(huellas, indent=0)};\n'


if __name__ == "__main__":
    (WEB / "huellas.js").write_text(contenido(), encoding="utf8", newline="\n")
    print("huellas.js actualizado")
