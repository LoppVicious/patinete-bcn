"""Descarga los datos de origen en datos/. Uso: py generador/descargar.py"""
import io
import json
import pathlib
import ssl
import urllib.parse
import urllib.request
import zipfile

import certifi

DATOS = pathlib.Path(__file__).resolve().parent.parent / "datos"
# El almacén de Windows puede tener raíces caducadas; certifi trae las vigentes.
TLS = ssl.create_default_context(cafile=certifi.where())
AGENTE = {"User-Agent": "ruta-vmp-bcn/0.1"}
OVERPASS = "https://overpass-api.de/api/interpreter"
CKAN = "https://opendata-ajuntament.barcelona.cat/data/api/3/action/package_show?id="
# Sant Just y Sant Joan Despí no se pidieron, pero son el único paso hacia Sant Feliu.
MUNICIPIOS = {"08019": "Barcelona", "08101": "L'Hospitalet de Llobregat", "08077": "Esplugues de Llobregat",
              "08073": "Cornellà de Llobregat", "08217": "Sant Joan Despí", "08221": "Sant Just Desvern",
              "08211": "Sant Feliu de Llobregat", "08194": "Sant Adrià de Besòs", "08245": "Santa Coloma de Gramenet",
              "08015": "Badalona"}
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
    with urllib.request.urlopen(urllib.request.Request(url, cuerpo, AGENTE), timeout=300, context=TLS) as r:
        return r.read()


def bajar_osm(consulta, archivo, minimo):
    osm = pedir(OVERPASS, urllib.parse.urlencode({"data": consulta.replace("MUNICIPIOS", "|".join(MUNICIPIOS))}).encode())
    leido = json.loads(osm)
    # Overpass responde 200 aunque la consulta se corte a medias: lo avisa en "remark".
    if leido.get("remark") or len(leido["elements"]) < minimo:
        raise SystemExit(f"Respuesta de OSM incompleta: {leido.get('remark')}")
    (DATOS / archivo).write_bytes(osm)
    return leido


def main():
    DATOS.mkdir(exist_ok=True)
    leido = bajar_osm(CONSULTA, "osm.json", 100_000)
    bajar_osm(LUGARES, "lugares.json", 20_000)
    fechas = {"osm": leido["osm3s"]["timestamp_osm_base"]}

    for conjunto, destino in (("carrers-30-bcn", "calles30"), ("carril-bici", "carril_bici"),
                              ("carrers-plataforma-unica-bcn", "plataforma_unica"), ("carrers-vianants-bcn", "vianants")):
        recursos = json.loads(pedir(CKAN + conjunto))["result"]["resources"]
        # Los nombres empiezan por "2026_3T_...", así que el mayor es el más reciente.
        ultimo = max((r for r in recursos if r["name"][:4].isdigit() and r["name"][5:7] in ("1T", "2T", "3T", "4T")
                      and r["name"].lower().endswith(".zip")), key=lambda r: r["name"][:7])
        with zipfile.ZipFile(io.BytesIO(pedir(ultimo["url"]))) as z:
            for n in z.namelist():
                if n.lower().endswith((".shp", ".dbf")):
                    (DATOS / (destino + n[-4:].lower())).write_bytes(z.read(n))
        fechas[destino] = ultimo["name"][:7]
    (DATOS / "fechas.json").write_text(json.dumps(fechas), encoding="utf-8")
    print(fechas, len(leido["elements"]), "elementos OSM")


if __name__ == "__main__":
    main()
