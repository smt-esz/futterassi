#!/usr/bin/env python3
"""Spielt den Block aus der App (Reiter Daten, "Änderungen kopieren") in rezepte.json ein.

Aufruf:  python3 werkzeug/einspielen.py block.txt
   oder: python3 werkzeug/einspielen.py < block.txt

Der Block beginnt mit der Zeile "FUTTERASSI-AENDERUNGEN v1", danach JSON:
  {"stand": "2026-12-21", "rezepte": {"<id>": {"urteil": "...", ...}}}
Übernommen werden nur die Felder, die die App ändern darf. Danach steht
"stand" in rezepte.json auf heute, und die Datei wird mit pruefe.py geprüft.
"""
import datetime
import json
import subprocess
import sys
from pathlib import Path

WURZEL = Path(__file__).resolve().parent.parent
DATEI = WURZEL / "rezepte.json"
KENNUNG = "FUTTERASSI-AENDERUNGEN v1"
# Gleiche Liste wie PATCH_FELDER in app.js, ohne _stempel.
FELDER = ["zutaten", "schritte", "basis", "notiz_eigen", "gekocht_am", "urteil",
          "favorit", "portionen_real", "kind_isst"]
# Gleiche Liste wie URTEILE in app.js. Andere Urteile stammen von Hand aus dem Chat.
STANDARD_URTEILE = ["Highlight", "kommt wieder", "war ok", "fliegt raus"]


def lies_block(text):
    start = text.find(KENNUNG)
    if start < 0:
        sys.exit(f"Kennung '{KENNUNG}' nicht gefunden. Ist das der Block aus 'Änderungen kopieren'?")
    rest = text[start + len(KENNUNG):]
    # Alles ab der ersten { bis zur passenden letzten } ist das JSON.
    return json.loads(rest[rest.find("{"): rest.rfind("}") + 1])


def main():
    text = Path(sys.argv[1]).read_text(encoding="utf-8") if len(sys.argv) > 1 else sys.stdin.read()
    block = lies_block(text)

    roh = json.loads(DATEI.read_text(encoding="utf-8"))
    rezepte = roh if isinstance(roh, list) else roh["rezepte"]
    nach_id = {r["id"]: r for r in rezepte}

    for rid, felder in block.get("rezepte", {}).items():
        r = nach_id.get(rid)
        if r is None:
            print(f"übersprungen: {rid} gibt es in rezepte.json nicht")
            continue
        for f, wert in felder.items():
            if f not in FELDER:
                print(f"übersprungen: {rid}.{f} darf die App nicht ändern")
                continue
            if f == "urteil" and r.get(f) and r.get(f) not in STANDARD_URTEILE and r.get(f) != wert:
                print(f"ACHTUNG {rid}: eigenes Urteil {r.get(f)!r} wird durch {wert!r} ersetzt. Mit dem Nutzer klären.")
            if r.get(f) != wert:
                print(f"{rid}.{f}: {json.dumps(r.get(f), ensure_ascii=False)[:60]} -> {json.dumps(wert, ensure_ascii=False)[:60]}")
            r[f] = wert

    aus = {"stand": datetime.date.today().isoformat(), "rezepte": rezepte}
    DATEI.write_text(json.dumps(aus, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return subprocess.call([sys.executable, str(WURZEL / "werkzeug" / "pruefe.py")])


if __name__ == "__main__":
    sys.exit(main())
