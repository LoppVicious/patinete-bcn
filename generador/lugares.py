"""Comercios y servicios con nombre para el buscador. Uso: py generador/lugares.py (después de descargar.py)"""
import csv
import json
import math
import re
import unicodedata
from collections import Counter, defaultdict
from difflib import SequenceMatcher

import geo
import portales
from descargar import MUNICIPIOS
from fuentes import etiquetas_censo, etiquetas_overture
from generar import DATOS, SALIDA, dentro_de

# valor de OSM: (cómo se muestra, otras palabras con las que se busca). Los tipos que faltan aquí no se incluyen.
TIPOS = {
    "amenity": {
        "restaurant": ("Restaurante", "comida comer"), "cafe": ("Cafetería", "café"), "bar": ("Bar", ""), "pub": ("Pub", "bar copas"),
        "fast_food": ("Comida rápida", "restaurante comida llevar"), "food_court": ("Zona de restaurantes", "comida"),
        "ice_cream": ("Heladería", "helado"), "nightclub": ("Discoteca", "club"), "pharmacy": ("Farmacia", "medicamentos"),
        "hospital": ("Hospital", "urgencias"), "clinic": ("Centro médico", "clínica CAP ambulatorio salud"), "doctors": ("Médico", "consulta doctor clínica"),
        "dentist": ("Dentista", "clínica dental"), "veterinary": ("Veterinario", "clínica veterinaria animales"),
        "bank": ("Banco", "caja"), "atm": ("Cajero", "banco efectivo"), "post_office": ("Correos", "oficina postal"),
        "police": ("Policía", "comisaría mossos"), "fire_station": ("Bomberos", ""), "townhall": ("Ayuntamiento", "ajuntament"),
        "courthouse": ("Juzgado", "tribunal"), "library": ("Biblioteca", ""), "school": ("Colegio", "escuela instituto"),
        "kindergarten": ("Guardería", "escuela infantil"), "university": ("Universidad", "facultad"), "college": ("Centro de estudios", "escuela instituto"),
        "language_school": ("Academia de idiomas", "escuela"), "music_school": ("Escuela de música", ""), "driving_school": ("Autoescuela", ""),
        "fuel": ("Gasolinera", "gasolina"), "charging_station": ("Punto de carga", "cargador"), "car_wash": ("Lavado de coches", ""),
        "car_rental": ("Alquiler de coches", ""), "parking": ("Aparcamiento", "parking"), "marketplace": ("Mercado", "mercat"),
        "cinema": ("Cine", ""), "theatre": ("Teatro", ""), "arts_centre": ("Centro cultural", ""), "community_centre": ("Centro cívico", ""),
        "social_centre": ("Centro social", ""), "social_facility": ("Centro social", "residencia"), "nursing_home": ("Residencia", ""),
        "place_of_worship": ("Lugar de culto", "iglesia parroquia mezquita"), "coworking_space": ("Coworking", ""),
        "parcel_locker": ("Taquilla de paquetes", "locker"), "casino": ("Casino", ""), "toilets": ("Aseo público", "baño lavabo"),
    },
    "healthcare": {"physiotherapist": ("Fisioterapeuta", ""), "psychotherapist": ("Psicólogo", ""), "laboratory": ("Laboratorio", "análisis"),
                   "podiatrist": ("Podólogo", ""), "pharmacy": ("Farmacia", "medicamentos"), "dentist": ("Dentista", "clínica dental"),
                   "hospital": ("Hospital", "urgencias"), "doctor": ("Médico", "consulta doctor clínica"), "*": ("Centro médico", "clínica salud")},
    "shop": {
        "supermarket": ("Supermercado", "super alimentación"), "convenience": ("Alimentación", "súper colmado badulaque"), "bakery": ("Panadería", "pan forn horno"),
        "pastry": ("Pastelería", "pasteles"), "greengrocer": ("Frutería", "fruta verdura"), "butcher": ("Carnicería", "carne"),
        "seafood": ("Pescadería", "pescado"), "deli": ("Charcutería", "delicatessen"), "cheese": ("Quesería", "queso"), "wine": ("Vinos", "bodega"),
        "alcohol": ("Licorería", "bodega bebidas"), "beverages": ("Bebidas", ""), "coffee": ("Café", ""), "confectionery": ("Dulces", "bombones caramelos"),
        "chocolate": ("Chocolatería", "bombones"), "frozen_food": ("Congelados", ""), "health_food": ("Dietética", "herbolario"), "herbalist": ("Herbolario", ""),
        "clothes": ("Ropa", "moda"), "shoes": ("Zapatería", "zapatos calzado"), "bag": ("Bolsos", "maletas"), "jewelry": ("Joyería", "joyas"),
        "watches": ("Relojería", "relojes"), "fashion_accessories": ("Complementos", "moda"), "second_hand": ("Segunda mano", ""),
        "optician": ("Óptica", "gafas"), "hearing_aids": ("Audífonos", ""), "chemist": ("Droguería", "perfumería"), "perfumery": ("Perfumería", "perfumes"),
        "cosmetics": ("Cosmética", "maquillaje"), "hairdresser": ("Peluquería", "barbería"), "beauty": ("Centro de belleza", "estética uñas"),
        "massage": ("Masajes", ""), "tattoo": ("Tatuajes", ""), "mobile_phone": ("Telefonía", "móviles"), "electronics": ("Electrónica", "electrodomésticos"),
        "computer": ("Informática", "ordenadores"), "appliance": ("Electrodomésticos", ""), "hardware": ("Ferretería", ""), "doityourself": ("Bricolaje", "ferretería"),
        "paint": ("Pinturas", ""), "furniture": ("Muebles", ""), "interior_decoration": ("Decoración", ""), "houseware": ("Menaje", "hogar"),
        "kitchen": ("Cocinas", ""), "bed": ("Colchones", "camas"), "lighting": ("Iluminación", "lámparas"), "florist": ("Floristería", "flores"),
        "garden_centre": ("Jardinería", "plantas"), "pet": ("Mascotas", "animales"), "books": ("Librería", "libros"), "stationery": ("Papelería", ""),
        "newsagent": ("Quiosco", "prensa kiosco"), "kiosk": ("Quiosco", "kiosco"), "copyshop": ("Copistería", "fotocopias imprenta"), "gift": ("Regalos", ""),
        "toys": ("Juguetería", "juguetes"), "games": ("Juegos", ""), "sports": ("Deportes", ""), "outdoor": ("Montaña", "deportes"),
        "bicycle": ("Bicicletas", "bicis taller"), "motorcycle": ("Motos", ""), "car": ("Concesionario", "coches"), "car_repair": ("Taller mecánico", "coches"),
        "motorcycle_repair": ("Taller de motos", ""), "car_parts": ("Recambios", "coches"), "tobacco": ("Estanco", "tabaco"), "e-cigarette": ("Vapeo", "cigarrillos"),
        "lottery": ("Lotería", "loterías"), "variety_store": ("Bazar", "chino"), "department_store": ("Grandes almacenes", ""), "mall": ("Centro comercial", ""),
        "laundry": ("Lavandería", ""), "dry_cleaning": ("Tintorería", "lavandería"), "travel_agency": ("Agencia de viajes", ""), "music": ("Música", "discos"),
        "musical_instrument": ("Instrumentos musicales", "música"), "photo": ("Fotografía", "fotos"), "art": ("Arte", "galería"), "antiques": ("Antigüedades", ""),
        "fabric": ("Telas", "mercería"), "haberdashery": ("Mercería", ""), "sewing": ("Mercería", ""), "locksmith": ("Cerrajero", "llaves"), "erotic": ("Sex shop", ""),
        "baby_goods": ("Bebés", ""), "tailor": ("Arreglos de ropa", "sastre modista"), "scooter": ("Patinetes", "patinete"), "vacant": None, "*": ("Tienda", ""),
    },
    "tourism": {"hotel": ("Hotel", ""), "hostel": ("Hostal", "hostel albergue"), "guest_house": ("Pensión", "hostal"), "apartment": ("Apartamentos", ""),
                "museum": ("Museo", ""), "gallery": ("Galería de arte", ""), "attraction": ("Lugar de interés", ""), "viewpoint": ("Mirador", ""),
                "zoo": ("Zoo", ""), "aquarium": ("Acuario", ""), "theme_park": ("Parque de atracciones", "")},
    "leisure": {"park": ("Parque", "parc"), "garden": ("Jardín", "parque"), "sports_centre": ("Centro deportivo", "polideportivo gimnasio"),
                "fitness_centre": ("Gimnasio", "gym"), "stadium": ("Estadio", "campo fútbol"), "marina": ("Puerto deportivo", ""), "swimming_pool": ("Piscina", ""),
                "bowling_alley": ("Bolera", ""), "dance": ("Escuela de baile", ""), "escape_game": ("Escape room", "")},
    "craft": {"shoemaker": ("Zapatero", "reparación calzado"), "electronics_repair": ("Reparación de móviles", "electrónica"), "tailor": ("Arreglos de ropa", "sastre modista"),
              "dressmaker": ("Arreglos de ropa", "modista"), "key_cutter": ("Copia de llaves", "cerrajero"), "locksmith": ("Cerrajero", "llaves"),
              "photographer": ("Fotógrafo", "fotos"), "brewery": ("Cervecería", "cerveza"), "winery": ("Bodega", "vinos"), "*": ("Taller", "")},
    "office": {"estate_agent": ("Inmobiliaria", "pisos"), "lawyer": ("Abogado", "bufete"), "insurance": ("Seguros", ""), "notary": ("Notaría", "notario"),
               "accountant": ("Gestoría", "asesoría"), "tax_advisor": ("Gestoría", "asesoría"), "diplomatic": ("Consulado", "embajada"),
               "government": ("Oficina pública", "administración"), "travel_agent": ("Agencia de viajes", ""), "coworking": ("Coworking", ""), "financial": ("Finanzas y seguros", "banco caja"), "*": ("Empresa", "oficina")},
}
COCINA = {"pizza": "pizzería pizza italiano", "italian_pizza": "pizzería pizza italiano", "italian": "italiano", "pasta": "italiano pasta", "burger": "hamburguesería hamburguesa burger",
          "japanese": "japonés", "sushi": "sushi japonés", "ramen": "ramen japonés", "chinese": "chino", "kebab": "kebab döner", "turkish": "turco kebab",
          "mexican": "mexicano tacos", "indian": "indio", "thai": "tailandés", "korean": "coreano", "vietnamese": "vietnamita", "asian": "asiático", "tapas": "tapas",
          "sandwich": "bocadillos bocatería", "coffee_shop": "café", "chicken": "pollo", "argentinian": "argentino", "peruvian": "peruano", "lebanese": "libanés",
          "arab": "árabe", "seafood": "marisquería pescado", "fish": "pescado", "steak_house": "carne asador", "american": "americano", "ice_cream": "heladería helados",
          "breakfast": "desayuno", "brunch": "brunch", "churro": "churrería churros", "empanada": "empanadas", "crepe": "crepería crepes", "catalan": "catalán",
          "spanish": "español", "greek": "griego", "poke": "poke", "bubble_tea": "té", "tea": "té", "vegetarian": "vegetariano", "vegan": "vegano"}


def clase(t):
    """(tipo en pantalla, palabras) del lugar, o None si no interesa."""
    for clave, valores in TIPOS.items():
        if clave in t:
            hallado = valores.get(t[clave].split(";")[0], valores.get("*"))
            if hallado:
                return hallado[0], hallado[1] + (" tienda" if clave == "shop" else "")
    return None


class Calles:
    """Calle con nombre más próxima a un punto."""
    CELDA = 40

    def __init__(self, lineas):
        self.celdas = defaultdict(list)
        for nombre, linea in lineas:
            for p, q in zip(linea, linea[1:]):
                n = max(1, round(math.dist(p, q) / 10))
                for k in range(n + 1):
                    x, y = p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n
                    self.celdas[int(x // self.CELDA), int(y // self.CELDA)].append((x, y, nombre))

    def completa(self, nombre, p):
        """ "ESPASERIA" -> "Carrer de l'Espaseria": el censo no pone si es calle o plaza."""
        sueltas = lambda s: set(palabras(re.sub("['’]", " ", s)))
        buscadas = sueltas(nombre)
        i, j = int(p[0] // self.CELDA), int(p[1] // self.CELDA)
        l = [(math.dist(p, c[:2]), c[2]) for a in range(i - 2, i + 3) for b in range(j - 2, j + 3) for c in self.celdas.get((a, b), ())]
        for calle in dict.fromkeys(c for _, c in sorted(l)):
            if buscadas <= sueltas(calle):
                return calle
        return None

    def cerca(self, p):
        i, j = int(p[0] // self.CELDA), int(p[1] // self.CELDA)
        l = [(math.dist(p, c[:2]), c[2]) for a in (i - 1, i, i + 1) for b in (j - 1, j, j + 1) for c in self.celdas.get((a, b), ())]
        return min(l)[1] if l and min(l)[0] <= self.CELDA else ""


def palabras(texto):
    llano = "".join(c for c in unicodedata.normalize("NFD", texto.lower()) if not unicodedata.combining(c))
    return re.findall(r"[a-z0-9]+", re.sub(r"['’`´]", "", llano))


# No distinguen un local de otro: con ellas solas no se sabe si dos fichas son el mismo sitio.
COMUNES = set(palabras(" ".join(f"{n} {o}" for v in TIPOS.values() for x in v.values() if x for n, o in [x]) + """ restaurant farmacia cafeteria
    supermercat autoservei fruiteria fruites verdures forn perruqueria perruquers estetica clinica centre centro tienda botiga shop store barcelona bcn badalona
    hospitalet el la els les los las de del dels i y a en the and sl sa slu sn"""))


class Unicos:
    """Descarta las fichas de un sitio que ya ha entrado desde otra fuente."""
    CELDA = 100

    def __init__(self):
        self.celdas = defaultdict(list)

    def buscar(self, nombre, tipo, p, fila):
        """La fila que ya tenía ese sitio; si no estaba, lo apunta y devuelve None."""
        todas = palabras(nombre)
        propias, junto = set(todas) - COMUNES, "".join(todas)
        i, j = int(p[0] // self.CELDA), int(p[1] // self.CELDA)
        for a in (i - 1, i, i + 1):
            for b in (j - 1, j, j + 1):
                for q, propias2, junto2, tipo2, fila2 in self.celdas[a, b]:
                    d = math.dist(p, q)
                    if d < 100 and self.mismo(d, propias, propias2, junto, junto2, tipo == tipo2):
                        return fila2
        self.celdas[i, j].append((p, propias, junto, tipo, fila))
        return None

    @staticmethod
    def mismo(d, a, b, junto, junto2, mismo_tipo):
        if not a or not b:  # "Farmacia" a secas
            return junto == junto2 and d < 60 or mismo_tipo and d < 40
        comun = a & b
        if comun in (a, b) and (a == b or d < 60 and max(map(len, comun)) >= 5):
            return True
        s = SequenceMatcher(None, junto, junto2)
        return s.real_quick_ratio() > .85 and s.quick_ratio() > .85 and s.ratio() > .85


def bonito(texto):
    """ "BAR L'ESPIGA" -> "Bar L'Espiga". Solo se tocan los nombres escritos enteros en mayúsculas."""
    texto = " ".join(texto.split())
    return re.sub(r"[^\W\d_]+", lambda m: m[0] if len(m[0]) == 1 and m.string[m.start() - 1:m.start()] in ("'", "’") else m[0].capitalize(), texto.lower()) if texto.isupper() else texto


def del_censo(calles):
    with open(DATOS / "censo.csv", encoding="utf-8-sig", newline="") as f:
        for x in csv.DictReader(f):
            if x["Codi_Principal_Activitat"] != "1" or len(palabras(x["Nom_Local"])) == 0 or x["Nom_Local"].strip() in ("SN", "S/N"):
                continue
            clave, valor = etiquetas_censo(x["Nom_Activitat"])
            lon, lat = float(x["Longitud"]), float(x["Latitud"])
            calle = calles.completa(x["Nom_Via"], geo.utm(lon, lat)) or bonito(x["Nom_Via"])
            yield {"name": bonito(x["Nom_Local"]), clave: valor, "addr:street": calle, "addr:housenumber": x["Num_Policia_Inicial"].lstrip("0")}, lon, lat


def de_overture():
    for nombre, cat, direccion, lon, lat in json.loads((DATOS / "overture.json").read_text(encoding="utf-8")):
        tipo = etiquetas_overture(cat)
        if tipo:
            yield {"name": bonito(nombre), tipo[0]: tipo[1], "cuisine": tipo[2]} | (
                {"addr:street": bonito(direccion.replace(",", " "))} if direccion else {}), lon, lat


def de_osm():
    sitios = json.loads((DATOS / "lugares.json").read_text(encoding="utf-8"))["elements"]
    # El mismo sitio puede estar como punto y como edificio: se queda el que trae la dirección.
    for e in sorted(sitios, key=lambda e: "addr:housenumber" not in e["tags"]):
        c = e.get("center", e)
        yield e["tags"], c["lon"], c["lat"]


def main():
    elementos = json.loads((DATOS / "osm.json").read_text(encoding="utf-8"))["elements"]
    xy = {e["id"]: geo.utm(e["lon"], e["lat"]) for e in elementos if e["type"] == "node"}
    calles = Calles((e["tags"]["name"], [xy[n] for n in e["nodes"]]) for e in elementos if e["type"] == "way" and "name" in e["tags"])
    zonas = {}
    for e in elementos:
        if e["type"] == "relation" and e["tags"].get("boundary") == "administrative":
            borde = []
            for m in e["members"]:
                if m["type"] == "way":
                    pts = [geo.utm(p["lon"], p["lat"]) for p in m["geometry"]]
                    borde += zip(pts, pts[1:])
            zonas[e["tags"]["ine:municipio"]] = dentro_de(borde)

    munis, filas, unicos = list(MUNICIPIOS), [], Unicos()
    for fuente in (de_osm(), del_censo(calles), de_overture()):  # de más a menos fiable
        antes = len(filas)
        for t, lon, lat in fuente:
            tipo = clase(t)
            if not tipo or t.get("access") == "private":
                continue
            p = geo.utm(lon, lat)
            muni = next((m for m, dentro in zonas.items() if dentro(p)), None)
            nombre = " ".join(t["name"].split())
            if not muni:
                continue
            repetido = unicos.buscar(nombre, tipo[0], p, len(filas))
            if repetido is not None:
                # El censo deja muchos comercios sin tipo: lo pone la otra fuente.
                if filas[repetido][1][0] == "Empresa":
                    filas[repetido][1] = tipo
                continue
            calle = " ".join(t[k] for k in ("addr:street", "addr:housenumber") if t.get(k)) if "addr:street" in t else calles.cerca(p)
            extra = " ".join(dict.fromkeys(COCINA[x.strip()] for x in t.get("cuisine", "").split(";") if x.strip() in COCINA))
            filas.append([nombre, tipo, munis.index(muni), round(lon * 1e5), round(lat * 1e5), calle, extra])
        print(fuente.__name__, len(filas) - antes)
    # Una tienda sin tipo toma el de las demás de su nombre, si casi todas son de lo mismo.
    hermanas = defaultdict(Counter)
    for f in filas:
        if f[1][0] != "Empresa":
            hermanas["".join(palabras(f[0]))][f[1]] += 1
    tipos = {}
    for f in filas:
        otras = hermanas.get("".join(palabras(f[0])))
        if f[1][0] == "Empresa" and otras:
            tipo, n = otras.most_common(1)[0]
            if n >= .8 * otras.total():
                f[1] = tipo
        f[1] = tipos.setdefault(f[1], len(tipos))
    dato = {"tipos": list(tipos), "municipios": munis, "lugares": filas}
    (SALIDA / "lugares.json").write_text(json.dumps(dato, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(len(filas), "lugares,", len(tipos), "tipos")
    portales.escribir(DATOS / "portales.json", SALIDA / "portales.json", calles, MUNICIPIOS, palabras, bonito)


if __name__ == "__main__":
    main()
