"""Comercios y servicios con nombre para el buscador. Uso: py generador/lugares.py (después de descargar.py)"""
import json
import math
from collections import defaultdict

import geo
from descargar import MUNICIPIOS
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
               "government": ("Oficina pública", "administración"), "travel_agent": ("Agencia de viajes", ""), "coworking": ("Coworking", ""), "*": ("Oficina", "empresa")},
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

    def cerca(self, p):
        i, j = int(p[0] // self.CELDA), int(p[1] // self.CELDA)
        l = [(math.dist(p, c[:2]), c[2]) for a in (i - 1, i, i + 1) for b in (j - 1, j, j + 1) for c in self.celdas.get((a, b), ())]
        return min(l)[1] if l and min(l)[0] <= self.CELDA else ""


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

    tipos, munis, filas, vistos = {}, list(MUNICIPIOS), [], defaultdict(list)
    # El mismo sitio puede estar como punto y como edificio: se queda el que trae la dirección.
    sitios = json.loads((DATOS / "lugares.json").read_text(encoding="utf-8"))["elements"]
    for e in sorted(sitios, key=lambda e: "addr:housenumber" not in e["tags"]):
        t, c = e["tags"], e.get("center", e)
        tipo = clase(t)
        if not tipo or t.get("access") == "private":
            continue
        p = geo.utm(c["lon"], c["lat"])
        muni = next((m for m, dentro in zonas.items() if dentro(p)), None)
        nombre = " ".join(t["name"].split())
        iguales = vistos[nombre.lower(), tipo[0]]
        if not muni or any(math.dist(p, q) < 60 for q in iguales):
            continue
        iguales.append(p)
        calle = " ".join(t[k] for k in ("addr:street", "addr:housenumber") if k in t) if "addr:street" in t else calles.cerca(p)
        extra = " ".join(dict.fromkeys(COCINA[x.strip()] for x in t.get("cuisine", "").split(";") if x.strip() in COCINA))
        filas.append([nombre, tipos.setdefault(tipo, len(tipos)), munis.index(muni), round(c["lon"] * 1e5), round(c["lat"] * 1e5), calle, extra])
    dato = {"tipos": list(tipos), "municipios": munis, "lugares": filas}
    (SALIDA / "lugares.json").write_text(json.dumps(dato, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(len(filas), "lugares,", len(tipos), "tipos")


if __name__ == "__main__":
    main()
