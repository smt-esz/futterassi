# Futterassi: Anleitung für Claude

Rezept- und Wochenplan-App (PWA) für die Familie Schmitt. GitHub Pages liefert `main` aus:
https://smt-esz.github.io/futterassi/. Kein Build, alle Dateien liegen flach im Root.

`rezepte.json` im Repo ist die einzige Quelle der Rezepte. Sie wird hier gepflegt, nicht mehr in einem anderen Chat neu erzeugt.
Nie die ganze Datei neu schreiben, sondern nur die betroffenen Einträge ändern.

## Ablauf bei jeder Änderung

1. Änderung machen (siehe unten).
2. `python3 werkzeug/pruefe.py` muss mit 0 Fehlern durchlaufen. Bei Änderungen an `app.js`, `style.css` oder `index.html`
   zusätzlich `python3 -m http.server 8765` starten und `node werkzeug/smoketest.js` laufen lassen.
3. Committen und auf den Arbeitsbranch pushen.
4. Dem Nutzer kurz sagen, was sich geändert hat. Auf `main` erst nach ausdrücklicher Freigabe pushen.
   Danach dauert es ein bis zwei Minuten, bis die Seite den neuen Stand hat.
5. Bei Änderungen an HTML, CSS oder JS die Version an drei Stellen gleich hochzählen: `APP_VERSION` in `app.js`,
   `CACHE_NAME` in `service-worker.js` und `version.json` (dort auch `datum` und ein Satz `neu`, den die App im Update-Hinweis zeigt).
   `pruefe.py` meldet, wenn sie auseinanderlaufen. Für `rezepte.json` allein ist kein Versionssprung nötig.

## Neues Rezept anlegen

Der Nutzer schickt einen Link, ein Foto oder nur eine Idee. Daraus wird ein Eintrag in `rezepte` mit diesen Feldern.
Unklares (Portionen, Gerät, ob für das Kind) lieber nachfragen als raten.

| Feld | Inhalt |
|---|---|
| `id` | kurz, klein, `a-z 0-9 - _`, eindeutig, ändert sich nie wieder |
| `name` | Anzeigename |
| `basis` | Portionen, für die die Mengen gelten (meist 2) |
| `typ` | `abendessen`, `mittag`, `fruehstueck`, `snack`, `beilage` oder `basis` |
| `status` | neue Rezepte: `kandidat`. Später `stamm` oder `raus` |
| `tags` | aus: vegetarisch, vegan, High Protein, Low Carb, LEBER, BLUTDRUCK, SÄTTIGUNG, SPORT, SOJA-CHECK, schnell, einfrierbar, salzig, verarbeitet, Kind, breiig (für Brei-Gerichte wie Porridge, Risotto, Stampf) |
| `zutaten` | Liste `{ "menge": Zahl oder null, "einheit": "g", "name": "..." }`, Einheiten: g, ml, Stück, EL, TL, Bund, Scheiben oder leer |
| `schritte` | Liste aus `{ "text": "...", "zutaten": [...] }`. In `zutaten` stehen die Namen der Zutaten, die in genau diesem Schritt abgemessen oder zugegeben werden, so wie sie in `zutaten` des Rezepts heißen. Wird nur ein Teil gebraucht: `{ "name": "Zwiebel", "anteil": 0.5 }`. Leere Liste, wenn der Schritt keine Zutat braucht. Jede Zutat taucht beim ersten Gebrauch auf, nicht bei jedem Umrühren. Minutenangaben im Text ("10 Min.") werden im Kochmodus zum Timer |
| `kcal`, `protein`, `fett` | pro Portion, Zahl, oder `null`, solange der Abgleich im Projekt aussteht. Dazu `kohlenhydrate`, `salz_g` wenn bekannt |
| `naehrwerte_quelle` | optional, woher die Nährwerte stammen |
| `zeit`, `zeit_aktiv`, `zeit_gesamt` | Freitext und Minuten |
| `geraete` | Freitext |
| `prep` | `{ "geeignet": bool, "haltbar_tage": Zahl/null, "aufwaermen": Text/null, "einfrierbar": bool }` |
| `einordnung`, `abweichungen` | `alltag`, `abstriche` oder `genuss`, dazu Stichworte wie `["Weißmehl", "Salz"]` |
| `notiz`, `leichter`, `quelle` | Freitext, `quelle` mit Link, wenn es einen gibt |
| `original` | nur wenn das Rezept umgebaut wurde: Zutaten, Schritte und Nährwerte der Vorlage |
| `beilagen` | nur bei Hauptgerichten, optional: `{ "standard": [ids], "alternativ": [ids] }`. Die ids zeigen auf Rezepte mit `typ` `beilage`. Standard kommt beim Einplanen automatisch mit, Alternativen stehen beim Tauschen oben. Fehlt eine passende Beilage, als eigenes Rezept mit `typ` `beilage` anlegen |
| `saison` | Liste der Monate, in denen das Rezept passt, 1 = Januar, sonst `null`. Die App schlägt es dann vor |
| `urteil` | aus der App: `Highlight`, `kommt wieder`, `war ok`, `fliegt raus` |
| `favorit`, `rest`, `varianten`, `gekocht_am`, `portionen_real`, `kind_isst` | neu: `false` oder `null` |

Gesundheitsrahmen der Familie, Stand der bestehenden Rezepte: Leber (LEBER), Blutdruck und Salz (BLUTDRUCK), Sättigung,
Sport, Soja im Blick (SOJA-CHECK). Nicht verbieten, sondern über `einordnung` sichtbar machen.

## Nährwerte

Der Abgleich mit der Nährwert-Datenbank läuft im Claude-Projekt auf claude.ai, nicht hier. Kommen Rezepte von dort mit
abgeglichenen Werten, die Werte so übernehmen. Hier Nährwerte nicht selbst schätzen, sondern fehlende Werte offen lassen
(`null`) und dem Nutzer sagen, dass der Abgleich im Projekt noch aussteht. Wenn bekannt, in `naehrwerte_quelle` vermerken,
woher die Werte stammen.

## Änderungen aus der App einspielen

In der App, Reiter Daten, kopiert "Änderungen kopieren" einen Block, der mit `FUTTERASSI-AENDERUNGEN v1` beginnt.
Wird er hier eingefügt:

    python3 werkzeug/einspielen.py block.txt

Das Skript übernimmt nur Felder, die die App ändern darf, setzt `stand` auf heute und prüft die Datei.
Sobald die neue Datei auf `main` liegt und die App neu geöffnet wird, räumt die App die eingespielten Änderungen auf dem Gerät von selbst weg.

Meldet das Skript "ACHTUNG", wird ein eigenes Urteil aus dem Chat (zum Beispiel "fantastisch") überschrieben: nachfragen.
Steht im Block ein Urteil wie "fliegt raus", nachfragen, ob `status` auf `raus` soll. Das macht das Skript nicht allein.
