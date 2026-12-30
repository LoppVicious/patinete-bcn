"""Reglas legales para VMP en Barcelona y municipios vecinos. Ante la duda, el tramo se excluye.

OC  = Ordenanza de circulación de Barcelona (Gaseta Municipal, 12-12-2024); lo que cambia fuera está en NORMAS
RGC = Reglamento General de Circulación (con el RD 518/2026)
"""
import re
from dataclasses import dataclass

CALZADAS = {"primary", "primary_link", "secondary", "secondary_link", "tertiary", "tertiary_link",
            "unclassified", "residential", "living_street", "service"}
VETADAS = {"motorway", "motorway_link", "trunk", "trunk_link"}
ACCESO_NO = {"no", "private", "destination", "residents", "permit", "customers", "delivery", "foot", "psv",
             "bus", "emergency", "military", "agricultural", "forestry", "permissive;private"}
MOTOR_NO = {"no", "private", "destination", "permit", "delivery", "customers", "service", "emergency", "residents"}
CARRETERA = re.compile(r"\b(AP?|B|BP|BV|C|N)-\d")
# Una "calle de peatones" es una calle: plazas, paseos centrales, muelles, etc. son zonas peatonales.
CALLE_PEATONAL = {"carrer", "calle", "passatge", "pasaje", "carreró", "baixada", "avinguda", "avenida", "travessera",
                  "travessia", "ronda", "gran", "via", "camí", "camino", "carretera", "pas", "riera", "torrent",
                  "volta", "pujada", "costa", "rec"}
MAX_VMP = 25


@dataclass(frozen=True)
class Tramo:
    ida: int            # km/h en el sentido del dibujo de OSM; 0 = prohibido
    vuelta: int         # km/h en el sentido contrario; 0 = prohibido
    tipo: str           # bici | bici_acera | calle30 | calle20 | peatonal | excluido
    motivo: str
    avisos: tuple = ()

    @property
    def permitido(self):
        return bool(self.ida or self.vuelta)


@dataclass(frozen=True)
class Municipal:
    """Lo que dicen los datos abiertos del Ayuntamiento sobre un tramo de OSM."""
    es30: bool = False
    ida: bool = True    # False = el Ayuntamiento contradice circular en ese sentido
    vuelta: bool = True
    exacta: bool = False      # la calle 30 cae justo encima, no en una calzada paralela
    unica: bool = False       # plataforma única
    vianants: bool = False    # calle sin vehículos motorizados
    amb: str = ""             # tipo según el AMB: calle30 | convivencia | pacificada | vianants | carril | acera


SIN_DATO = Municipal()


@dataclass(frozen=True)
class Norma:
    """En qué se aparta de Barcelona la ordenanza de un municipio."""
    peatonal: bool = False    # ¿se puede ir por las calles peatonales?
    plataforma: int = 10      # km/h en plataforma única
    basica: bool = True       # ¿se puede ir por la calzada de las vías principales de 30?
    fuente: str = ""
    censo: bool = False       # ¿publica todas sus calles 30, de plataforma única y peatonales?


# Varias ordenanzas solo abren las calles peatonales de más de 3 m libres. Como el ancho no consta, se excluyen.
NORMAS = {
    "08019": Norma(True, 20, fuente="OC 14 ter", censo=True),
    "08015": Norma(fuente="modificación aprobada inicialmente, BOPB 13-6-2025, art. 18-bis-b"),
    "08073": Norma(basica=False, fuente="ordenanza de circulación de 3-9-2019, art. 12.2 y 12.10"),
    "08077": Norma(plataforma=20, fuente="BOPB 19-7-2019, art. 15 a 17"),
    "08101": Norma(fuente="texto no localizado: se aplica lo más estricto de los demás"),
    "08194": Norma(plataforma=20, fuente="ordenanza de cicles i VMP de 2023, art. 15"),
    "08211": Norma(plataforma=20, fuente="BOPB 15-3-2021, art. 13 a 17"),
    "08217": Norma(plataforma=20, fuente="ordenanza de mobilitat sostenible de 2024, art. 49 y anexo 3"),
    "08221": Norma(plataforma=20, fuente="BOPB 15-10-2020, art. 15 a 17"),
    "08245": Norma(plataforma=20, fuente="ordenanza de circulación de Santa Coloma, subsección 5a3"),
}
BARCELONA = NORMAS["08019"]
FIABLES = {"residential", "unclassified", "tertiary", "secondary"}
PRINCIPALES = {"primary", "primary_link", "secondary", "secondary_link", "tertiary", "tertiary_link"}


def norma_comun(municipios):
    """La más estricta en cada punto, para las vías que pasan de un municipio a otro."""
    n = [NORMAS[m] for m in municipios]
    return n[0] if len(n) == 1 else Norma(all(x.peatonal for x in n), min(x.plataforma for x in n), all(x.basica for x in n),
                                          censo=all(x.censo for x in n))


def excluido(motivo, *avisos):
    return Tramo(0, 0, "excluido", motivo, avisos)


def velocidad(valor):
    """km/h de una etiqueta maxspeed; None si falta o no se entiende."""
    if not valor:
        return None
    if valor.strip().isdigit():
        return int(valor)
    return {"ES:zone30": 30, "ES:zone:30": 30, "ES:living_street": 20, "ES:urban": 50, "walk": 10}.get(valor)


def sentidos(t):
    """(ida, vuelta) permitidos, o None si es variable. Las excepciones para bicis no valen para VMP."""
    v = t.get("oneway")
    if v in ("reversible", "alternating"):
        return None
    if v == "-1":
        return False, True
    if v in ("yes", "true", "1") or t.get("junction") in ("roundabout", "circular"):
        return True, False
    if v is None and "yes" in (t.get("oneway:bicycle"), t.get("oneway:motor_vehicle"), t.get("oneway:vehicle")):
        return True, False
    return True, True


def _acceso_vetado(t):
    vmp = t.get("small_electric_vehicle") or t.get("electric_scooter")
    if vmp in ("no", "private"):
        return "Señalizado como prohibido para VMP"
    # Si la bici tiene permiso propio, un horario para los demás vehículos no la afecta.
    if "bicycle:conditional" in t or t.get("bicycle") not in ("yes", "designated") and any(
            k + ":conditional" in t for k in ("access", "vehicle")):
        return "Acceso con horario o condiciones: no se puede asegurar"
    if t.get("bicycle") in ("no", "private", "dismount"):
        return "Prohibido a bicicletas en OSM; no consta permiso para VMP"
    general = t.get("vehicle") or t.get("access")
    # Un carril bici cerrado a los vehículos pero con permiso expreso para bicis es un carril bici normal (p. ej. Numància).
    if general in ACCESO_NO and not (t["highway"] == "cycleway" and t.get("bicycle") in ("yes", "designated")):
        return "Acceso privado o restringido"
    return None


def _carril_bici(t):
    """Sentidos (ida, vuelta) con carril bici pintado o segregado dentro de la propia calzada."""
    ida = vuelta = False
    unico = t.get("oneway") in ("yes", "1", "true") or t.get("junction") == "roundabout"
    for lado in ("", ":both", ":right", ":left"):
        valor = t.get("cycleway" + lado)
        if valor in ("opposite_lane", "opposite_track"):
            vuelta = True
        if valor not in ("lane", "track") or t.get(f"cycleway{lado}:lane") == "pictogram":
            continue
        propio = t.get(f"cycleway{lado}:oneway")
        if propio == "no":
            ida = vuelta = True
        elif propio == "-1":
            vuelta = True
        elif propio == "yes" or unico or lado == ":right":
            ida = True
        elif lado == ":left":
            vuelta = True
        else:
            ida = vuelta = True
    return ida, vuelta


def _via_ciclista(t, amb=""):
    """(tipo, motivo). Todos los carriles bici se calculan a 25 km/h por decisión del usuario, también los de acera."""
    compartida = t.get("foot") in ("yes", "designated", "permissive") or t.get("segregated") == "no"
    en_acera = t["highway"] != "cycleway" or t.get("footway") == "sidewalk" or t.get("surface") == "paving_stones"
    if amb == "acera":
        return "bici_acera", "Acera bici según el AMB"
    # En OSM un "cycleway" es solo para bicis salvo que se diga otra cosa; el asfalto descarta que sea acera.
    if not compartida and not en_acera and (
            amb == "carril" or t.get("segregated") == "yes" or t.get("foot") == "no" or t.get("surface") == "asphalt"):
        return "bici", "Carril bici separado de los peatones (OC 14 ter.3.b)"
    if compartida or en_acera:
        return "bici_acera", "Carril bici en acera o junto a peatones"
    return "bici_acera", "Carril bici sin dato de separación"


def _limite_calzada(t, muni, norma):
    """(límite, motivo, avisos) o (None, motivo, avisos) si no se puede asegurar que sea de 30 o menos."""
    via = t["highway"]
    valores = [velocidad(t[k]) for k in ("maxspeed", "maxspeed:forward", "maxspeed:backward") if k in t]
    # El tipo de calle del AMB manda sobre el límite de OSM y sobre las capas del Ayuntamiento, por decisión del usuario.
    if muni.amb in ("calle30", "convivencia", "pacificada"):
        tope = 30 if muni.amb == "calle30" and via != "living_street" else norma.plataforma
        osm = max((v for v in valores if v), default=tope)
        if muni.amb != "pacificada" or not valores:  # "pacificada" no dice el límite: si OSM lo da, vale OSM
            nombre = {"calle30": "Calle 30", "convivencia": "Calle de convivencia", "pacificada": "Vía pacificada"}[muni.amb]
            contra = ("amb_contradice",) if osm > 30 else ()
            return min(tope, osm), f"{nombre} según el AMB" + (f" (OSM dice {osm} km/h)" if contra else ""), ("amb",) + contra
    if None in valores:
        return None, "Límite de velocidad ilegible en OSM", ()
    unico = sentidos(t) != (True, True)
    un_carril = t.get("lanes") == ("1" if unico else "2")
    if valores:
        limite = max(valores)
        # El Ayuntamiento es quien fija el límite. No basta en carreteras, vías anchas o primarias ni ramales de enlace.
        ancha = t.get("lanes", "1") not in (("1", "2") if unico else ("1", "2", "3"))
        if limite > 30 and muni.exacta and via in FIABLES and not ancha and not (t.get("name") or "").startswith("Carretera"):
            return 30, f"Calle 30 según el Ayuntamiento (OSM dice {limite} km/h)", ("municipal",)
        if limite > 30:
            if muni.es30:
                return None, f"Contradicción: OSM dice {limite} km/h y el Ayuntamiento calle 30", ("conflicto",)
            return None, f"Límite de {limite} km/h sin carril bici (OC 14 ter.3.a)", ()
        if via == "living_street":
            limite = min(limite, norma.plataforma)
        dudoso = limite == 30 and via != "service" and not muni.es30
        if dudoso and norma.censo and via in PRINCIPALES and not un_carril:
            return None, "Vía principal que OSM da de 30 km/h y no consta entre las calles 30 del Ayuntamiento", ("conflicto",)
        return limite, f"Límite de {limite} km/h según OSM" + (" y Ayuntamiento" if muni.es30 else ""), (
            ("sin_confirmar",) if dudoso else ())
    if via == "living_street":
        return norma.plataforma, f"Calle residencial o plataforma única: {norma.plataforma} km/h por norma", ("deducido",)
    if via == "service":
        return None, "Vía de servicio sin límite de velocidad conocido", ()
    if muni.es30:
        return 30, "Calle 30 según el Ayuntamiento", ("municipal",)
    if un_carril:
        return 30, "Un solo carril por sentido: 30 km/h por norma (OC 11.2 y RGC 50.1.b)", ("deducido",)
    return None, "Límite de velocidad desconocido", ("sin_limite",)


def clasificar(t, muni=SIN_DATO, paseo=False, norma=BARCELONA):
    """Decide si un VMP puede circular por una vía de OSM.

    muni: contraste municipal. paseo: la vía peatonal discurre junto a la calzada del mismo nombre.
    """
    via = t["highway"]
    if via == "cycleway" or (via in ("footway", "path") and (t.get("bicycle") == "designated" or muni.amb in ("carril", "acera"))):
        vetado = _acceso_vetado(t)
        if vetado:
            return excluido(vetado)
        if via != "cycleway" and t.get("surface") in ("ground", "dirt", "unpaved", "gravel", "fine_gravel", "compacted"):
            return excluido("Camino sin pavimentar: no consta como vía ciclista urbana")
        s = sentidos(t)
        if s is None:
            return excluido("Sentido variable")
        return Tramo(MAX_VMP * s[0], MAX_VMP * s[1], *_via_ciclista(t, muni.amb))
    if via in ("footway", "path", "steps", "corridor", "track", "bridleway"):
        return excluido("Acera, camino o paso peatonal (OC 14 ter.2.f)")
    if via in VETADAS:
        return excluido("Autovía o ronda (RGC 38.4)")
    if via not in CALZADAS and via != "pedestrian":
        return excluido("Tipo de vía no apto o desconocido")

    vetado = _acceso_vetado(t)
    if vetado:
        return excluido(vetado)
    s = sentidos(t)
    if s is None:
        return excluido("Sentido variable")
    ida, vuelta = s[0] and muni.ida, s[1] and muni.vuelta
    avisos = ("sentido",) if (ida, vuelta) != s else ()

    if via == "pedestrian" and not norma.peatonal:
        return excluido("Calle peatonal: su municipio no la permite o depende del ancho, que no consta")
    if via == "pedestrian":
        if t.get("area") == "yes":
            return excluido("Plaza o superficie peatonal, no es una calle")
        if (t.get("name") or "").lower().split(" ")[0] not in CALLE_PEATONAL:
            return excluido("Zona peatonal que no consta como calle (OC 14 ter.2.f)")
        if paseo:
            return excluido("Paseo o acera junto a la calzada, no es una calle peatonal (OC 14 ter.2.f)")
        if norma.censo and not (muni.vianants or muni.unica or muni.es30 or
                                    muni.amb in ("vianants", "convivencia", "pacificada") or t.get("bicycle") in ("yes", "designated")):
            return excluido("Peatonal en OSM, pero no consta entre las calles peatonales del Ayuntamiento")
        if t.get("tunnel") == "yes":
            return excluido("Túnel sin carril bici (RGC 38.4)")
        if not (ida or vuelta):
            return excluido("Contradicción de sentido entre OSM y Ayuntamiento", "conflicto")
        v = min(velocidad(t.get("maxspeed")) or 10, 10)
        return Tramo(v * ida, v * vuelta, "peatonal", "Calle peatonal, con prioridad del peatón (OC 14 ter.2.k)", avisos)

    if t.get("area") == "yes":
        return excluido("Superficie, no es una calle")
    if via == "service" and t.get("service") in ("parking_aisle", "driveway", "emergency_access", "drive-through"):
        return excluido("Aparcamiento o acceso privado")
    # El "carril bici" que el AMB anota en una calzada suele ir separado y ya está como vía propia: no abre la calzada.
    bici = _carril_bici(t)
    limite, motivo, extra = _limite_calzada(t, muni, norma)
    if muni.unica and (limite or 0) > 20 or muni.unica and "sin_limite" in extra:
        limite, motivo, extra = 20, "Plataforma única según el Ayuntamiento: 20 km/h (OC 11.3)", ("municipal",)
    elif muni.vianants and "sin_limite" in extra:
        limite, extra = 10, ("municipal",)
    calzada = None
    if t.get("bicycle") == "use_sidepath":
        calzada = "Carril bici paralelo obligatorio: calzada excluida"
    elif t.get("tunnel") == "yes":
        calzada = "Túnel sin carril bici (RGC 38.4)"
    elif CARRETERA.search(t.get("ref", "")) and not muni.es30 and muni.amb not in ("calle30", "convivencia", "pacificada"):
        calzada = "Carretera o travesía (RGC 38.4)"
    elif limite is None:
        calzada, avisos = motivo, extra
    elif not (ida or vuelta):
        calzada, avisos = "Contradicción de sentido entre OSM y Ayuntamiento", ("conflicto",)
    cerrada = t.get("motor_vehicle") in MOTOR_NO or muni.vianants or muni.amb == "vianants"
    if calzada is None and (cerrada or t.get("lanes") == "1") and "designated" in (t.get("psv"), t.get("bus")):
        calzada, avisos = "Reservada al bus (OC 14 ter.2): no consta permiso para VMP", ()
    # Si el AMB dice que es una calle 30, no es peatonal; con los motores del todo prohibidos, sigue la duda.
    if calzada is None and cerrada and not norma.peatonal and (muni.amb != "calle30" or muni.vianants or t.get("motor_vehicle") == "no"):
        calzada, avisos = "Motor restringido: puede ser una calle peatonal, vedada a VMP en su municipio", ()
    if calzada is None and via in PRINCIPALES and not norma.basica:
        calzada, avisos = "Puede ser de la red básica de Cornellà, vedada a VMP (art. 12.2)", ()
    # En una calle de 10 o 20, su carril bici tampoco da derecho a ir más rápido.
    carril = min(limite or MAX_VMP, MAX_VMP)
    if calzada is None:
        avisos += extra
        v = min(limite, 10 if cerrada else MAX_VMP)
        tipo = "peatonal" if cerrada else "calle20" if limite <= 20 else "calle30"
        if cerrada:
            motivo = "Calle con motor restringido: se trata como peatonal (OC 14 ter.2.k)"
        # El carril bici de la propia vía añade sentidos que la calzada no permite.
        return Tramo(max(v * ida, carril * bici[0]), max(v * vuelta, carril * bici[1]), tipo, motivo, avisos)
    if any(bici):
        return Tramo(carril * bici[0], carril * bici[1], "bici", "Solo por el carril bici de la vía (OC 14 ter.3.b)")
    return excluido(calzada, *avisos)


def a_pie(t):
    """¿Se puede ir andando empujando el patinete? Sin escaleras ni carreteras sin acera."""
    via, pie = t["highway"], t.get("foot")
    if via not in CALZADAS | {"pedestrian", "footway", "path", "cycleway"} or t.get("indoor") == "yes":
        return False
    if pie in ("no", "private", "customers") or (pie is None and t.get("access") in ACCESO_NO):
        return False
    if via == "cycleway":
        return pie in ("yes", "designated", "permissive")
    if via == "service" and t.get("service") in ("parking_aisle", "driveway", "emergency_access", "drive-through"):
        return False
    if via in CALZADAS - {"living_street", "residential", "service"}:
        acera = t.get("sidewalk") or t.get("sidewalk:both")
        if acera in ("no", "none") or (acera is None and (t.get("tunnel") == "yes" or CARRETERA.search(t.get("ref", "")))):
            return False
    return True
