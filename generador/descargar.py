"""Descarga los datos de origen en datos/. Uso: py generador/descargar.py"""
import http.client
import io
import json
import pathlib
import re
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile

import certifi

import alturas

DATOS = pathlib.Path(__file__).resolve().parent.parent / "datos"
# Lo último que se bajó del Ayuntamiento: cambia cada trimestre como mucho, y su web no deja descargarlo desde GitHub.
COPIA = pathlib.Path(__file__).resolve().parent / "ayuntamiento.zip"
MUNICIPALES = {"censo": "cens-locals-planta-baixa-act-economica", "calles30": "carrers-30-bcn", "carril_bici": "carril-bici",
               "plataforma_unica": "carrers-plataforma-unica-bcn", "vianants": "carrers-vianants-bcn"}
# El almacén de Windows puede tener raíces caducadas; certifi trae las vigentes.
TLS = ssl.create_default_context(cafile=certifi.where())
AGENTE = {"User-Agent": "ruta-vmp-bcn/0.1"}
OVERPASS = "https://overpass-api.de/api/interpreter"
OVERTURE = "https://overturemaps-us-west-2.s3.amazonaws.com"
CKAN = "https://opendata-ajuntament.barcelona.cat/data/api/3/action/package_show?id="
# Sant Just y Sant Joan Despí no se pidieron, pero son el único paso hacia Sant Feliu.
MUNICIPIOS = {"08019": "Barcelona", "08101": "L'Hospitalet de Llobregat", "08077": "Esplugues de Llobregat",
              "08073": "Cornellà de Llobregat", "08217": "Sant Joan Despí", "08221": "Sant Just Desvern",
              "08211": "Sant Feliu de Llobregat", "08194": "Sant Adrià de Besòs", "08245": "Santa Coloma de Gramenet",
              "08015": "Badalona"}
# Capa pública del visor de la bicicleta del AMB (CC BY 4.0). Cada fila es una vía con su tipo, revisado por el AMB.
AMB = ("https://ide.amb.cat/portal/sharing/servers/e9267b084ab345e788afd291f6edfdf9/rest/services/Mobilitat/"
       "visor_bici_pro/MapServer/0/query?")
# "road" y vacío: carriles que trazó el propio AMB. Las aceras van aparte para no confundirlas con el carril de al lado.
CLASES = {"cycleway": "carril", "road": "carril", None: "carril", "footway": "acera", "path": "acera", "track": "acera",
          "pedestrian": "pedestrian"}


def tipo_amb(general, detalle):
    if detalle in ("Carrer de vianants", "Carrer de convivència"):
        return "vianants" if detalle == "Carrer de vianants" else "convivencia"
    if detalle in ("Carril bus-bici", "Vorera compartida"):
        return "acera" if general in ("Vorera bici", "Carril bici") and detalle == "Vorera compartida" else "otro"
    if general == "Altres vies pacificades":
        return "pacificada" if detalle in (None, "Via pacificada", "Vía pacificada", "Carrer 30") else "otro"
    if general == "Carril bici":
        return "acera" if detalle == "Vorera bici" else "carril"
    # "Otro" también se guarda: si dos tipos se solapan en una calle, no hay uno claro.
    return {"Carrer 30": "calle30", "Vorera bici": "acera"}.get(general, "otro")


CONSULTA = """[out:json][timeout:240];
rel["boundary"="administrative"]["ine:municipio"~"^(MUNICIPIOS)$"]->.muni;
.muni map_to_area->.a;
way(area.a)[highway]->.vias;
.muni out geom;
.vias out body;
node(w.vias); out body qt;
rel(bw.vias)[type=restriction]; out body;"""
LUGARES = """[out:json][timeout:240];
rel["boundary"="administrative"]["ine:municipio"~"^(MUNICIPIOS)$"];
map_to_area->.a;
nwr(area.a)[name][~"^(shop|amenity|tourism|leisure|office|healthcare|craft)$"~"."];
out tags center qt;"""


def pedir(url, cuerpo=None):
    # Overpass y el IGN fallan a ratos por exceso de peticiones: se espera y se vuelve a intentar.
    for espera in (15, 60, 180, None):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, cuerpo, AGENTE), timeout=300, context=TLS) as r:
                return r.read()
        except (OSError, http.client.HTTPException) as e:
            if espera is None or isinstance(e, urllib.error.HTTPError) and e.code < 500 and e.code != 429:
                raise
            print(f"{url[:60]}: {e}. Se reintenta en {espera} s", flush=True)
            time.sleep(espera)


def bajar_osm(consulta, archivo, minimo):
    osm = pedir(OVERPASS, urllib.parse.urlencode({"data": consulta.replace("MUNICIPIOS", "|".join(MUNICIPIOS))}).encode())
    leido = json.loads(osm)
    # Overpass responde 200 aunque la consulta se corte a medias: lo avisa en "remark".
    if leido.get("remark") or len(leido["elements"]) < minimo:
        raise SystemExit(f"Respuesta de OSM incompleta: {leido.get('remark')}")
    (DATOS / archivo).write_bytes(osm)
    return leido


def recurso_ultimo(conjunto, fin):
    """El fichero más reciente de un conjunto: sus nombres empiezan por el año y, si lo hay, el trimestre."""
    recursos = json.loads(pedir(CKAN + conjunto))["result"]["resources"]
    return max((r for r in recursos if r["name"][:4].isdigit() and r["name"].lower().endswith(fin)), key=lambda r: r["name"][:7])


def bajar_municipales():
    """Censo de locales y capas de calles del Ayuntamiento: los de la copia, salvo que haya otros más nuevos. Devuelve sus fechas."""
    fechas, archivos = {}, {}
    if COPIA.exists():
        with zipfile.ZipFile(COPIA) as z:
            archivos = {n: z.read(n) for n in z.namelist()}
        fechas = json.loads(archivos.pop("fechas.json"))
    antes = dict(fechas)
    for destino, conjunto in MUNICIPALES.items():
        try:
            ultimo = recurso_ultimo(conjunto, ".csv" if destino == "censo" else ".zip")
            fecha = ultimo["name"][:4 if destino == "censo" else 7]
            if fecha == fechas.get(destino):
                continue
            datos = pedir(ultimo["url"])
        except urllib.error.HTTPError as e:
            if e.code != 403 or destino not in fechas:
                raise
            print(f"::warning::El Ayuntamiento no deja bajar {destino}: se usa el de {fechas[destino]}. Ejecuta descargar.py en un ordenador.")
            continue
        if destino == "censo":
            archivos["censo.csv"] = datos
        else:
            with zipfile.ZipFile(io.BytesIO(datos)) as z:
                archivos |= {destino + n[-4:].lower(): z.read(n) for n in z.namelist() if n.lower().endswith((".shp", ".dbf"))}
        fechas[destino] = fecha
    for n, contenido in archivos.items():
        (DATOS / n).write_bytes(contenido)
    if fechas != antes:
        with zipfile.ZipFile(COPIA, "w", zipfile.ZIP_LZMA) as z:
            for n, contenido in archivos.items():
                z.writestr(n, contenido)
            z.writestr("fechas.json", json.dumps(fechas))
    return fechas


def bajar_overture():
    """Comercios y portales de Overture Maps. Los comercios que solo vienen de registros mercantiles no se bajan: muchos no son un local."""
    import duckdb  # solo hace falta aquí: py -m pip install duckdb
    lista = pedir(OVERTURE + "/?list-type=2&prefix=release/&delimiter=/").decode()
    version = max(re.findall(r"<Prefix>release/([\d.-]+)/</Prefix>", lista))
    c = duckdb.connect()
    c.execute("install httpfs; load httpfs; set s3_region='us-west-2'; set threads=4")
    filas = c.execute(f"""select names.primary, taxonomy.primary, addresses[1].freeform, (bbox.xmin + bbox.xmax) / 2, (bbox.ymin + bbox.ymax) / 2
        from read_parquet('s3://overturemaps-us-west-2/release/{version}/theme=places/type=place/*')
        where bbox.xmin between 2.0 and 2.3 and bbox.ymin between 41.3 and 41.5 and confidence >= .6 and names.primary is not null
        and coalesce(operating_status, 'open') = 'open'
        and len(list_filter(sources, lambda s: s.dataset not in ('Overture', 'BrightQuery'))) > 0 order by confidence desc, id""").fetchall()
    if len(filas) < 40_000:
        raise SystemExit(f"Respuesta de Overture incompleta: {len(filas)}")
    (DATOS / "overture.json").write_text(json.dumps(filas, ensure_ascii=False), encoding="utf-8")
    # Portales oficiales, para buscar direcciones sin conexión.
    portales = c.execute(f"""select street, number, address_levels[1].value, round((bbox.xmin + bbox.xmax) / 2, 5), round((bbox.ymin + bbox.ymax) / 2, 5)
        from read_parquet('s3://overturemaps-us-west-2/release/{version}/theme=addresses/type=address/*')
        where bbox.xmin between 2.0 and 2.3 and bbox.ymin between 41.3 and 41.5 and street is not null
        and list_contains(?, address_levels[1].value) order by street, number, id""", [list(MUNICIPIOS.values())]).fetchall()
    if len(portales) < 200_000:
        raise SystemExit(f"Portales incompletos: {len(portales)}")
    (DATOS / "portales.json").write_text(json.dumps(portales, ensure_ascii=False), encoding="utf-8")
    return version


def bajar_amb():
    lugares = ",".join("'" + n.replace("'", "''") + "'" for n in MUNICIPIOS.values())
    comun = {"where": f"amb_tip_general IS NOT NULL AND UPPER(amb_name_muni) IN ({lugares.upper()})", "f": "json"}
    total = json.loads(pedir(AMB + urllib.parse.urlencode(comun | {"returnCountOnly": "true"})))["count"]
    filas = []
    while len(filas) < total:
        pagina = json.loads(pedir(AMB + urllib.parse.urlencode(comun | {
            "outFields": "id,amb_tip_general,amb_tip_detall,amb_estat,highway", "outSR": 25831, "geometryPrecision": 1,
            "orderByFields": "id", "resultOffset": len(filas), "resultRecordCount": 2000}))).get("features")
        if not pagina:
            break
        filas += pagina
    if len(filas) != total or total < 20_000:
        raise SystemExit(f"Respuesta del AMB incompleta: {len(filas)} de {total}")
    vias = {"calzada": [], "pedestrian": [], "carril": [], "acera": []}
    for f in filas:
        a = f["attributes"]
        if "geometry" not in f or a["amb_estat"] in ("Pendent de projecte", "En construcció", "En obres"):
            continue
        vias[CLASES.get(a["highway"], "calzada")].append([tipo_amb(a["amb_tip_general"], a["amb_tip_detall"]), f["geometry"]["paths"]])
    (DATOS / "amb.json").write_text(json.dumps(vias), encoding="utf-8")
    return total


def main():
    DATOS.mkdir(exist_ok=True)
    leido = bajar_osm(CONSULTA, "osm.json", 100_000)
    bajar_osm(LUGARES, "lugares.json", 20_000)
    print(bajar_amb(), "vías del AMB")
    if not alturas.completo(DATOS / "alturas.bin"):  # el terreno no cambia: basta con bajarlo una vez
        alturas.descargar(pedir, DATOS / "alturas.bin")
    fechas = {"osm": leido["osm3s"]["timestamp_osm_base"], "overture": bajar_overture(), **bajar_municipales()}
    (DATOS / "fechas.json").write_text(json.dumps(fechas), encoding="utf-8")
    print(fechas, len(leido["elements"]), "elementos OSM")


if __name__ == "__main__":
    main()
