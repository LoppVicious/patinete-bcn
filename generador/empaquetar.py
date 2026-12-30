"""Escribe web/version.js: qué archivos guarda la app para funcionar sin conexión y una huella de su contenido.

Hay que ejecutarlo después de cualquier cambio en web/; si no, los móviles seguirían con la versión anterior.
"""
import hashlib
import json
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent / "web"
ARCHIVOS = ["index.html", "app.css", "app.js", "buscador.js", "estilo-mapa.js", "navegar.js", "orden.js", "ruta.js",
            "seguir.js", "trabajador.js", "lib/maplibre-gl.js", "lib/maplibre-gl.css", "datos/red.json",
            "manifest.webmanifest", "iconos/180.png", "iconos/192.png", "iconos/512.png"]


def contenido():
    h = hashlib.sha256()
    for a in ["sw.js", *ARCHIVOS]:
        h.update(a.encode() + (WEB / a).read_bytes())
    return f'self.VERSION = "{h.hexdigest()[:12]}";\nself.ARCHIVOS = {json.dumps(ARCHIVOS)};\n'


if __name__ == "__main__":
    (WEB / "version.js").write_text(contenido(), encoding="utf8", newline="\n")
    print("version.js actualizado")
