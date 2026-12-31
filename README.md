# Futterassi App, v41, flache Struktur

## Neu in v45

- Kochmodus auf dem iPad: Zutaten links, Schritte rechts, die Schrift passt sich an, damit möglichst nichts gescrollt werden muss. Auf dem Handy sind es Reiter.
- Alle Schrittnummern stehen oben zum Antippen, „Alle Schritte“ zeigt die Übersicht.
- Abhaken baut die Seite nicht mehr neu auf, schräges Scrollen blättert nicht mehr um.

## Neu in v44

- „Heute“ zeigt, was schon für morgen zu tun ist, zum Beispiel Sauerteig ansetzen (Feld `vortag` im Rezept), mit Knopf zum Abhaken.
- Leere Mahlzeiten teilen sich in der Planung eine Zeile.
- Einkauf: „bis“ zu einem Tag einkaufen, der Rest wartet. Beim nächsten Einkauf steht nur dabei, was neu dazukommt.
- Vorschläge nennen zuerst Gerichte, die Angebrochenes aus der Woche aufbrauchen.
- Katalog: sortieren nach Name, Zeit, lange nicht gekocht oder Eiweiß.

## Neu in v43

- Suche im Katalog mit x zum Löschen.
- Oben stehen nur noch die vier Mahlzeiten. Alle anderen Filter liegen nach Gruppen sortiert hinter „Filter“, gesetzte bleiben sichtbar und lassen sich einzeln wegtippen.

## Neu in v42

- Rezept: „Einplanen“ steht neben „Kochmodus“ in der Kopfzeile, die beim Scrollen stehen bleibt. „Anpassen“ steht unten.
- Planung: Kalender direkt unter Heute, „Zur Einkaufsliste“ ist der Hauptknopf, Kopiertext und Übernehmen sind zugeklappt.
- Einkauf: „Liste leeren“ steht ganz unten statt oben.
- Daten: Rückblick, Haushalt, Darstellung und Sicherung zuerst, Technisches danach.
- Kleine Knöpfe sind jetzt groß genug für den Daumen.

## Neu in v41

- Einkaufsliste mit der Menge vorn („3 Avocados“, „750 g Mehl“), darunter je Gericht eine Zeile mit Tag und Anteil („Mo 09.11.: American Bowl, 1“).
- Dasselbe geht in die Erinnerungen: Titel und Notizen sind mit `|` getrennt. Der Kurzbefehl braucht dafür drei Schritte mehr, die Anleitung steht unter Einkauf, Mein Laden.

## Neu in v40

- `feste_menge` gilt jetzt auch für Steak Pie, Shepherd's Pie, Spinatschnecke und die drei Brote. Statt `true` kann dort stehen, wie das Ganze heißt, zum Beispiel `"Ganzes Brot"`.
- Beim Einplanen eines Gerichts mit Standardbeilagen gibt es „Ohne Beilagen“.

## Neu in v39

- `feste_menge: true` im Rezept: Das Gericht passt genau in eine Form und wird immer ganz geplant, gekocht und eingekauft. Statt der Portionswahl steht „Ganze Form“, verteilen auf mehrere Tage geht weiter. Gilt bisher für die Lasagne.

## Neu in v38

- Aufgeklappte Zeile im Einkauf: Die Einheit lässt sich zwischen Stück (oder Dose, Packung) und Gramm wechseln, umgerechnet über das Stückgewicht aus `zutaten.js`. Ohne Stückgewicht steht ein runder Startwert da. Die Wahl gilt, bis sich der Bedarf im Plan ändert.
- Darunter steht je Gericht, wie viel es braucht und für wie viele Portionen.

## Neu in v37

- Jeder Posten der Einkaufsliste nennt die Gerichte, für die er ist, auch in den Erinnerungen und im Kopiertext (`Karotten: 4 Stück · Lasagne`). Der Kurzbefehl bleibt, wie er ist.
- „Alles in die Einkaufsliste“ in der Planung setzt alles ab heute mit voller Menge auf die Liste, auch Geleertes, Abgehaktes und Übergebenes. Vergangene Tage bleiben draußen, Rückgängig geht.

## Neu in v35

- Die App beginnt mit der Planung und der Karte „Heute“. Unter Daten, Darstellung, lässt sich auf „Zuletzt offen“ umstellen. Bleibt sie über Nacht im Hintergrund, springt „Heute“ beim Zurückkommen auf den neuen Tag.

## Neu in v34

- Suche: jedes Wort zählt einzeln, Reihenfolge egal, Umlaute und Mehrzahl werden verziehen, `-feta` schließt aus. Treffer im Namen stehen oben.
- Mengen zum Abmessen: umgerechnete Gramm und Milliliter gerundet, Löffel und Stücke als Bruch. Mengen im Schritttext rechnen mit den Portionen mit, Wasser zum Dampfgaren nicht.
- Katalogkarten ohne „Kandidat“, Einplanen über das runde Plus.

## Neu in v33

- Planung beginnt mit einer Karte „Heute“: was dran ist, was schon vorgekocht ist, ein Knopf in den Kochmodus, darunter ein Blick auf morgen.
- Vergangene Tage stehen eingeklappt über den kommenden.
- `pruefe.py` meldet mehr persönliche Formulierungen in den Rezepttexten.

## Neu in v32

- Eine Mahlzeit ist eine Liste von Gerichten statt eines einzelnen. Zwei Frühstücke, Hauptgericht plus Beilage, dazu Reste oder Brotzeit: alles in einer Zeile des Tages.
- Einplanen aus dem Katalog nimmt dazu, wenn schon etwas geplant ist. Ersetzen steht daneben. Eine Beilage hängt sich an das Hauptgericht, der Kochmodus kocht sie mit.
- Aufgeklappt hat jedes Gericht seine eigenen Portionen und ein × zum Entfernen. Darunter liegt eine Auswahl für Gerichte und Beilagen.
- Einkaufsliste, Wochenblatt, geteilter Link und Kopiertext kennen alle Gerichte einer Mahlzeit. Übersicht und Salzschnitt rechnen Beilagen ein und verteilen mehrere Gerichte nach Portionen auf die Esser.
- „Reicht für mehrere Tage?“ am Gericht verteilt die geplanten Portionen auf die folgenden Tage. Der Einkauf bleibt gleich, gekocht wird alles am ersten Tag, auch die Beilagen.
- Kopfzeile: `apple-mobile-web-app-status-bar-style` steht auf `default`, das iPhone liest das erst beim neuen Hinzufügen zum Homescreen. Bei alten Installationen wird der Schleier von iOS 26 zum Dampf, in dem der Schriftzug beim Scrollen verschwindet.
- Im Plan steht je Mahlzeit eine Liste (`mahlzeiten.mittag = [ ... ]`). Alte Pläne, Archiv, Sicherungen und Links werden weiter gelesen.

## Neu in v31

- **Mein Laden.** Abteilungen am Griff sortieren, umbenennen, neu anlegen, löschen. Was unter "Was liegt hier?" steht, sortiert die App dorthin. Vorrang: von Hand verschoben, dann Beschreibung, dann `zutaten.js`. Die Einrichtung des Kurzbefehls ist mit hierher gezogen.
- **Wischen.** Nach links nimmt einen Posten von der Liste, auf dem Feld "In den Erinnerungen" räumt es das ganze Feld ab. Rückgängig steht direkt darunter.
- Kopfzeile unter iOS 26: Die Seite scrollt jetzt selbst und `html`/`body` sind so dunkel wie die Kopfzeile, damit der Schleier des Systems nicht mehr hell darüber liegt.
- Einkaufsseite aufgeräumt: eine Karte je Abteilung, Fortschritt oben, eigene Posten oben eintragen.

## Neu in v30

**Einkaufsliste neu gebaut.** Die Logik liegt in `einkauf.js`, das Artikelverzeichnis in `zutaten.js`.

- Zutaten werden Artikeln zugeordnet. 300 g Tomaten und 1 Tomate ergeben "Tomaten: 4 Stück (ca. 400 g)", Dosen werden als Dosen gezählt, "Salz, Pfeffer, Petersilie" wird zerlegt.
- Sortiert nach Abteilungen. Die Reihenfolge lässt sich ändern, ein Artikel in seiner aufgeklappten Zeile verschieben.
- Auf die Menge tippen öffnet Minus, Feld und Plus. Auf null heißt: ist da. Ändert sich der Plan, gilt wieder die gerechnete Menge.
- Grundvorrat (Öl, Salz, Gewürze und so weiter) bleibt von allein draußen. Etwa alle vier Wochen fragt die App "Reicht das noch?", höchstens vier Artikel auf einmal, bei viel Mehl oder Butter auch zwischendurch.
- Haltbares, das kürzlich auf der Liste stand, bekommt den Hinweis "noch was da?".
- Eigene Posten, einmalig oder alle 1, 2 oder 4 Wochen.
- Wächst der Plan nach der Übergabe, kommt nur der Unterschied auf die Liste.
- "Abgehaktes ausblenden" räumt die Ansicht auf und merkt sich die Wahl. "Liste leeren" nimmt alles herunter, die Planung bleibt, neu Geplantes kommt wieder dazu. Rückgängig geht.

## Neu in v29

**Profil.** Alles Persönliche ist aus `rezepte.json` raus: Bewertungen, Kochdaten, Vorlieben, Vorgaben, persönliche Tags und Notizen. Es liegt im Profil auf dem Gerät (`localStorage`, Schlüssel `futterassi_profil_v1`). Unter Daten, Mein Profil, lässt sich eine Profildatei einlesen, sichern und vom Gerät löschen. Einlesen ergänzt nur: Wurde ein Gericht auf dem Gerät später gekocht als in der Datei, bleibt die Bewertung vom Gerät stehen. Angaben aus v28 ziehen beim ersten Start von selbst ins Profil um. Gilt vor allem, was weiter unten zu älteren Versionen anders steht.

**Einkauf** ist ein eigener Reiter. Antippen, was im Haus ist, dann schreibt "in Erinnerungen schreiben" den Rest über den Kurzbefehl `Futterassi Einkauf` in die Erinnerungen, eine Zeile je Posten. Was übergeben ist, geht nicht doppelt raus. Ob der Kurzbefehl geklappt hat, erfährt die App nicht, dafür gibt es den Link zum Zurückholen. Die Einrichtung steht im Reiter selbst.

**Navigation unten** und Schriften aus dem Repo statt von Google.

## Neu in v28

- Beilagen sind eigene Rezepte (`typ: beilage`): Kartoffelstampf, Salzkartoffeln, Erbsen mit Butter, Reis.
- Hauptgerichte schlagen über `beilagen` in `rezepte.json` Standard- und Ausweichbeilagen vor.
- Im Plan steht unter dem Gericht jede Beilage mit eigenen Portionen. Tauschen per Auswahl, aufteilen über die Portionen, „+ Beilage dazu“ für mehr.
- Unter Daten, Haushalt, lässt sich eintragen, wer was nicht mag. Die App zeigt das als Hinweis an Rezepten und bietet im Plan an, eine Beilage für diese Person zu tauschen. Gewürze wie Paprikapulver zählen nicht, „breiig“ ist ein Stichwort an Gerichten.
- Kochmodus aus dem Plan kocht die Beilagen mit, mit eigener Überschrift in der Zutatenliste und ihren Schritten am Ende.
- Einkaufsliste und geteilter Plan rechnen die Beilagen mit.

## Neu in v27

**Kochmodus neu.** Jeder Schritt aller 72 Rezepte (und der Originalfassungen) weiß jetzt, welche Zutaten in ihm abgemessen werden. Nichts wird mehr über Wortähnlichkeit geraten, "Oliven" zieht kein Olivenöl mehr mit. Teilmengen stehen dabei, etwa "0,5 Stück, von 1 Stück" bei der Zwiebel, die auf zwei Schritte verteilt wird. Fehlen die Verweise (neue Rezepte ohne Pflege, eigene Anpassungen), rät die App weiter, aber nur noch über ganze Wörter.

Dazu:
- Vor Schritt 1 steht "Vorbereiten" mit allen Zutaten zum Abhaken.
- Im Schritt lassen sich die Zutaten abhaken, sobald sie drin sind.
- Unten steht, was als Nächstes kommt.
- Antippen von "Schritt 3 / 7" zeigt alle Schritte, ein Tipper springt hin.
- Mehrere Timer laufen gleichzeitig, jeder mit Angabe des Schritts. Außerhalb des Kochmodus zeigt die Leiste unten den nächsten fälligen.
- Wird der Kochmodus geschlossen, merkt sich die App den Schritt und die Haken für zwölf Stunden. Beim nächsten Öffnen geht es dort weiter, mit "von vorn?" als Ausweg.
- Zeiten und Temperaturen im Schritttext sind hervorgehoben.
- Antippen des Schritttextes blättert nicht mehr weiter, das passierte beim Abhaken zu leicht. Weiter geht es über den Knopf oder Wischen.

**Versionsprüfung.** Die App fragt beim Start und beim Zurückkehren (höchstens alle 30 Minuten) `version.json` direkt beim Server ab, am Cache vorbei. Ist dort eine höhere Nummer, steht oben ein Hinweis mit "Jetzt aktualisieren". Im Reiter Daten zeigt die Karte "App-Version" beide Nummern, wann zuletzt geprüft wurde, und hat "Nach Updates suchen" und "Trotzdem alles frisch laden". Aktualisieren leert die Caches der App und lädt neu, Planung und Änderungen bleiben.

## Neu in v26

**Einkaufsliste zum Abhaken.** In der Planung unten, statt der rohen Zutatensumme. Gleiche Zutaten aus verschiedenen Rezepten werden zusammengezählt, Klammerzusätze wie "(fürs Dressing)" fallen dafür weg, Wasser taucht nicht auf. Mengen sind zum Einkaufen gerundet: Stück und Bund auf ganze, Gramm auf glatte Werte. Antippen heißt "ist im Haus". "immer da" legt eine Zutat in den Grundvorrat, der in jeder Woche abgehakt bleibt. Der Knopf darunter kopiert nur, was fehlt, mit der Bitte an den Chat, es in die geteilte Erinnerungen-Liste zu übernehmen. Die Haken der Woche verschwinden beim Leeren oder Abschließen der Planung, der Grundvorrat bleibt.

**Urteil Highlight.** Vierte Stufe vor "kommt wieder", zählt bei den Vorschlägen genauso. `werkzeug/einspielen.py` warnt, wenn ein eigenes Urteil aus dem Chat überschrieben würde.

**Saison.** Das Feld `saison` (Monate 1 bis 12) wird jetzt gelesen: Abzeichen auf der Karte, Filter "Saison <Monat>" im Katalog, bis zu zwei Vorschläge "hat gerade Saison" in der Planung.

**Filter "Kind isst mit".** Zeigt Rezepte mit `kind_isst: true` oder dem Tag `Kind`.

**Rauchtest.** `werkzeug/smoketest.js` öffnet die App im Browser, startet den Kochmodus und prüft die Einkaufsliste. Läuft als GitHub Action bei jedem Push.

Nährwerte: Der Abgleich mit der Datenbank passiert im Claude-Projekt auf claude.ai. `kcal`, `protein` und `fett` dürfen `null` sein, solange er aussteht.

## Neu in v25

**Rezepte werden im Repo gepflegt.** Neue Rezepte entstehen in einer Claude-Code-Sitzung direkt in `rezepte.json`, Eintrag für Eintrag. Die Regeln dafür stehen in `CLAUDE.md`, jede Sitzung liest sie automatisch. Die Datei muss nicht mehr komplett aus dem Chat kommen und von Hand hochgeladen werden.

**Änderungen aus der App kommen zurück.** Im Reiter Daten steht oben "Zurück ins Repo", sobald auf dem Gerät etwas angepasst, gekocht oder bewertet wurde. Ein Knopf kopiert einen Block, den Claude mit `werkzeug/einspielen.py` in `rezepte.json` überträgt. Liegt die neue Datei auf `main`, räumt die App die angekommenen Änderungen beim nächsten Öffnen selbst weg und sagt das.

**Prüfung.** `werkzeug/pruefe.py` meldet doppelte IDs, fehlende Pflichtfelder, falsche Typen und Schritt-Verweise ins Leere. Eine GitHub Action führt es bei jedem Push mit geänderter `rezepte.json` aus.

`rezepte.json` hat jetzt die Form `{ "stand": "...", "rezepte": [...] }`. Die App las beide Formen schon vorher.

## Neu in v24

**Einordnung statt Ausnahme-Warnung.** Jedes Rezept hat jetzt eine Einordnung zu den Gesundheitsvorgaben: Alltag, Mit Abstrichen oder Genuss. Kein Verbot, nur Sichtbarkeit. Auf der Katalogkarte steht bei Abstrichen und Genuss ein Abzeichen, darunter in einer Zeile, was abweicht (zum Beispiel `Weißmehl · Salz`). Im Rezept und im Wochenblatt steht dazu ein Kasten mit denselben Stichworten und, falls vorhanden, dem Umbau aus `leichter`. Alltag zeigt nichts. Zwei neue Filter im Katalog: Alltag und Genuss.

Zwei neue optionale Felder in `rezepte.json`, am Rezept und im Feld `original`:

    "einordnung": "alltag" | "abstriche" | "genuss",
    "abweichungen": ["Weißmehl", "Salz"]

Fehlt `einordnung`, leitet die App ab: `ausnahme: true` ergibt Genuss, die Tags `salzig` oder `verarbeitet` ergeben Abstriche, alles andere Alltag. Fehlt sie im Feld `original`, gilt die Originalfassung als Genuss. Die Originalfassung zeigt also immer ihre eigene Einordnung, unabhängig von der angepassten.

Der Wochenwächter mahnt nicht mehr. Er nennt nur noch, welche Gerichte der Woche Genuss sind ("2 von 6 Gerichten"), ohne Obergrenze. Die Salz-Hinweise bleiben als Information stehen.

Entfernt: Die Vorratsfach-Erkennung aus v23 (Stichwortsuche nach Chips, Schokolade, Nüssen) und alle Erwähnungen des Vorratsfachs in den Texten der App. Die Originalfassung kommt mit allen Zutaten auf die Liste, ohne Markierung.


## Neu in v23

**Originalfassung in der Woche.** Beim Einplanen lässt sich für Rezepte mit Feld `original` die Fassung wählen, im Einplanen-Blatt (Angepasst / Original) und danach in der geöffneten Mahlzeit über den Chip "Original". Die gewählte Fassung wandert in die ganze Woche: Wochenblatt, Zutaten der Woche, Nährwerte der Übersicht und Vorkoch-Rechnung nehmen für diese Mahlzeit die Zutaten, Schritte und Nährwerte des Ausgangsrezepts, umgerechnet über `original.portionen` (fehlt das Feld, gilt die Basis der angepassten Fassung). Angepasst und Original desselben Rezepts werden beim Vorkochen nicht zusammengerechnet.

Im Kopiertext steht die Fassung hinter dem Namen: `Mo 21.09.: Chili-Cheese-Nachos mit Putenhack und Kidneybohnen (Original) x3`. Der Chat baut die Einkaufsliste dann aus `original.zutaten`. Vorkochen erscheint als `Meal Prep: Name (Original) x6`. Der Plan-Code zum Teilen und das Einlesen aus dem Chat verstehen den Zusatz, ältere Codes ohne ihn bleiben gültig.

Die Originalfassung zählt in der Wochenübersicht als Genuss (siehe v24).

Korrigiert: Die Ansicht Original rechnete die Portionen mit der Basis der angepassten Fassung. Bei Rezepten, in denen das Original für eine andere Portionszahl gilt, standen die Mengen dadurch falsch. Jetzt gilt `original.portionen`. Im Rezeptkopf steht außerdem der Originalname, wenn `original.name` gesetzt ist.

## Neu in v22

Rezepte mit dem Feld `original` bekommen im Rezept einen Umschalter **Angepasst / Original**. Er erscheint nur, wenn das Feld da ist, und steht immer auf Angepasst, auch nach dem Schließen und erneuten Öffnen.

Umgeschaltet werden genau sechs Felder: `zutaten`, `schritte`, `kcal`, `protein`, `fett`, `quelle`. Tags, Status, Prep-Angaben, Zeit und Geräte bleiben stehen, die gelten nur für die angepasste Fassung. Nährwerte stehen jetzt auch im Rezept selbst, sonst wäre der Unterschied nicht sichtbar.

Portionsrechner, Zutaten kopieren und Kochmodus beziehen sich auf die gerade angezeigte Fassung. Wochenplan, Vorkoch-Rechnung, Zutatenliste der Woche und Nährwertsummen hängen seit v23 an der Fassung, die beim Einplanen gewählt wurde, nicht an dem, was gerade auf dem Bildschirm steht. Anpassen bearbeitet ebenfalls immer die angepasste Fassung und schaltet vorher zurück. Nach dem Kochen der Originalfassung fragt die App nicht nach der Ausbeute, weil `portionen_real` zur angepassten Fassung gehört.

## Neu in v21

Im Wochenabschluss sprang der Bildschirm bei jedem Antippen nach oben, weil das ganze Blatt neu aufgebaut wurde. Jetzt ändert sich nur die angetippte Stelle, die Ansicht bleibt stehen. Dasselbe im Einplanen-Blatt und bei der Ausbeute-Frage.

## Neu in v20

**Ausbeute statt Schätzung.** Am Ende des Kochmodus fragt die App einmal, wie viele Portionen aus den Mengen des Rezepts geworden sind. Der Wert landet in `portionen_real`. Ab dann rechnet die App alle Mengen auf diesen gemessenen Wert um statt auf die geschätzte `basis`: Zutaten im Rezept, im Kochmodus, im Wochenblatt und in der Zutatenliste der Woche. Überspringen geht mit einem Tipper.

**Vorschläge** oben in der Planung. Bis zu drei Gerichte, die "kommt wieder" bekommen haben und mindestens zehn Tage her sind, dazu bis zu zwei Kandidaten, die noch nie dran waren. Antippen öffnet direkt das Einplanen-Blatt. Was schon in der Woche steht, taucht nicht auf.

Das Abzeichen für das Kind ist von den Katalogkarten verschwunden, die Angabe steht weiter im Rezept unter Notizen.

## Neu in v19

**Woche abschließen.** Unten in der Planung. Geht die Gerichte der Woche durch, je Gericht ein Urteil, ob das Kind gegessen hat und wie viele Portionen tatsächlich herauskamen, dazu eine Notiz zur Woche. Danach ist die Planung leer und die Woche liegt im Archiv. Wer nur leeren will, nimmt im selben Blatt den zweiten Knopf.

Die Urteile landen in den Rezepten und damit im Export nach `rezepte.json`. Zwei Felder sind dabei neu: `kind_isst` (true/false) und `portionen_real`, letzteres steht bereits im Schema und war bisher überall leer.

**Archiv** im Reiter Daten. Bis zu dreißig abgeschlossene Wochen mit Urteilen und Notiz, jede mit einem fertigen Rückblick-Text für den Chat, wiederherstellbar und löschbar. Die Sicherung nimmt das Archiv mit.

Im Katalog tragen Rezepte jetzt ein Abzeichen, wenn sie zuletzt "kommt wieder" bekommen haben oder das Kind mitgegessen hat.

## Neu in v18

**Plan teilen.** Unter dem Kopiertext steht "Link zur Woche kopieren". Der Link trägt die ganze Woche in sich, ohne Server. Wer ihn öffnet, sieht das Wochenblatt mit allen Rezepten, Zutaten und Kochmodus, ohne dass die eigene Planung angefasst wird. Wahlweise übernehmen oder nur nachschauen. Der Knopf "Woche teilen" schickt Text und Link zusammen ins Teilen-Menü.

Wichtig auf dem iPhone: Ein Link öffnet sich in Safari, nicht in der App vom Homescreen, und beide haben getrennte Speicher. Wer die Woche in seiner installierten App haben will, tippt in der geteilten Ansicht auf "Code kopieren" und fügt ihn dort unter "Aus dem Chat übernehmen" ein. Das Feld versteht jetzt auch Links und Codes.

**Schritte mit Zutatenverweisen.** Ein Schritt darf jetzt statt eines Textes ein Objekt sein:

    "zutaten": [
      { "menge": 250, "einheit": "g", "name": "Kritharaki", "ref": "kritharaki" }
    ],
    "schritte": [
      { "text": "Wasser mit Salz aufkochen, Kritharaki bissfest kochen.",
        "zutaten": ["kritharaki", "wasser"] }
    ]

In `zutaten` eines Schrittes stehen entweder die Kurznamen aus dem Feld `ref`, die Namen selbst oder die Positionen (0 für die erste Zutat). Fehlt das alles, rät die App weiter über den Wortvergleich. Reine Texte bleiben gültig, beides darf gemischt werden.

## Neu in v17

Die Kopfzeile im Rezept trägt nur noch Zurück und Kochmodus. Einplanen und Anpassen stehen als Chips unter dem Titel.

Im Kochmodus stehen die Mengen unter dem Schritt. Die App vergleicht die Wörter des Schritttextes mit den Zutatennamen und zeigt nur die Zutaten, die in diesem Schritt vorkommen, in der Menge der gewählten Portionen. Der Zutaten-Knopf mit der vollständigen Liste bleibt.

Die Seite lässt sich nicht mehr seitlich verschieben, lange Rezeptnamen brechen jetzt um, statt die Karten aufzudehnen. Das Zusammenkneifen zum Zoomen wird abgefangen. Wer größere Schrift will: Reiter Daten, Abschnitt Darstellung, drei Stufen.

## Neu in v16

Kochmodus zusätzlich als Knopf oben in der Kopfzeile des Rezepts, neben Einplanen und Anpassen.

Einplanen direkt aus dem Katalog: jede Rezeptkarte hat unten rechts "+ Einplanen". Darauf ein Blatt mit den nächsten vierzehn Tagen und den vier Mahlzeiten, zwei Tipper, fertig. Ist die Mahlzeit schon belegt, steht das vorher da.

Zweite Ansicht in der Planung, umschaltbar oben: "Wochenblatt". Zeigt die geplante Woche von der ersten bis zur letzten Mahlzeit als durchgehende Liste von Rezeptkarten, mit Vorkoch-Block oben, Tagesüberschriften, Portionen, Zeiten, Nährwerten, aufklappbaren Zutaten in der geplanten Menge und einem direkten Weg in den Kochmodus.

## Neu in v14, Planung

Ein Tag ist jetzt eine Karte mit vier Mahlzeiten. Datum im Kalender antippen, die Karte erscheint mit Frühstück, Mittag, Abend und Snack. Die Zeile antippen, Rezept wählen, fertig. Kein Anlegen einzelner Mahlzeiten mehr, kein Sammeln von Karten.

Die Meal-Prep-Liste ist ersatzlos weg. Vorkochen wird abgeleitet: steht dasselbe Gericht an zwei Stellen der Woche, rechnet die App zusammen, wie viel du am ersten Termin kochst, prüft anhand von `prep.haltbar_tage`, ob es bis zum zweiten Termin frisch bleibt, und schlägt sonst das Gefrierfach vor. Im Kopiertext steht das unverändert als `Meal Prep: Name xN`.

Der gespeicherte Plan wird beim ersten Start automatisch in die neue Form gebracht. Standen zwei Gerichte für dieselbe Mahlzeit am selben Tag, bleibt das erste. Mahlzeiten ohne erkennbares Datum entfallen, die Planung ist jetzt durchgehend datumsbasiert.

## Neu in v13, Timer

Der Timer rechnet mit einem Endzeitpunkt statt mit einem herunterzählenden Zähler. Er stimmt deshalb auch dann, wenn das Display zwischendurch aus war oder die App geschlossen wurde. Die Anzeige ist groß, im Kochmodus füllt sie die halbe Breite, außerhalb läuft eine Leiste am unteren Rand mit.

Was nicht geht: ein Wecker bei dunklem Bildschirm. Eine Website darf auf dem iPhone nicht im Hintergrund laufen und nichts auf dem Sperrbildschirm anzeigen, unabhängig davon, wie die App gebaut ist. Für einen echten Wecker gibt es den Knopf "iPhone-Uhr" im Kochmodus. Der ruft einen Kurzbefehl namens `Küchentimer` auf, den du einmal selbst anlegen musst:

1. Kurzbefehle öffnen, neuer Kurzbefehl, Name `Küchentimer`.
2. Aktion "Timer starten" hinzufügen, als Dauer die Kurzbefehl-Eingabe wählen, Einheit Minuten.
3. Fertig. Der Name muss genau stimmen, sonst findet iOS ihn nicht.

Anderer Name gewünscht: in `app.js` ganz oben steht `SHORTCUT_NAME`.

## Neu in v12

Reste- und Brotzeit-Tage im Kalender, Portionen pro Mahlzeit in halben Schritten, Sicherung der lokalen Daten, Erkennung, wenn sich ein Rezept in `rezepte.json` unter einer eigenen Anpassung verändert hat, Anzeige des Dateistands.

Dazu drei optionale Felder, die die App liest, sobald sie in `rezepte.json` stehen:

    "zeit_aktiv": 15,      Minuten aktive Arbeit
    "zeit_gesamt": 40,     Minuten von Anfang bis Teller
    "salz_g": 1.8          Gramm Salz pro Portion

Fehlen sie, liest die App wie bisher das Freitextfeld `zeit` und sagt zum Salz nichts.
Optional ist auch eine neue Dateiform: statt der blanken Liste ein Objekt mit `stand` und `rezepte`. Beides wird gelesen, die blanke Liste bleibt gültig.

## Neu in v10

Drei Reiter statt zwei: Katalog, Planung, Daten. Der farbige Streifen an der Rezeptkarte steht jetzt für die Mahlzeit, nicht mehr für Tags, das Typ-Abzeichen daneben hat dieselbe Farbe. Rezepte lassen sich in der App anpassen, Mengen, Zutaten, Schritte, Basis und eine eigene Notiz. Diese Änderungen liegen als getrennte Ebene auf dem Gerät und legen sich beim Laden über `rezepte.json`, die Datei selbst bleibt unangetastet und kann jederzeit ausgetauscht werden. Im Reiter Daten gibt es beides zurück: einen kurzen Textblock für den Chat und die vollständige Datei zum Herunterladen.

Dazu: Wochenwächter für Ausnahmegerichte, salzige Tags, Doppelplanung und kürzlich Gekochtes. Reste-Anzeige. Gekocht-Haken mit Urteil und Rückblick-Text. Zutaten-Rohliste der Woche. Schnellfilter unter 20 Minuten. Teilen-Knopf. Notizen und Quellen sind eingeklappt, die Schrittnummer sitzt auf Höhe der ersten Textzeile.

Neues Feld: `notiz_eigen`. Steht nicht im bisherigen Schema von `rezepte.json`, taucht aber nur auf, wenn du eine eigene Notiz schreibst.

## Neu in v9

Die Planung läuft jetzt über einen mitlaufenden Kalender: zwei Wochen im Blick, Tag antippen, Kategorie wählen, fertig. Jede Mahlzeit hat eine Kategorie (Frühstück, Mittag, Abend, Snack), die Rezeptauswahl sortiert passende Gerichte nach oben. Der Meal-Prep-Bereich zeigt nur noch die tatsächlich gewählten Gerichte, dazu Vorschläge und ein Suchfeld über den kompletten Rezeptspeicher, und trennt frische von eingefrorenen Portionen. Im Kochmodus gibt es Timer, die die Minutenangaben aus dem Schritttext übernehmen.

Der Kopiertext bleibt kompatibel. Neu ist nur eine Kategorie in Klammern hinter dem Tag, und die erscheint nur, wenn es nicht Abendessen ist:

    Mi 19.08.: Kritharaki-Salat (Sporttag)
    Do 20.08. (Mittag): Linsen-Bolognese

## Was in v8 repariert wurde

Der schwerste Fehler lag in der CSS: die Klasse `.hidden` war nirgends definiert und `.overlay` hatte keine Positionierung. Die Detailansicht öffnete sich damit nicht als Vollbild, sondern unterhalb des Katalogs im normalen Seitenfluss, in heller Schrift auf hellem Grund, und der Zurück-Knopf schloss sie nie. Dazu kamen ein Service Worker, der `rezepte.json` nie vorab gespeichert hat, ein Import, dessen Ergebnismeldung sofort wieder verschwand, und ein Meal-Prep-Bereich, der importierte Einträge mitzählte, aber nicht anzeigte. Die vollständige Liste steht im Chat.

Alle Dateien wurden gegen die aktuelle `rezepte.json` durchgetestet: jedes Rezept einmal geöffnet, Kochmodus gestartet, Import und Kopiertext im Rundlauf geprüft.

## Aufbau

Keine Unterordner. Alle Dateien liegen im selben Verzeichnis, App-Code und Manifest verweisen ohne Präfix. Der Dateiname `rezepte.json` steht nur noch an zwei Stellen, jeweils als Konstante ganz oben in `app.js` und in `service-worker.js`.

## Deploy

1. Im Repo `smt-esz/futterassi` die geänderten Dateien ersetzen: `index.html`, `style.css`, `app.js`, `einkauf.js`, `zutaten.js`, `service-worker.js`, `manifest.json`, `README.md`.
2. Die fünf Icon- und vier Splash-Dateien bleiben unverändert liegen.
3. Commit. Nach ein bis zwei Minuten aktualisiert sich https://smt-esz.github.io/futterassi/ automatisch.
4. Falls das Handy die alte Version im Cache hat: App vom Homescreen löschen und über Safari neu "Zum Home-Bildschirm" hinzufügen.

## Rezepte aktualisieren

Seit v25 in einer Claude-Code-Sitzung, siehe `CLAUDE.md`. `CACHE_NAME` in `service-worker.js` nur bei Änderungen an HTML, CSS oder JS um eins erhöhen, dazu `APP_VERSION` in `app.js` und `version.json`.

Der Service Worker holt die Rezeptdaten immer zuerst aus dem Netz, eine neue Datei kommt also ohne Versionssprung an, sobald die App online geöffnet wird. Der Versionssprung ist nur für Änderungen an HTML, CSS oder JS nötig.

## Offene Punkte

- Stückgewichte und Dosengrößen in `zutaten.js` sind grobe Richtwerte, keine geprüften Angaben.
- Zwischen den Geräten wird nichts synchronisiert, das ist Absicht. Die Wochenplanung liegt in `localStorage` und gilt nur für das Gerät, auf dem sie eingegeben wurde.
