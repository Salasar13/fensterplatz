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
| 3D-Szene | eigene Darstellung mit NASA-Erdkarten | – |
| Echte Landschaft im Flug | Google Photorealistic 3D Maps | eigener Google-Maps-Schlüssel, evtl. kostenpflichtig |
| Google-Earth-Flugsimulator | Link an die aktuelle Position; Simulator dort unter Tools (Desktop) | – |

Tag und Nacht folgen dem Sonnenstand an der Position des Flugzeugs (berechnet aus Koordinaten und Uhrzeit, nicht aus politischen Zeitzonen).
Die Höhe der Sonne ist echt, ihre Richtung wird ins Bild gerückt. „Strecke abfliegen“ zeigt den Großkreis zwischen den Flughäfen, nicht die tatsächlich geflogene Route.

Die Außentemperatur ist aus der Höhe berechnet (Standardatmosphäre), nicht gemessen.
Ohne Radarsignal wird die Position nach Flugplan geschätzt und so gekennzeichnet.
Schlüssel liegen im `localStorage` des Geräts.

Abfragen, solange die App offen ist: im Flug und ab 3 h vor Abflug alle 5 min, am Reisetag alle 30 min, davor alle 6 h.

## Installieren
- **Android (Chrome):** Adresse öffnen → ⋮-Menü → „App installieren“, oder in der App: Einstellungen → App installieren.
- **iPhone (Safari):** Teilen → „Zum Home-Bildschirm“.
- **Desktop (Chrome/Edge):** Installieren-Symbol in der Adressleiste.

## Enthaltene Bibliotheken
three.js (MIT, mit esbuild auf die benutzten Teile gekürzt), Host Grotesk (OFL), Erdkarten aus three-globe (MIT, NASA-Material). Lizenztexte in `lib/`.
