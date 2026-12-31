"""Correcciones del dueño de la app: mandan sobre OSM, el AMB y el Ayuntamiento.

Se guardan en correcciones.json como {"vía|nodo inicial|nodo final": arreglo}, con ids de OSM. El arreglo dice por dónde se puede
circular en ese tramo, según el sentido del dibujo: "no", "ida", "vuelta" o "doble".
Uso: py generador/correcciones.py < avisos.json  (lo que da `gh issue list --json number,author,body`; lo hace actualizar.yml)
"""
import json
import os
import pathlib
import re
import sys

ARCHIVO = pathlib.Path(__file__).resolve().parent / "correcciones.json"
POR_DEFECTO = 20  # km/h en los tramos que solo abre una corrección: no consta su límite
LINEA = re.compile(r"^\W*(\d+\|\d+\|\d+)\W+(no|ida|vuelta|doble)\b", re.M)


def leer():
    return json.loads(ARCHIVO.read_text(encoding="utf-8"))


def aplicar(arreglo, ida, vuelta):
    """Velocidades de un tramo una vez corregido."""
    if arreglo is None:
        return ida, vuelta
    v = max(ida, vuelta) or POR_DEFECTO
    return v * (arreglo in ("ida", "doble")), v * (arreglo in ("vuelta", "doble"))


def recoger(avisos, propietario):
    """(correcciones, números de los avisos) de los que ha escrito el dueño del repositorio; los demás no se tocan."""
    suyos = sorted((a for a in avisos if a["author"]["login"] == propietario and LINEA.search(a["body"])), key=lambda a: a["number"])
    return {clave: arreglo for a in suyos for clave, arreglo in LINEA.findall(a["body"])}, [a["number"] for a in suyos]


if __name__ == "__main__":
    nuevas, numeros = recoger(json.load(sys.stdin), os.environ["GITHUB_REPOSITORY_OWNER"])
    ARCHIVO.write_text(json.dumps(leer() | nuevas, indent=0) + "\n", encoding="utf-8", newline="\n")
    print(*numeros)
