"""Construye el grafo legal y el mapa de revisión. Uso: py generador/generar.py"""
import json
import math
import pathlib
from collections import Counter, defaultdict
from dataclasses import replace

import correcciones
import geo
from alturas import Alturas, desnivel
from reglas import CALZADAS, PRINCIPALES, SIN_DATO, VETADAS, Municipal, a_pie, clasificar, excluido, norma_comun, velocidad

RAIZ = pathlib.Path(__file__).resolve().parent.parent
DATOS, SALIDA = RAIZ / "datos", RAIZ / "web" / "datos"
# Por debajo de esta longitud (m), el desajuste entre los dos mapas impide comparar sentidos.
MINIMO_SENTIDO = 20
# Un carril bici más corto (m) suele ser el cruce de otra calle: no se deduce su nombre por cercanía.
MINIMO_NOMBRE = 30
SEGUNDOS_SEMAFORO = 10
# Calles revisadas con el usuario. En sus trozos dudosos no basta con que el AMB diga que son de 30: Fabra i Puig no lo es
# y las demás tienen su propio carril bici, así que la calzada no hace falta.
SIN_AMB = {
    "08019": {"Passeig de Fabra i Puig", "Rambla de Fabra i Puig",
              "Avinguda de la Reina Maria Cristina", "Carrer d'Escòcia", "Carrer de la Indústria", "Carrer de Numància",
              "Via Augusta", "Carrer del Pare Manyanet", "Passeig de Sant Antoni", "Passeig de Lluís Companys",
              "Carrer de Sant Antoni Maria Claret", "Carrer de Mallorca", "Ronda del Guinardó",
              "Carrer de Ramon Trias Fargas", "Carrer de l'Escorial", "Avinguda Meridiana",
              "Passeig Marítim de la Barceloneta - Oriol Bohigas i Guardiola", "Camí de la Cadena", "Carrer de Felip II",
              "Carrer del Doctor Fleming", "Carrer de la Marina", "Carrer del Pont del Treball Digne", "Avinguda d'Icària",
              "Carrer de Dublín", "Passeig de la Zona Franca", "Plaça del Cinc d'Oros", "Passeig de Gràcia",
              "Rambla de Guipúscoa", "Passeig de Valldaura"},
    "08077": {"Avinguda dels Països Catalans"},
    "08101": {"Carretera del Mig", "Avinguda de Josep Tarradellas i Joan", "Carrer d'Amadeu Torner"},
    "08211": {"Carretera de Laureà Miró", "Carretera del Sànson"},
}
# Trozos de esas calles que el usuario deja abiertos: Valldaura de Bartrina a Rio de Janeiro (el único "tertiary") no tiene
# carril, y OSM y el AMB coinciden en que es de 30.
ABIERTAS = {("Passeig de Valldaura", "tertiary")}
SENTIDO = {"Dir 1": (True, False), "Dir -1": (False, True), "Dir 0": (True, True)}


def consta(indice, linea, radio=10):
    """¿Acompaña esa capa municipal a la vía en al menos el 70 % de su longitud?"""
    muestras = indice.acompañan(linea, radio, paso=15)
    return bool(muestras) and sum(map(bool, muestras)) >= .7 * len(muestras)


def _tipo_claro(indice, linea, radio):
    """Tipo que acompaña a la línea en al menos el 70 % de su longitud; "" si no hay uno solo."""
    muestras = indice.acompañan(linea, radio=radio, paso=15)
    tipos = [{d for d, _ in m} for m in muestras]
    claros = [tipo for tipo, n in Counter(x for m in tipos for x in m).items() if n >= .7 * len(tipos)]
    if len(claros) == 1:
        return claros[0]
    # El AMB cambia de un tipo calmado a otro a mitad de la vía: vale el que menos afirma.
    calmados = sum(bool(m) and m <= {"calle30", "convivencia", "pacificada"} for m in tipos)
    return "pacificada" if tipos and calmados >= .7 * len(tipos) else ""


def tipo_amb(indices, via, linea, bicis=False):
    """Tipo de calle que el AMB da a la vía; "" si no hay uno claro. `bicis`: OSM las admite en ella."""
    if via in CALZADAS:
        return _tipo_claro(indices["calzada"], linea, 4)
    if via in ("pedestrian", "cycleway"):
        return _tipo_claro(indices["pedestrian" if via == "pedestrian" else "carril"], linea, 4)
    # El AMB partió de los trazados de OSM: en una acera se exige el mismo, porque el carril bici va a pocos metros.
    tipo = _tipo_claro(indices["acera"], linea, 1)
    # Algunas el AMB las tiene por carril bici: solo valen si OSM también admite bicis, porque otras ya no lo son.
    # En ese caso no hay confusión posible y, si no coincide el trazado, basta con que pase cerca.
    if not tipo and bicis:
        tipo = next(filter(None, (_tipo_claro(indices[c], linea, r) for r in (1, 4) for c in ("acera", "carril"))), "")
    return tipo


def dudosa(t, muni, censo):
    """¿Tiene la calzada varios carriles por sentido y nadie más que el AMB asegura que sea de 30?

    censo: ¿publica el municipio todas sus calles 30?
    """
    carriles = t.get("lanes", "")
    if not carriles.isdigit() or int(carriles) <= (1 if t.get("oneway") == "yes" else 2) or muni.es30:
        return False
    limite = max((velocidad(t[k]) or 0 for k in ("maxspeed", "maxspeed:forward", "maxspeed:backward") if k in t), default=0)
    return limite > 30 or censo and t["highway"] in PRINCIPALES


def contraste(indice, linea):
    """Compara una vía de OSM con las calles 30 municipales que la acompañan."""
    if not consta(indice, linea):
        return SIN_DATO
    hallados = [m for m in indice.acompañan(linea, radio=10, paso=15) if m]
    exacta = consta(indice, linea, radio=5)
    if geo.longitud(linea) < MINIMO_SENTIDO:
        return Municipal(True, exacta=exacta)
    apoyo = [0, 0]
    for tramos in hallados:
        for lado in (0, 1):
            apoyo[lado] += any(SENTIDO[d][lado if igual else 1 - lado] for d, igual in tramos)
    return Municipal(True, *(a >= .5 * len(hallados) for a in apoyo), exacta=exacta)


def un_solo_sentido(carriles, linea):
    """¿Dice el Ayuntamiento que este carril bici es de un único sentido?"""
    muestras = carriles.acompañan(linea, radio=8, paso=15)
    # Dos carriles unidireccionales, uno hacia cada lado, equivalen a uno de doble sentido.
    unico = [m for m in muestras if len({igual for _, igual in m}) == 1 and not any("bidireccional" in d.lower() for d, _ in m)]
    return geo.longitud(linea) >= MINIMO_SENTIDO and len(unico) >= .7 * len(muestras)


def calle_al_lado(rotulos, linea):
    """Nombre de la calle por la que discurre un carril bici; "" si hay duda.

    rotulos: índice de calles por nombre; las rondas y autovías llevan "" y dejan sin nombre lo que va pegado a ellas.
    """
    if geo.longitud(linea) < MINIMO_NOMBRE:
        return ""
    linea = [linea[i] for i in geo.simplificar(linea, 1)]  # que los tramos con muchos puntos no pesen más
    for radio in (8, 15, 25):  # manda la más cercana
        muestras = rotulos.acompañan(linea, radio, paso=10, al_lado=True)
        (nombre, n), (_, otra) = (Counter(x for m in muestras for x in {d for d, _ in m}).most_common(2) + [("", 0)] * 2)[:2]
        if n >= .7 * len(muestras):
            return nombre if otra <= .3 * len(muestras) else ""
    return ""


def nombres_de_carriles(vias, lineas, ciclistas):
    """{vía: nombre} deducido para los carriles bici que OSM deja sin nombre. Solo sirve para rotular."""
    rotulos = geo.Indice(("" if w["tags"]["highway"] in VETADAS else w["tags"]["name"].split(" (")[0], [lineas[w["id"]]])
                         for w in vias if w["tags"]["highway"] in CALZADAS | VETADAS | {"pedestrian"}
                         and "name" in w["tags"] and w["tags"].get("tunnel", "no") == "no")
    sin_nombre = [w for w in ciclistas if "name" not in w["tags"]]
    nombres = {w["id"]: calle_al_lado(rotulos, lineas[w["id"]]) for w in sin_nombre}
    # Un trocito entre dos carriles de la misma calle (un cruce, casi siempre) es de esa calle.
    en_nodo = defaultdict(set)
    for w in ciclistas:
        for n in w["nodes"]:
            en_nodo[n].add(w["tags"].get("name") or nombres[w["id"]])
    for w in sin_nombre:
        if geo.longitud(lineas[w["id"]]) < MINIMO_NOMBRE:
            comunes = (en_nodo[w["nodes"][0]] & en_nodo[w["nodes"][-1]]) - {""}
            if len(comunes) == 1:
                nombres[w["id"]] = comunes.pop()
    return nombres


def dentro_de(anillos):
    """Función que indica si un punto UTM está dentro del municipio."""
    alto = 50
    franjas = defaultdict(list)
    for a, b in anillos:
        for f in range(int(min(a[1], b[1]) // alto), int(max(a[1], b[1]) // alto) + 1):
            franjas[f].append((a, b))

    def dentro(p):
        cruces = 0
        for a, b in franjas.get(int(p[1] // alto), ()):
            if (a[1] > p[1]) != (b[1] > p[1]):
                cruces += p[0] < a[0] + (p[1] - a[1]) * (b[0] - a[0]) / (b[1] - a[1])
        return cruces % 2 == 1
    return dentro


def componente_principal(n, aristas):
    """Nodos de la mayor zona en la que se puede ir y volver entre cualquier par (Kosaraju)."""
    sale, entra = [[] for _ in range(n)], [[] for _ in range(n)]
    for a in aristas:
        for u, v, vel in ((a[0], a[1], a[2]), (a[1], a[0], a[3])):
            if vel:
                sale[u].append(v)
                entra[v].append(u)
    orden, visto = [], [False] * n
    for r in range(n):
        if visto[r]:
            continue
        visto[r] = True
        pila = [(r, iter(sale[r]))]
        while pila:
            u, it = pila[-1]
            for w in it:
                if not visto[w]:
                    visto[w] = True
                    pila.append((w, iter(sale[w])))
                    break
            else:
                orden.append(u)
                pila.pop()
    visto, mejor = [False] * n, []
    for r in reversed(orden):
        if visto[r]:
            continue
        visto[r] = True
        grupo = [r]
        for u in grupo:
            for w in entra[u]:
                if not visto[w]:
                    visto[w] = True
                    grupo.append(w)
        if len(grupo) > len(mejor):
            mejor = grupo
    return set(mejor)


def calle_de(w):
    # Los carriles bici suelen ir sin nombre y partidos en trozos: cuentan como una misma calle.
    return w["tags"].get("name") or ("bici" if w["tags"]["highway"] == "cycleway" else w["id"])


def semaforos(nodos, xy, rodables):
    """Segundos de espera por (nodo, calle). Los semáforos de un mismo cruce se cuentan una sola vez."""
    por_calle = defaultdict(set)
    for w, trozos in rodables:
        for n in (n for x in trozos for n in x):
            t = nodos[n].get("tags", {})
            if t.get("highway") == "traffic_signals" or t.get("crossing") == "traffic_signals":
                por_calle[calle_de(w)].add(n)
    return {(n, calle): SEGUNDOS_SEMAFORO / sum(math.dist(xy[n], xy[m]) <= 25 for m in grupo)
            for calle, grupo in por_calle.items() for n in grupo}


def giros_prohibidos(elementos):
    """Restricciones de giro como [vía de origen, nodo o vía intermedia, vía de destino, es_nodo, obligatorio]."""
    reglas = []
    for r in elementos:
        t = r.get("tags", {})
        if r["type"] != "relation" or t.get("type") != "restriction":
            continue
        # Las excepciones para bicis o buses no alcanzan a un VMP; las que tienen horario se aplican siempre.
        regla = t.get("restriction") or t.get("restriction:conditional", "").split("@")[0].strip()
        if not regla.startswith(("no_", "only_")) or regla == "only_u_turn":
            continue
        papel = lambda p: [m for m in r["members"] if m["role"] == p]
        medio = papel("via")
        if len(medio) != 1:
            continue
        for a in papel("from"):
            for b in papel("to"):
                reglas.append([a["ref"], medio[0]["ref"], b["ref"], int(medio[0]["type"] == "node"),
                               int(regla.startswith("only_"))])
    return reglas


def cerrado(t):
    return t.get("barrier") in ("gate", "lift_gate", "swing_gate", "turnstile", "chain") and any(
        t.get(k) in ("no", "private") for k in ("access", "foot", "bicycle"))


def perfil(alturas, nodos, pts, plano):
    """Alturas cada 15 m a lo largo del tramo; en puentes y túneles solo los extremos, porque el terreno es otro."""
    extremos = [nodos[n] for n in (pts if not plano else (pts[0], pts[-1]))]
    res = [alturas.en(extremos[0]["lon"], extremos[0]["lat"])]
    for a, b in zip(extremos, extremos[1:]):
        n = 1 if plano else max(1, round(math.dist(geo.utm(a["lon"], a["lat"]), geo.utm(b["lon"], b["lat"])) / 15))
        res += [alturas.en(a["lon"] + (b["lon"] - a["lon"]) * k / n, a["lat"] + (b["lat"] - a["lat"]) * k / n) for k in range(1, n + 1)]
    return res


def compactar(nodos, indice, aristas, tabla, giros, fecha):
    """Red para el navegador: coordenadas en millonésimas de grado y geometría en diferencias."""
    micro = lambda n: (round(nodos[n]["lon"] * 1e6), round(nodos[n]["lat"] * 1e6))
    osm_de = {i: clave[0] if isinstance(clave, tuple) else clave for clave, i in indice.items()}
    nuevo, vias, filas, coords, osm = {}, {}, [], [], []
    for u, v, ida, vuelta, pie, metros, sem, fila, pts, desniveles in aristas:
        for n in (u, v):
            if n not in nuevo:
                nuevo[n] = len(nuevo)
                osm.append(osm_de[n])
                coords += micro(osm_de[n])
        geom, previo = [], micro(pts[0])
        for n in pts[1:-1]:
            p = micro(n)
            geom += [p[0] - previo[0], p[1] - previo[1]]
            previo = p
        filas.append([nuevo[u], nuevo[v], ida, vuelta, pie, metros, sem, vias.setdefault(fila, len(vias)), geom, *desniveles])
    usadas = {tabla[f][0]: i for f, i in vias.items()}
    por_osm = {n: i for i, n in enumerate(osm)}
    reglas = []
    for a, medio, b, es_nodo, solo in giros:
        medio = (por_osm if es_nodo else usadas).get(medio)
        # Sin origen no hay giro; un giro obligatorio hacia una vía ausente prohíbe todos los demás.
        if a in usadas and medio is not None and (b in usadas or solo):
            reglas.append([usadas[a], medio, usadas.get(b, -1), es_nodo, solo])
    return {"nodos": coords, "osm": osm, "aristas": filas, "vias": [tabla[f] for f in vias], "giros": reglas, "fecha": fecha}


def main():
    elementos = json.loads((DATOS / "osm.json").read_text(encoding="utf-8"))["elements"]
    nodos = {e["id"]: e for e in elementos if e["type"] == "node"}
    xy = {i: geo.utm(e["lon"], e["lat"]) for i, e in nodos.items()}
    vias = [e for e in elementos if e["type"] == "way"]
    zonas = {}
    for e in elementos:
        if e["type"] == "relation" and e["tags"].get("boundary") == "administrative":
            borde = []
            for m in e["members"]:
                if m["type"] == "way":
                    pts = [geo.utm(p["lon"], p["lat"]) for p in m["geometry"]]
                    borde += zip(pts, pts[1:])
            zonas[e["tags"]["ine:municipio"]] = dentro_de(borde)
    municipio = {n: next((m for m, dentro in zonas.items() if dentro(xy[n])), None)
                 for n in {n for w in vias for n in w["nodes"]}}

    lineas = {w["id"]: [xy[n] for n in w["nodes"]] for w in vias}
    calles30 = geo.Indice(geo.leer_shp(DATOS / "calles30.shp"))
    carriles = geo.Indice(geo.leer_shp(DATOS / "carril_bici.shp"))
    unicas = geo.Indice(geo.leer_shp(DATOS / "plataforma_unica.shp"))
    vianants = geo.Indice(geo.leer_shp(DATOS / "vianants.shp"))
    amb = {clase: geo.Indice(filas) for clase, filas in json.loads((DATOS / "amb.json").read_text(encoding="utf-8")).items()}
    calzadas = geo.Indice((w["tags"]["name"], [lineas[w["id"]]]) for w in vias
                          if w["tags"]["highway"] in CALZADAS | VETADAS and "name" in w["tags"])

    red, features, informe, balance = [], [], defaultdict(list), defaultdict(Counter)
    for w in vias:
        t, linea = w["tags"], lineas[w["id"]]
        via = t["highway"]
        muni = SIN_DATO
        if via in CALZADAS or via == "pedestrian":
            muni = replace(contraste(calles30, linea), unica=consta(unicas, linea), vianants=consta(vianants, linea))
        if via not in VETADAS:
            muni = replace(muni, amb=tipo_amb(amb, via, linea, t.get("bicycle") in ("yes", "designated")))
        paseo = False
        if via == "pedestrian" and "name" in t and t.get("area") != "yes":
            cerca = calzadas.acompañan(linea, radio=30, paso=15, al_lado=True)
            paseo = sum(any(d == t["name"] for d, _ in m) for m in cerca) >= .5 * max(1, len(cerca))
        municipios = {municipio[n] for n in w["nodes"]} - {None}
        if not municipios:
            continue
        norma = norma_comun(municipios)
        revisada = any(t.get("name") in SIN_AMB.get(m, ()) for m in municipios) and (t.get("name"), via) not in ABIERTAS
        if via in CALZADAS and revisada and dudosa(t, muni, norma.censo):
            muni = replace(muni, amb="")
        tramo = clasificar(t, muni, paseo, norma)
        avisos = list(tramo.avisos)
        if via == "cycleway" and tramo.ida and tramo.vuelta and t.get("cycleway") not in ("crossing", "traffic_island"):
            # El Ayuntamiento anota "unidireccional" o "bidireccional" en cada carril bici.
            if un_solo_sentido(carriles, linea):
                tramo = excluido("Contradicción: OSM lo da de doble sentido y el Ayuntamiento de uno solo")
                avisos.append("conflicto")
        # Trozos de la vía dentro de los municipios cuya normativa se ha revisado.
        trozos, actual = [], []
        for n in w["nodes"]:
            if municipio[n]:
                actual.append(n)
            else:
                trozos.append(actual)
                actual = []
        trozos = [x for x in trozos + [actual] if len(x) > 1]
        if not trozos:
            continue
        for m in municipios:
            balance[m]["si" if tramo.permitido else "sin dato" if "sin_limite" in avisos else "no"] += geo.longitud(linea) / 1000 / len(municipios)
        metros = sum(geo.longitud([xy[n] for n in x]) for x in trozos)
        ficha = {"id": w["id"], "n": t.get("name", ""), "t": tramo.tipo, "v": max(tramo.ida, tramo.vuelta),
                 "s": 0 if tramo.ida and tramo.vuelta else 1 if tramo.ida else -1,
                 "m": tramo.motivo, "a": " ".join(avisos)}
        pie = a_pie(t)
        if tramo.permitido or pie:
            red.append((w, tramo, pie, trozos))
        if tramo.permitido:
            pass
        elif via not in CALZADAS | VETADAS | {"pedestrian", "cycleway"} or t.get("area") == "yes" or (
                via == "service" and not avisos):
            continue  # aceras, plazas y aparcamientos: no aportan nada a la revisión
        features.append((ficha, trozos, metros))
        for a in avisos:
            informe[a].append([w["id"], t.get("name", ""), via, round(metros)])

    nombres = nombres_de_carriles(vias, lineas, [w for w, tramo, _, _ in red if tramo.permitido
                                                 and w["tags"]["highway"] in ("cycleway", "footway", "path")])
    for ficha, _, _ in features:
        ficha["n"] = ficha["n"] or nombres.get(ficha["id"], "")

    # Un nodo del grafo es un extremo o un punto compartido por dos tramos.
    usos = Counter()
    for _, _, _, trozos in red:
        for x in trozos:
            usos.update(x)
            usos.update((x[0], x[-1]))
    espera = semaforos(nodos, xy, [(w, trozos) for w, tramo, _, trozos in red if tramo.permitido])
    indice, aristas, tabla = {}, [], []
    alturas = Alturas(DATOS / "alturas.bin")
    arreglos = correcciones.leer()
    for w, tramo, pie, trozos in red:
        t = w["tags"]
        calle = calle_de(w)
        fila = len(tabla)
        tabla.append([w["id"], t.get("name") or nombres.get(w["id"], ""), tramo.tipo if tramo.permitido else "pie"])
        for x in trozos:
            ini = 0
            for k in range(1, len(x)):
                if usos[x[k]] < 2:
                    continue
                pts = x[ini:k + 1]
                ini = k
                # Una verja cerrada corta el paso: cada lado recibe un nodo distinto.
                u, v = (indice.setdefault((n, w["id"], lado) if cerrado(nodos[n].get("tags", {})) else n, len(indice))
                        for n, lado in ((pts[0], 0), (pts[-1], 1)))
                ida, vuelta = correcciones.aplicar(arreglos.pop(f"{w['id']}|{pts[0]}|{pts[-1]}", None), tramo.ida, tramo.vuelta)
                if not (ida or vuelta or pie):
                    continue
                sem = 0
                if ida or vuelta:  # los extremos se reparten entre las dos aristas contiguas
                    sem = sum(espera.get((n, calle), 0) for n in pts) - sum(
                        espera.get((n, calle), 0) for n in (pts[0], pts[-1])) / 2
                metros = geo.longitud([xy[n] for n in pts])
                plano = any(t.get(k, "no") != "no" for k in ("bridge", "tunnel", "covered"))
                desniveles = [round(10 * h) for h in desnivel(perfil(alturas, nodos, pts, plano))]  # decímetros a la ida y a la vuelta
                if not any(desniveles):
                    desniveles = []
                if not tramo.permitido:
                    pts = [pts[i] for i in geo.simplificar([xy[n] for n in pts], 1.5)]
                aristas.append([u, v, ida, vuelta, int(pie), round(metros, 1), round(sem, 1), fila, pts, desniveles])

    if arreglos:
        print("Correcciones que ya no encajan con el mapa:", *arreglos.items())

    # Se descarta lo que ni siquiera a pie enlaza con el resto de la ciudad.
    padre = list(range(len(indice)))

    def raiz(n):
        while padre[n] != n:
            padre[n] = padre[padre[n]]
            n = padre[n]
        return n
    for a in aristas:
        padre[raiz(a[0])] = raiz(a[1])
    mayor = Counter(raiz(a[0]) for a in aristas).most_common(1)[0][0]
    sueltos = sum(a[5] for a in aristas if (a[2] or a[3]) and raiz(a[0]) != mayor) / 1000
    rodables = [a for a in aristas if a[2] or a[3]]
    principal = componente_principal(len(indice), rodables)
    conectadas = Counter()
    for a in rodables:
        conectadas[tabla[a[7]][0]] += a[0] in principal and a[1] in principal
    aristas = [a for a in aristas if raiz(a[0]) == mayor]

    mapa = []
    for ficha, trozos, _ in features:
        if ficha["t"] != "excluido" and not conectadas[ficha["id"]]:
            ficha["a"] = (ficha["a"] + " aislado").strip()
        coords = [[[round(nodos[n]["lon"], 5), round(nodos[n]["lat"], 5)] for n in x] for x in trozos]
        mapa.append({"type": "Feature", "properties": ficha, "geometry": {"type": "MultiLineString", "coordinates": coords}})

    km = Counter()
    for ficha, _, metros in features:
        km[ficha["t"]] += metros / 1000
    total = sum(a[5] for a in rodables)
    resumen = {
        "fechas": json.loads((DATOS / "fechas.json").read_text(encoding="utf-8")),
        "km": {k: round(v, 1) for k, v in km.items()},
        "conectado": round(sum(a[5] for a in rodables if a[0] in principal and a[1] in principal) / total, 3),
        "km_sueltos": round(sueltos, 1),
        "municipios": {m: {k: round(v) for k, v in c.items() if k != "no"} for m, c in sorted(balance.items())},
        "avisos": {k: {"tramos": len(v), "km": round(sum(x[3] for x in v) / 1000, 1)} for k, v in informe.items()},
    }
    SALIDA.mkdir(parents=True, exist_ok=True)

    def guardar(nombre, dato):
        (SALIDA / nombre).write_text(json.dumps(dato, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    guardar("mapa.geojson", {"type": "FeatureCollection", "features": mapa})
    guardar("red.json", compactar(nodos, indice, aristas, tabla, giros_prohibidos(elementos), resumen["fechas"]["osm"][:10]))
    guardar("resumen.json", resumen)
    guardar("avisos.json", informe)
    print(json.dumps(resumen, indent=1, ensure_ascii=False))
    print(len(aristas), "aristas")


if __name__ == "__main__":
    main()
