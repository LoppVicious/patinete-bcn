"""Alturas del terreno (MDT de 5 m del IGN, CC BY 4.0) y metros de subida de cada tramo."""
import array
import functools
import math
import re
import urllib.parse
from concurrent.futures import ThreadPoolExecutor

SERVICIO = "https://servicios.idee.es/wcs-inspire/mdt?"
OESTE, SUR, LADO, COLUMNAS, FILAS = 2.00, 41.30, .02, 15, 11  # trozos de 0,02 grados
CELDAS = 444  # por lado de cada trozo
PASO = LADO / CELDAS
ANCHO, ALTO = COLUMNAS * CELDAS, FILAS * CELDAS


def descargar(pedir, archivo):
    """Guarda la malla en decímetros, de norte a sur."""
    malla = array.array("h", bytes(2 * ANCHO * ALTO))

    def trozo(cf):
        c, f = cf
        lon, lat = OESTE + c * LADO, SUR + (FILAS - 1 - f) * LADO
        consulta = [("service", "WCS"), ("version", "2.0.1"), ("request", "GetCoverage"), ("coverageId", "Elevacion4258_5"),
                    ("format", "application/asc"), ("subset", f"lat({lat:.2f},{lat + LADO:.2f})"), ("subset", f"long({lon:.2f},{lon + LADO:.2f})")]
        texto = pedir(SERVICIO + urllib.parse.urlencode(consulta)).decode("latin-1")
        nc, nr = (int(re.search(rf"{k}\s+(\d+)", texto)[1]) for k in ("ncols", "nrows"))
        cuerpo = re.split(r"cellsize\s+\S+\s+(?:NODATA_value\s+\S+)?", texto, flags=re.I)[1].split("--wcs")[0].split()
        if len(cuerpo) != nc * nr:
            raise SystemExit(f"Alturas incompletas en {lon:.2f}, {lat:.2f}")
        for y in range(CELDAS):
            fila = min(nr - 1, y * nr // CELDAS) * nc
            for x in range(CELDAS):
                h = float(cuerpo[fila + min(nc - 1, x * nc // CELDAS)])
                malla[(f * CELDAS + y) * ANCHO + c * CELDAS + x] = round(h * 10) if -50 < h < 3000 else 0  # el mar no trae dato
    with ThreadPoolExecutor(4) as hilos:
        list(hilos.map(trozo, [(c, f) for f in range(FILAS) for c in range(COLUMNAS)]))
    archivo.write_bytes(malla.tobytes())


def completo(archivo):
    return archivo.exists() and archivo.stat().st_size == 2 * ANCHO * ALTO


class Alturas:
    RADIO = 2  # celdas: media de unos 20 x 25 m, para que muros y bordillos no parezcan cuestas

    def __init__(self, archivo):
        self.malla = array.array("h")
        self.malla.frombytes(archivo.read_bytes())

    @functools.lru_cache(maxsize=None)
    def _celda(self, x, y):
        r = self.RADIO
        v = [self.malla[j * ANCHO + i] for j in range(max(0, y - r), min(ALTO, y + r + 1)) for i in range(max(0, x - r), min(ANCHO, x + r + 1))]
        return sum(v) / len(v) / 10 if v else 0

    def en(self, lon, lat):
        """Metros sobre el mar, interpolados entre las cuatro celdas vecinas."""
        x, y = (lon - OESTE) / PASO - .5, (SUR + FILAS * LADO - lat) / PASO - .5
        i, j = math.floor(x), math.floor(y)
        a, b = x - i, y - j
        return ((1 - a) * (1 - b) * self._celda(i, j) + a * (1 - b) * self._celda(i + 1, j)
                + (1 - a) * b * self._celda(i, j + 1) + a * b * self._celda(i + 1, j + 1))


def desnivel(perfil, minimo=1.5):
    """(subida, bajada) en metros de una lista de alturas. Los vaivenes de menos de `minimo` son ruido."""
    sube = baja = 0
    ancla = extremo = perfil[0]
    signo = 0
    for h in perfil[1:]:
        if signo >= 0 and h > extremo or signo <= 0 and h < extremo:
            extremo, signo = h, signo or (1 if h > ancla else -1)
        elif abs(h - extremo) >= minimo:
            sube, baja = sube + max(0, extremo - ancla), baja + max(0, ancla - extremo)
            ancla, extremo, signo = extremo, h, -signo
    # Lo que falte hasta el final cuenta entero: así, las subidas de tramos seguidos cuadran con la altura real.
    for a, b in ((ancla, extremo), (extremo, perfil[-1])):
        sube, baja = sube + max(0, b - a), baja + max(0, a - b)
    neto = perfil[-1] - perfil[0]
    return (max(0, neto), max(0, -neto)) if min(sube, baja) < minimo else (sube, baja)
