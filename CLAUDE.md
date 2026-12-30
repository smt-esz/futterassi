# Futterassi: Anleitung für Claude

Rezept- und Wochenplan-App (PWA). GitHub Pages liefert `main` aus:
https://smt-esz.github.io/futterassi/. Kein Build, alle Dateien liegen flach im Root.

`rezepte.json` im Repo ist die einzige Quelle der Rezepte. Sie wird hier gepflegt, nicht mehr in einem anderen Chat neu erzeugt.
Nie die ganze Datei neu schreiben, sondern nur die betroffenen Einträge ändern.

## Datenschutz: das Repo ist öffentlich

Ins Repo kommt nur das neutrale Gerüst. Namen, Gesundheitliches, Vorlieben und Abneigungen, Bewertungen, Kochdaten und wer
was gegessen hat gehören ins Profil. Das Profil liegt nur in der App auf dem Gerät und als Datei beim Nutzer. Das gilt auch
für Notizen, Commit-Nachrichten, Tests und diese Anleitung. `pruefe.py` fängt einen Teil davon ab, ersetzt aber das Hinsehen nicht.

- Braucht eine Aufgabe die persönlichen Vorgaben (Umbau eines Rezepts, Einordnung), den Nutzer um die Profildatei bitten.
- Persönliches zu einem Rezept bekommt der Nutzer als kleine Profildatei zum Einlesen (App, Daten, Mein Profil). Die Datei
  außerhalb des Repos ablegen und direkt schicken, nie committen. Einlesen ergänzt, es löscht nichts:

      { "typ": "futterassi-profil", "version": 1,
        "rezepte": { "<id>": { "tags_dazu": ["..."], "notiz": "...", "status": "stamm" } } }

- Felder je Rezept im Profil: `urteil`, `gekocht_am`, `favorit`, `kind_isst`, `notiz_eigen`, `status`, `tags_dazu`, dazu
  `notiz`, `notizen`, `varianten`, `leichter`, `quelle`. Diese fünf Texte ersetzen in der App den neutralen Text aus `rezepte.json`.
- Auf oberster Ebene: `rahmen` (Vorgaben als Text), `filter` (persönliche Tags als Filter im Katalog), `personen`, `vorrat`, `vorrat_nicht`,
  `laden` (eigene Abteilungen mit Beschreibung und Reihenfolge, wiederkehrende eigene Posten).

## Ablauf bei jeder Änderung

1. Änderung machen (siehe unten).
2. `python3 werkzeug/pruefe.py` muss mit 0 Fehlern durchlaufen. Bei Änderungen an `app.js`, `einkauf.js`, `zutaten.js`, `style.css` oder `index.html`
   zusätzlich `python3 -m http.server 8765` starten und `node werkzeug/smoketest.js` laufen lassen.
3. Committen und auf den Arbeitsbranch pushen.
4. Dem Nutzer kurz sagen, was sich geändert hat. Auf `main` erst nach ausdrücklicher Freigabe pushen.
   Danach dauert es ein bis zwei Minuten, bis die Seite den neuen Stand hat.
5. Bei Änderungen an HTML, CSS oder JS die Version an drei Stellen gleich hochzählen: `APP_VERSION` in `app.js`,
   `CACHE_NAME` in `service-worker.js` und `version.json` (dort auch `datum` und ein Satz `neu`, den die App im Update-Hinweis zeigt).
   `pruefe.py` meldet, wenn sie auseinanderlaufen. Für `rezepte.json` allein ist kein Versionssprung nötig.

## Neues Rezept anlegen

Der Nutzer schickt einen Link, ein Foto oder nur eine Idee. Daraus wird ein Eintrag in `rezepte` mit diesen Feldern.
Unklares (Portionen, Gerät) lieber nachfragen als raten.

| Feld | Inhalt |
|---|---|
| `id` | kurz, klein, `a-z 0-9 - _`, eindeutig, ändert sich nie wieder |
| `name` | Anzeigename |
| `basis` | Portionen, für die die Mengen gelten (meist 2) |
| `feste_menge` | optional, `true`, wenn das Gericht genau in eine Form passt (Lasagne, Pie), oder als Text, wie das Ganze heißt (`"Ganzes Brot"`). Prüfen bei allem aus einer Form, einem Laib oder einer Rolle. Dann wird immer die ganze Basis geplant und eingekauft |
| `vortag` | optional, kurzer Satz, was am Tag davor zu tun ist (`"Abends Sauerteig ansetzen"`). Die App erinnert dann unter Heute daran |
| `typ` | `abendessen`, `mittag`, `fruehstueck`, `snack`, `beilage` oder `basis` |
| `status` | im Repo immer `kandidat`. `stamm` oder `raus` steht im Profil |
| `tags` | aus: vegetarisch, vegan, High Protein, Low Carb, SÄTTIGUNG, SPORT, schnell, einfrierbar, salzig, verarbeitet, breiig (für Brei-Gerichte wie Porridge, Risotto, Stampf) |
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
| `rest`, `varianten`, `portionen_real` | neu: `null` |

Kommt eine Zutat vor, die `zutaten.js` noch nicht kennt, dort eine Zeile ergänzen (Artikel, Abteilung, Muster, Umrechnung).
Sonst landet sie in der Einkaufsliste unter Sonstiges. `werkzeug/smoketest.js` nennt solche Zutaten als Hinweis. Ändert sich
`zutaten.js`, ist ein Versionssprung nötig.

Persönliche Vorgaben nicht hier festhalten, sie stehen im Profil. Nicht verbieten, sondern über `einordnung` sichtbar machen.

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

Der Block enthält nur Rezeptänderungen (Zutaten, Schritte, Basis, gemessene Portionen). Bewertungen und Notizen bleiben im
Profil in der App. Kommen sie aus einer alten App-Version doch mit, überspringt das Skript sie.
