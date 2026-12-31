"""Portales (calle y número) para buscar direcciones sin conexión. Los escribe lugares.py en web/datos/portales.json."""
import json
import math
import re
from collections import Counter, defaultdict

import geo

# Tipo de vía de la fuente -> cómo empieza en OSM. La fuente escribe PASEO también en los pasajes.
TIPOS = {"CALLE": "carrer", "AVINGUDA": "avinguda", "AVENIDA": "avinguda", "PASEO": "passeig passatge", "PASAJE": "passatge", "CARRETERA": "carretera",
         "PLAÇA": "plaça", "PLAZA": "plaça", "CAMINO": "cami camí", "RAMBLA": "rambla", "RONDA": "ronda", "TRAVESSERA": "travessera", "TRAVESSIA": "travessia"}


def nombre_osm(via, puntos, calles, palabras):
    """ "CALLE ROSSELLO" -> "Carrer del Rosselló", según lo que hay junto a sus portales; None si no hay ninguna que cuadre."""
    tipo, _, resto = via.partition(" ")
    sueltas = lambda s: set(palabras(re.sub("['’·]", " ", s)))
    buscadas = sueltas(resto if tipo in TIPOS else via)
    votos = Counter()
    for p in puntos[::max(1, len(puntos) // 5)][:6]:
        cerca = {}
        i, j = int(p[0] // calles.CELDA), int(p[1] // calles.CELDA)
        for a in range(i - 2, i + 3):
            for b in range(j - 2, j + 3):
                for x, y, calle in calles.celdas.get((a, b), ()):
                    cerca[calle] = min(cerca.get(calle, 1e9), math.dist(p, (x, y)))
        validas = [(len(sueltas(c) - buscadas), d, c) for c, d in cerca.items()
                   if buscadas and buscadas <= sueltas(c) and (tipo not in TIPOS or c.lower().startswith(tuple(TIPOS[tipo].split())))]
        if validas:
            votos[min(validas)[2]] += 1
    return votos.most_common(1)[0][0] if votos else None


def construir(filas, calles, municipios, palabras, bonito):
    """`filas`: [calle, número, municipio, lon, lat]. Cada calle sale como [nombre, municipio, [Δnúmero, Δlon, Δlat, ...]], en 1e-5 grados."""
    por_nombre = {n: i for i, n in enumerate(municipios.values())}
    grupos = defaultdict(dict)
    for via, numero, muni, lon, lat in filas:
        n = re.match(r"0*(\d{1,4})(\D*)$", numero or "")
        if muni in por_nombre and n and int(n[1]):
            # El 12 vale más que el 12 bis; si solo hay bis, sirve ese.
            g, clave = grupos[" ".join(via.replace(",", " ").split()), por_nombre[muni]], int(n[1])
            if clave not in g or len(n[2]) < g[clave][0]:
                g[clave] = (len(n[2]), lon, lat)
    salida = defaultdict(dict)
    for (via, muni), numeros in sorted(grupos.items(), key=lambda x: (-len(x[1]), x[0])):
        nombre = nombre_osm(via, [geo.utm(lon, lat) for _, lon, lat in numeros.values()], calles, palabras) or bonito(via)
        for n, (_, lon, lat) in numeros.items():
            salida[nombre, muni].setdefault(n, (round(lon * 1e5), round(lat * 1e5)))
    res = []
    for (nombre, muni), numeros in sorted(salida.items()):
        plano, previo = [], (0, 0, 0)
        for n, (x, y) in sorted(numeros.items()):
            plano += [n - previo[0], x - previo[1], y - previo[2]]
            previo = n, x, y
        res.append([nombre, muni, plano])
    return {"municipios": list(municipios), "calles": res}


def escribir(origen, destino, *args):
    dato = construir(json.loads(origen.read_text(encoding="utf-8")), *args)
    destino.write_text(json.dumps(dato, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(sum(len(c[2]) // 3 for c in dato["calles"]), "portales,", len(dato["calles"]), "calles")
