# Ruta en patinete por Barcelona

App web gratuita, sin servidor propio: calcula en el móvil la ruta más rápida en patinete (VMP) por vías permitidas.

Cubre Barcelona, L'Hospitalet, Esplugues, Cornellà, Sant Feliu, Sant Just, Sant Joan Despí, Sant Adrià, Santa Coloma y Badalona. Lo que cambia en cada ordenanza está en `NORMAS` (`generador/reglas.py`). Fuera de Barcelona, muchas calles no tienen el límite de velocidad en OpenStreetMap y solo se usan a pie: al añadirlo allí, entran en la siguiente actualización.

## Abrirla en este ordenador

```powershell
py -m http.server 8123 --directory web --bind 127.0.0.1
```

- App: http://localhost:8123
- Con un repartidor simulado, 4 veces más rápido: http://localhost:8123/?simular=4
- Mapa de revisión de las vías permitidas: http://localhost:8123/revision.html

En el móvil el GPS, la pantalla encendida y la instalación solo funcionan desde una dirección `https`.

## Actualizar los datos (cada trimestre, como los del Ayuntamiento)

```powershell
py -m pip install certifi duckdb
```
```powershell
py generador/descargar.py
```
```powershell
py generador/generar.py
```
```powershell
py generador/lugares.py
```
```powershell
py generador/empaquetar.py
```

`empaquetar.py` hace falta después de **cualquier** cambio en `web/`: sin él, los móviles siguen con la versión anterior.

## Publicar en GitHub Pages

Cada subida a `main` publica sola la carpeta `web/`. La primera vez, en este orden:

```powershell
gh repo create patinete-bcn --public --source . --push
```
```powershell
gh api -X POST "repos/{owner}/{repo}/pages" -f build_type=workflow
```
```powershell
gh workflow run publicar.yml
```

El repositorio tiene que ser público para que Pages sea gratis. La app queda en `https://TU-USUARIO.github.io/patinete-bcn/`.

En el iPhone: ábrela en Safari, Compartir → Añadir a pantalla de inicio, y permite la ubicación.

## Pruebas

```powershell
py -m unittest discover -s tests
```
```powershell
node --test "tests/*.test.js"
```

## Qué hay en cada sitio

- `generador/reglas.py`: qué vías se permiten y por qué artículo. Ante la duda, se excluye. El tipo de calle del AMB manda sobre el límite de OSM y el Ayuntamiento; el sentido y las prohibiciones, no.
- `web/ruta.js`: el cálculo de rutas. Los tiempos por semáforo, giro y bajada son estimaciones (`AJUSTES` aquí y `SEGUNDOS_SEMAFORO` en `generar.py`).
- `web/orden.js`: orden de las paradas. `web/seguir.js` y `web/navegar.js`: navegación con GPS.

## Datos

© OpenStreetMap (ODbL) · Ajuntament de Barcelona, Open Data BCN (CC BY 4.0) · Àrea Metropolitana de Barcelona, visor de la bicicleta (CC BY 4.0) · Overture Maps Foundation (CDLA Permissive 2.0, con datos de Meta, Microsoft, Foursquare y otros) · CartoCiudad y modelo de alturas MDT05, IGN (CC BY 4.0) · Photon · Mapa base OpenFreeMap.

Es una ayuda, no una garantía legal: en la calle mandan las señales.
