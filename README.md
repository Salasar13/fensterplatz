# Fensterplatz

Flug-Tracker als installierbare Web-App (PWA): gebuchte Flüge eintragen, Status, Gate, Startflughafen und Position verfolgen.
Kein Build-Schritt.

**App öffnen:** https://salasar13.github.io/fensterplatz/

**Lokal starten:** `python3 -m http.server`, dann `http://localhost:8000/`
**Test:** `node --test logic.test.mjs`

## Datenquellen
| Was | Woher | Voraussetzung |
|---|---|---|
| Status, Zeiten, Gate, Band, Position | AeroDataBox über RapidAPI | eigener Schlüssel (Einstellungen) |
| Radar und Abflugtafel | Link zu Flightradar24 (deren Daten-API ist nicht angebunden) | – |
| 3D-Miniaturwelt | eigene Darstellung aus vorberechneten Kartenkacheln in `lib/world/` | – |
| Echte Landschaft im Flug | Google Photorealistic 3D Maps | eigener Google-Maps-Schlüssel, evtl. kostenpflichtig |
| Google-Earth-Flugsimulator | Link an die aktuelle Position; Simulator dort unter Tools (Desktop) | – |

Tag und Nacht folgen dem Sonnenstand an der Position des Flugzeugs (berechnet aus Koordinaten und Uhrzeit, nicht aus politischen Zeitzonen).
Danach richtet sich auch das helle oder dunkle Aussehen der App. Die Höhe der Sonne ist echt, ihre Richtung wird ins Bild gerückt. „Zeitraffer“ zeigt den Großkreis zwischen den Flughäfen, nicht die tatsächlich geflogene Route.

Die Außentemperatur ist aus der Höhe berechnet (Standardatmosphäre), nicht gemessen.
Ohne Radarsignal wird die Position nach Flugplan geschätzt und so gekennzeichnet.
Schlüssel liegen im `localStorage` des Geräts.

Abfragen, solange die App offen ist: im Flug und ab 3 h vor Abflug alle 5 min, am Reisetag alle 30 min, davor alle 6 h.

## Installieren
- **Android (Chrome):** Adresse öffnen → ⋮-Menü → „App installieren“, oder in der App: Einstellungen → App installieren.
- **iPhone (Safari):** Teilen → „Zum Home-Bildschirm“.
- **Desktop (Chrome/Edge):** Installieren-Symbol in der Adressleiste.

## Enthaltene Bibliotheken
three.js (MIT, mit esbuild auf die benutzten Teile gekürzt), Host Grotesk (OFL), Lizenztexte in `lib/`.

## Kartendaten
`lib/world/` enthält die ganze Welt als 2.065 kleine Kacheln (Web-Mercator, Zoom 6, zusammen etwa 13 MB) und eine grobe Grundkarte (`base.webp`).
Die Grundkarte lädt beim ersten Start. Sobald ein Flug eingetragen ist, lädt `map.js` nur die Kacheln entlang seiner Strecke und behält sie auf dem Gerät.

- Höhen: Terrain Tiles auf AWS (Mapzen/Tilezen), [Quellen](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)
- Wald, Felder, Wüste, Städte, Schnee, Gewässer: © ESA WorldCover project 2021, enthält veränderte Copernicus-Sentinel-Daten (2021), verarbeitet vom ESA WorldCover consortium, CC BY 4.0, vereinfacht
- Berge sind für die Miniatur überhöht. Die Schneegrenze ist eine eigene Regel (1.700 m bei 46,5° Breite, 58 m je Breitengrad), kein Messwert.

Neu berechnen, in einem leeren Ordner: `python3 heights.py`, `python3 cover.py 0` bis `5`, `python3 bake.py 0 1`, `python3 finish.py <Ziel>`, dann `world/*.webp` nach `lib/world/` kopieren und den Namen `MAP` in `map.js` erhöhen.
