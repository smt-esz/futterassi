# Futterassi: Anleitung für Claude

Rezept- und Wochenplan-App (PWA) für die Familie Schmitt. GitHub Pages liefert `main` aus:
https://smt-esz.github.io/futterassi/. Kein Build, alle Dateien liegen flach im Root.

`rezepte.json` im Repo ist die einzige Quelle der Rezepte. Sie wird hier gepflegt, nicht mehr in einem anderen Chat neu erzeugt.
Nie die ganze Datei neu schreiben, sondern nur die betroffenen Einträge ändern.

## Ablauf bei jeder Änderung

1. Änderung machen (siehe unten).
2. `python3 werkzeug/pruefe.py` muss mit 0 Fehlern durchlaufen.
3. Committen und auf den Arbeitsbranch pushen.
4. Dem Nutzer kurz sagen, was sich geändert hat. Auf `main` erst nach ausdrücklicher Freigabe pushen.
   Danach dauert es ein bis zwei Minuten, bis die Seite den neuen Stand hat.
5. `CACHE_NAME` in `service-worker.js` nur hochzählen, wenn sich HTML, CSS oder JS geändert hat. Für `rezepte.json` ist das unnötig.

## Neues Rezept anlegen

Der Nutzer schickt einen Link, ein Foto oder nur eine Idee. Daraus wird ein Eintrag in `rezepte` mit diesen Feldern.
Unklares (Portionen, Gerät, ob für das Kind) lieber nachfragen als raten.

| Feld | Inhalt |
|---|---|
| `id` | kurz, klein, `a-z 0-9 - _`, eindeutig, ändert sich nie wieder |
| `name` | Anzeigename |
| `basis` | Portionen, für die die Mengen gelten (meist 2) |
| `typ` | `abendessen`, `mittag`, `fruehstueck`, `snack` oder `basis` |
| `status` | neue Rezepte: `kandidat`. Später `stamm` oder `raus` |
| `tags` | aus: vegetarisch, vegan, High Protein, Low Carb, LEBER, BLUTDRUCK, SÄTTIGUNG, SPORT, SOJA-CHECK, schnell, einfrierbar, salzig, verarbeitet, Kind |
| `zutaten` | Liste `{ "menge": Zahl oder null, "einheit": "g", "name": "..." }`, Einheiten: g, ml, Stück, EL, TL, Bund, Scheiben oder leer |
| `schritte` | Liste aus Texten. Minutenangaben im Text ("10 Min.") werden im Kochmodus zum Timer |
| `kcal`, `protein`, `fett` | pro Portion, Zahl. Dazu `kohlenhydrate`, `salz_g` wenn bekannt |
| `naehrwerte_quelle` | woher die Nährwerte stammen, siehe unten |
| `zeit`, `zeit_aktiv`, `zeit_gesamt` | Freitext und Minuten |
| `geraete` | Freitext |
| `prep` | `{ "geeignet": bool, "haltbar_tage": Zahl/null, "aufwaermen": Text/null, "einfrierbar": bool }` |
| `einordnung`, `abweichungen` | `alltag`, `abstriche` oder `genuss`, dazu Stichworte wie `["Weißmehl", "Salz"]` |
| `notiz`, `leichter`, `quelle` | Freitext, `quelle` mit Link, wenn es einen gibt |
| `original` | nur wenn das Rezept umgebaut wurde: Zutaten, Schritte und Nährwerte der Vorlage |
| `favorit`, `rest`, `varianten`, `saison`, `gekocht_am`, `urteil`, `portionen_real`, `kind_isst` | neu: `false` oder `null` |

Gesundheitsrahmen der Familie, Stand der bestehenden Rezepte: Leber (LEBER), Blutdruck und Salz (BLUTDRUCK), Sättigung,
Sport, Soja im Blick (SOJA-CHECK). Nicht verbieten, sondern über `einordnung` sichtbar machen.

## Nährwerte

Nährwerte nicht schätzen, sondern über die Zutaten aus einer Datenbank rechnen, pro 100 g, dann auf Menge und Portion.
In `naehrwerte_quelle` steht, welche Datenbank und welches Datum. Wo eine Zutat nicht sicher zuzuordnen war,
das im Feld dazuschreiben und dem Nutzer sagen.

## Änderungen aus der App einspielen

In der App, Reiter Daten, kopiert "Änderungen kopieren" einen Block, der mit `FUTTERASSI-AENDERUNGEN v1` beginnt.
Wird er hier eingefügt:

    python3 werkzeug/einspielen.py block.txt

Das Skript übernimmt nur Felder, die die App ändern darf, setzt `stand` auf heute und prüft die Datei.
Sobald die neue Datei auf `main` liegt und die App neu geöffnet wird, räumt die App die eingespielten Änderungen auf dem Gerät von selbst weg.

Steht im Block ein Urteil wie "fliegt raus", nachfragen, ob `status` auf `raus` soll. Das macht das Skript nicht allein.
