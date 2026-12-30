import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / "generador"))
from reglas import NORMAS, Municipal, clasificar, norma_comun


def c(highway, muni=Municipal(), paseo=False, norma=NORMAS["08019"], **t):
    t = {k.replace("__", ":"): v for k, v in t.items()}
    return clasificar({"highway": highway, **t}, muni, paseo, norma)


def v(tramo):
    return tramo.ida, tramo.vuelta


class Prohibidos(unittest.TestCase):
    def test_excluidos(self):
        casos = [
            c("footway"), c("footway", bicycle="yes"), c("steps"), c("path", bicycle="yes"), c("track", bicycle="yes"),
            c("motorway"), c("trunk", maxspeed="30"), c("busway"), c("construction"), c("road", maxspeed="30"),
            c("primary", maxspeed="50"), c("secondary", maxspeed="40"), c("residential"),
            c("residential", maxspeed="signals"), c("residential", maxspeed="30", access="private"),
            c("residential", maxspeed="30", access="psv"), c("residential", maxspeed="30", bicycle="no"),
            c("residential", maxspeed="30", small_electric_vehicle="no"), c("residential", maxspeed="30", tunnel="yes"),
            c("residential", maxspeed="30", bicycle="use_sidepath"), c("residential", maxspeed="30", oneway="reversible"),
            c("unclassified", maxspeed="30", ref="BV-1462"), c("service"), c("service", maxspeed="10", service="driveway"),
            c("cycleway", bicycle="no"), c("cycleway", access="no"),
            c("secondary", maxspeed="50", cycleway__right="share_busway"),
            c("secondary", maxspeed="50", cycleway__right="shared_lane"),
            c("secondary", maxspeed="50", cycleway__right="separate"),
        ]
        for i, t in enumerate(casos):
            self.assertFalse(t.permitido, f"caso {i}: {t}")

    def test_contradiccion_se_excluye_y_avisa(self):
        t = c("tertiary", Municipal(es30=True), maxspeed="50")
        self.assertFalse(t.permitido)
        self.assertIn("conflicto", t.avisos)


class Velocidades(unittest.TestCase):
    def test_nunca_mas_de_25(self):
        self.assertEqual(v(c("residential", maxspeed="30")), (25, 25))
        self.assertEqual(v(c("living_street", maxspeed="20")), (20, 20))
        self.assertEqual(v(c("living_street", maxspeed="10")), (10, 10))
        self.assertEqual(v(c("cycleway", segregated="yes")), (25, 25))

    def test_carril_bici_de_asfalto(self):
        self.assertEqual(v(c("cycleway", surface="asphalt")), (25, 25))
        # Por decisión del usuario, todos los carriles bici van a 25.
        for t in (dict(foot="yes"), dict(segregated="no"), dict(footway="sidewalk")):
            self.assertEqual(v(c("cycleway", surface="asphalt", **t)), (25, 25))
            self.assertEqual(c("cycleway", surface="asphalt", **t).tipo, "bici_acera")

    def test_capas_del_ayuntamiento(self):
        unica, vianants = Municipal(unica=True), Municipal(vianants=True)
        self.assertEqual(v(c("residential", unica)), (20, 20))
        self.assertEqual(v(c("residential", unica, maxspeed="30")), (20, 20))
        self.assertEqual(v(c("residential", unica, maxspeed="10")), (10, 10))
        self.assertFalse(c("residential", unica, maxspeed="50").permitido)
        self.assertEqual(v(c("residential", vianants)), (10, 10))
        self.assertEqual(v(c("residential", vianants, maxspeed="30")), (10, 10))

    def test_el_limite_oficial_manda_solo_si_es_la_misma_calle(self):
        igual, cerca = Municipal(True, exacta=True), Municipal(True)
        self.assertEqual(v(c("tertiary", igual, maxspeed="50")), (25, 25))
        self.assertFalse(c("tertiary", cerca, maxspeed="50").permitido)
        for t in (c("primary", igual, maxspeed="50"), c("secondary_link", igual, maxspeed="50"),
                  c("tertiary", igual, maxspeed="50", name="Carretera del Tibidabo"),
                  c("unclassified", igual, maxspeed="50", lanes="3", oneway="yes")):
            self.assertFalse(t.permitido, t)

    def test_via_principal_que_no_consta(self):
        self.assertFalse(c("secondary", maxspeed="30", lanes="2", oneway="yes").permitido)
        self.assertTrue(c("secondary", maxspeed="30", lanes="1", oneway="yes").permitido)
        self.assertTrue(c("secondary", Municipal(True), maxspeed="30", lanes="2", oneway="yes").permitido)
        self.assertTrue(c("secondary", maxspeed="30", norma=NORMAS["08101"]).permitido)

    def test_horario_que_no_afecta_a_la_bici(self):
        horario = {"access__conditional": "destination @ (Su 11:00-21:00)", "maxspeed": "30"}
        self.assertTrue(c("residential", bicycle="yes", **horario).permitido)
        self.assertFalse(c("residential", **horario).permitido)
        self.assertFalse(c("residential", bicycle="yes", bicycle__conditional="no @ (Su)", maxspeed="30").permitido)

    def test_diez_en_acera_o_sin_dato(self):
        for t in (c("cycleway"), c("cycleway", segregated="yes", foot="yes"), c("cycleway", segregated="no"),
                  c("footway", bicycle="designated"), c("cycleway", segregated="yes", surface="paving_stones")):
            self.assertEqual(v(t), (25, 25))

    def test_deducciones(self):
        self.assertIn("deducido", c("residential", lanes="1", oneway="yes").avisos)
        self.assertIn("deducido", c("residential", lanes="2").avisos)
        self.assertFalse(c("residential", lanes="2", oneway="yes").permitido)
        self.assertFalse(c("residential", lanes="1").permitido)
        self.assertEqual(v(c("residential", Municipal(es30=True))), (25, 25))


class Peatonales(unittest.TestCase):
    def test_calle_si_zona_no(self):
        self.assertEqual(v(c("pedestrian", Municipal(vianants=True), name="Carrer de Petritxol")), (10, 10))
        self.assertFalse(c("pedestrian", name="Carrer interior de manzana").permitido)
        self.assertEqual(v(c("pedestrian", name="Carrer del Consell de Cent", bicycle="designated")), (10, 10))
        for t in (c("pedestrian", Municipal(vianants=True), name="Plaça Reial"), c("pedestrian"),
                  c("pedestrian", Municipal(vianants=True), name="Rambla de Catalunya"),
                  c("pedestrian", name="Carrer A", area="yes"), c("pedestrian", name="Carrer A", bicycle="no"),
                  c("pedestrian", name="Carrer A", access="private"), c("pedestrian", paseo=True, name="Carrer A")):
            self.assertFalse(t.permitido, t)

    def test_motor_restringido(self):
        self.assertEqual(v(c("living_street", maxspeed="20", motor_vehicle="destination")), (10, 10))


class Sentidos(unittest.TestCase):
    def test_reservada_al_bus(self):
        bus = dict(maxspeed="30", oneway="yes", psv="designated")
        self.assertFalse(c("residential", motor_vehicle="destination", **bus).permitido)
        self.assertFalse(c("primary_link", lanes="1", **bus).permitido)
        self.assertTrue(c("residential", lanes="2", **bus).permitido)  # pasa el bus, pero no es solo suya
        self.assertEqual(v(c("residential", motor_vehicle="no", cycleway__right="track", **bus)), (25, 0))

    def test_carril_bici_no_supera_el_limite_de_la_calle(self):
        self.assertEqual(v(c("living_street", maxspeed="10", oneway="yes", cycleway__left="lane", cycleway__left__oneway="no")), (10, 10))
        self.assertEqual(v(c("secondary", maxspeed="50", oneway="yes", cycleway="lane")), (25, 0))

    def test_normas_de_cada_municipio(self):
        for ine, norma in NORMAS.items():
            bcn = ine == "08019"
            with self.subTest(ine):
                self.assertEqual(c("pedestrian", Municipal(vianants=True), name="Carrer Major", norma=norma).permitido, bcn)
                self.assertEqual(c("residential", maxspeed="30", motor_vehicle="no", norma=norma).permitido, bcn)
                self.assertEqual(v(c("residential", maxspeed="30", norma=norma)), (25, 25))
                self.assertFalse(c("residential", norma=norma).permitido)
                self.assertFalse(c("residential", maxspeed="50", norma=norma).permitido)
        self.assertEqual(c("living_street", norma=NORMAS["08015"]).ida, 10)
        self.assertEqual(c("living_street", norma=NORMAS["08077"]).ida, 20)

    def test_red_basica_de_cornella(self):
        cornella = NORMAS["08073"]
        self.assertFalse(c("secondary", maxspeed="30", norma=cornella).permitido)
        self.assertEqual(v(c("secondary", maxspeed="30", cycleway="track", norma=cornella)), (25, 25))

    def test_en_el_limite_manda_la_norma_mas_estricta(self):
        n = norma_comun(["08019", "08073"])
        self.assertEqual((n.peatonal, n.plataforma, n.basica), (False, 10, False))

    def test_direccion_unica(self):
        self.assertEqual(v(c("residential", maxspeed="30", oneway="yes")), (25, 0))
        self.assertEqual(v(c("residential", maxspeed="30", oneway="-1")), (0, 25))
        self.assertEqual(v(c("residential", maxspeed="30", junction="roundabout")), (25, 0))

    def test_excepcion_de_bicis_no_vale(self):
        self.assertEqual(v(c("residential", maxspeed="30", oneway="yes", oneway__bicycle="no")), (25, 0))
        self.assertEqual(v(c("residential", maxspeed="30", oneway="yes", cycleway="opposite")), (25, 0))

    def test_carril_bici_a_contramano_si_vale(self):
        t = c("residential", maxspeed="30", oneway="yes", cycleway__left="lane", cycleway__left__oneway="-1")
        self.assertEqual(v(t), (25, 25))
        t = c("secondary", maxspeed="50", oneway="yes", cycleway__right="lane")
        self.assertEqual((v(t), t.tipo), ((25, 0), "bici"))

    def test_solo_donde_coinciden_las_dos_fuentes(self):
        self.assertEqual(v(c("residential", Municipal(True, True, False), maxspeed="30")), (25, 0))
        t = c("residential", Municipal(True, False, True), maxspeed="30", oneway="yes")
        self.assertFalse(t.permitido)
        self.assertIn("conflicto", t.avisos)

    def test_el_amb_manda_en_el_tipo_de_calle(self):
        fuera, amb = NORMAS["08101"], lambda x: Municipal(amb=x)
        self.assertEqual(v(c("residential", amb("calle30"), norma=fuera)), (25, 25))
        self.assertEqual(v(c("tertiary", amb("calle30"), maxspeed="50", oneway="yes")), (25, 0))
        self.assertIn("amb_contradice", c("tertiary", amb("calle30"), maxspeed="50").avisos)
        self.assertEqual(v(c("residential", amb("calle30"), maxspeed="20")), (20, 20))
        self.assertEqual(v(c("residential", amb("convivencia"), norma=fuera)), (10, 10))
        self.assertFalse(c("living_street", amb("vianants"), norma=fuera).permitido)
        self.assertEqual(v(c("living_street", amb("vianants"))), (10, 10))
        self.assertEqual(v(c("cycleway", amb("carril"))), (25, 25))
        self.assertEqual(v(c("footway", amb("acera"))), (25, 25))
        self.assertFalse(c("primary", amb("carril"), maxspeed="50", oneway="yes").permitido)

    def test_el_amb_no_levanta_prohibiciones(self):
        amb = Municipal(amb="calle30")
        self.assertFalse(c("trunk", amb).permitido)
        self.assertFalse(c("primary", Municipal(amb="pacificada"), maxspeed="50").permitido)
        self.assertFalse(c("residential", amb, access="private").permitido)
        self.assertFalse(c("residential", amb, tunnel="yes").permitido)
        self.assertFalse(c("footway", amb).permitido)
        self.assertFalse(c("footway", Municipal(amb="acera"), bicycle="no").permitido)
        self.assertFalse(c("pedestrian", amb, name="Rambla de Catalunya").permitido)

    def test_carril_bici_cerrado_a_vehiculos(self):
        for k in ("vehicle", "access"):
            self.assertEqual(v(c("cycleway", bicycle="designated", surface="asphalt", **{k: "no"})), (25, 25))
            self.assertFalse(c("cycleway", **{k: "no"}).permitido)
            self.assertFalse(c("residential", maxspeed="30", bicycle="designated", **{k: "no"}).permitido)

    def test_calle30_del_amb_con_motor_restringido_fuera_de_barcelona(self):
        fuera = NORMAS["08077"]
        amb = Municipal(amb="calle30")
        self.assertEqual(v(c("residential", amb, norma=fuera, motor_vehicle="private")), (10, 10))
        self.assertFalse(c("residential", amb, norma=fuera, motor_vehicle="no").permitido)
        self.assertFalse(c("residential", Municipal(amb="convivencia"), norma=fuera, motor_vehicle="private").permitido)


if __name__ == "__main__":
    unittest.main()
