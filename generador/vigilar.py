"""Compara los datos recién generados con los publicados y falla si algo cambia demasiado. Uso: py generador/vigilar.py"""
import json
import subprocess
import sys
from collections import Counter
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent


def medidas(red, resumen, lugares, portales):
    """Cifras que no deberían dar saltos de una semana a otra."""
    m = Counter()
    for u, v, ida, vuelta, pie, metros, *_ in red["aristas"]:
        m["km para circular"] += metros * bool(ida or vuelta) / 1000
        m["km a pie"] += metros * pie / 1000
        m["km de doble sentido"] += metros * bool(ida and vuelta) / 1000
    m["giros prohibidos"] = len(red["giros"])
    m["parte conectada (%)"] = 100 * resumen["conectado"]
    for tipo, km in resumen["km"].items():
        m[f"km de {tipo}"] = km
    for muni, c in resumen["municipios"].items():
        m[f"km en {muni}"] = c.get("si", 0)
    m["comercios"] = len(lugares["lugares"])
    m["portales"] = sum(len(c[2]) for c in portales["calles"]) // 3
    return m


def saltos(antes, ahora):
    """[(qué, antes, ahora)] de lo que cambia más de la cuenta: un 5 %, o un 15 % y 3 km en las cifras pequeñas."""
    margen = lambda x: .05 * x if x >= 200 else max(3, .15 * x)
    return [(k, antes[k], ahora[k]) for k in sorted(antes.keys() | ahora.keys()) if abs(ahora[k] - antes[k]) > margen(antes[k])]


def main():
    archivos = [f"web/datos/{n}.json" for n in ("red", "resumen", "lugares", "portales")]
    antes = medidas(*(json.loads(subprocess.run(["git", "show", f"HEAD:{a}"], cwd=RAIZ, capture_output=True, check=True).stdout) for a in archivos))
    ahora = medidas(*(json.loads((RAIZ / a).read_text(encoding="utf-8")) for a in archivos))
    for k in antes:
        print(f"{k}: {antes[k]:.0f} -> {ahora[k]:.0f}")
    raros = saltos(antes, ahora)
    if raros:
        sys.exit("Cambia demasiado y no se publica: " + "; ".join(f"{k}, de {a:.0f} a {b:.0f}" for k, a, b in raros))


if __name__ == "__main__":
    main()
