"""Geometría en metros (UTM 31N, ETRS89) y lectura de shapefiles municipales."""
import math
import struct
from collections import defaultdict

_A, _F, _K0 = 6378137.0, 1 / 298.257222101, 0.9996
_E2 = _F * (2 - _F)
_EP2 = _E2 / (1 - _E2)


def utm(lon, lat):
    """(lon, lat) en grados -> (x, y) en metros, huso 31 (meridiano central 3º E)."""
    f, l = math.radians(lat), math.radians(lon - 3)
    s, c, t = math.sin(f), math.cos(f), math.tan(f) ** 2
    n = _A / math.sqrt(1 - _E2 * s * s)
    cc, a = _EP2 * c * c, l * c
    e4, e6 = _E2 ** 2, _E2 ** 3
    m = _A * ((1 - _E2 / 4 - 3 * e4 / 64 - 5 * e6 / 256) * f
              - (3 * _E2 / 8 + 3 * e4 / 32 + 45 * e6 / 1024) * math.sin(2 * f)
              + (15 * e4 / 256 + 45 * e6 / 1024) * math.sin(4 * f) - (35 * e6 / 3072) * math.sin(6 * f))
    x = _K0 * n * (a + (1 - t + cc) * a ** 3 / 6 + (5 - 18 * t + t * t + 72 * cc - 58 * _EP2) * a ** 5 / 120) + 500000
    y = _K0 * (m + n * math.tan(f) * (a * a / 2 + (5 - t + 9 * cc + 4 * cc * cc) * a ** 4 / 24
                                      + (61 - 58 * t + t * t + 600 * cc - 330 * _EP2) * a ** 6 / 720))
    return x, y


def longitud(linea):
    return sum(math.dist(p, q) for p, q in zip(linea, linea[1:]))


def simplificar(linea, tolerancia):
    """Índices de los puntos que conservan la forma de la línea (Douglas-Peucker)."""
    guardar, pila = {0, len(linea) - 1}, [(0, len(linea) - 1)]
    while pila:
        i, j = pila.pop()
        (ax, ay), (bx, by) = linea[i], linea[j]
        dx, dy = bx - ax, by - ay
        l2 = dx * dx + dy * dy
        peor, k = tolerancia, None
        for m in range(i + 1, j):
            px, py = linea[m][0] - ax, linea[m][1] - ay
            t = max(0, min(1, (px * dx + py * dy) / l2)) if l2 else 0
            d = math.hypot(px - t * dx, py - t * dy)
            if d > peor:
                peor, k = d, m
        if k is not None:
            guardar.add(k)
            pila += [(i, k), (k, j)]
    return sorted(guardar)


def leer_shp(ruta):
    """Lista de (tooltip, [líneas]) de un shapefile de polilíneas con su .dbf."""
    shp, dbf = ruta.with_suffix(".shp").read_bytes(), ruta.with_suffix(".dbf").read_bytes()
    n, cab, largo = struct.unpack_from("<IHH", dbf, 4)
    campos, pos, o = {}, 1, 32
    while dbf[o] != 13:
        campos[dbf[o:o + 11].split(b"\0")[0].decode()] = (pos, dbf[o + 16])
        pos += dbf[o + 16]
        o += 32
    ini, tam = campos["TOOLTIP"]
    salida, o = [], 100
    for i in range(n):
        contenido = struct.unpack_from(">i", shp, o + 4)[0] * 2
        c = o + 8
        lineas = []
        if struct.unpack_from("<i", shp, c)[0] in (3, 13, 23):
            partes, puntos = struct.unpack_from("<ii", shp, c + 36)
            cortes = list(struct.unpack_from(f"<{partes}i", shp, c + 44)) + [puntos]
            xy = struct.unpack_from(f"<{2 * puntos}d", shp, c + 44 + 4 * partes)
            pts = list(zip(xy[::2], xy[1::2]))
            lineas = [pts[a:b] for a, b in zip(cortes, cortes[1:])]
        r = cab + i * largo + ini
        salida.append((dbf[r:r + tam].decode("utf-8", "replace").strip(), lineas))
        o = c + contenido
    return salida


class Indice:
    """Busca qué líneas de referencia acompañan a otra línea (cerca y casi paralelas)."""
    CELDA = 40

    def __init__(self, elementos):
        self.celdas = defaultdict(list)
        for dato, lineas in elementos:
            for linea in lineas:
                for p, q in zip(linea, linea[1:]):
                    if p == q:
                        continue
                    seg = (p, q, dato)
                    c = self.CELDA
                    for cx in range(int(min(p[0], q[0]) // c), int(max(p[0], q[0]) // c) + 1):
                        for cy in range(int(min(p[1], q[1]) // c), int(max(p[1], q[1]) // c) + 1):
                            self.celdas[cx, cy].append(seg)

    def cercanos(self, p, rumbo, radio, al_lado=False, angulo=25):
        """Lista de (dato, mismo_sentido) de los segmentos casi paralelos a menos de `radio` metros.

        al_lado: descarta los que son mera prolongación (el punto cae más allá de su extremo).
        """
        res, coseno, c = [], math.cos(math.radians(angulo)), self.CELDA
        for i in range(int((p[0] - radio) // c), int((p[0] + radio) // c) + 1):
            for j in range(int((p[1] - radio) // c), int((p[1] + radio) // c) + 1):
                for a, b, dato in self.celdas.get((i, j), ()):
                    dx, dy = b[0] - a[0], b[1] - a[1]
                    l2 = dx * dx + dy * dy
                    t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2
                    if al_lado and not 0 <= t <= 1:
                        continue
                    t = max(0, min(1, t))
                    if math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) < radio:
                        cos = (dx * rumbo[0] + dy * rumbo[1]) / math.sqrt(l2)
                        if abs(cos) >= coseno:
                            res.append((dato, cos > 0))
        return res

    def acompañan(self, linea, radio, paso, al_lado=False):
        """Un resultado de cercanos() por cada muestra tomada a lo largo de la línea."""
        res = []
        for p, q in zip(linea, linea[1:]):
            l = math.dist(p, q)
            if not l:
                continue
            u = ((q[0] - p[0]) / l, (q[1] - p[1]) / l)
            n = max(1, round(l / paso))
            for k in range(n):
                f = (k + .5) / n * l
                res.append(self.cercanos((p[0] + u[0] * f, p[1] + u[1] * f), u, radio, al_lado))
        return res
