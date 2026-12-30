#!/usr/bin/env python3
"""Prüft rezepte.json auf Fehler, die die App stolpern lassen.

Aufruf:  python3 werkzeug/pruefe.py [pfad/zu/rezepte.json]
Ergebnis: Fehler (Exit 1) und Hinweise (Exit 0). Nur Standardbibliothek.
"""
import json
import re
import sys
from collections import Counter
from pathlib import Path

PFAD = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent / "rezepte.json"

TYPEN = {"abendessen", "mittag", "fruehstueck", "snack", "beilage", "basis"}
STATUS = {"kandidat", "stamm", "raus"}
EINORDNUNG = {"alltag", "abstriche", "genuss"}
PFLICHT = ["id", "name", "basis", "typ", "tags", "zutaten", "schritte", "kcal", "protein", "fett", "status"]

# rezepte.json ist öffentlich. Diese Felder und Formulierungen gehören ins Profil.
PERSOENLICH = ["urteil", "gekocht_am", "favorit", "kind_isst", "notiz_eigen"]
PERSOENLICH_TEXT = re.compile(r"\bPerson \d|\bArzt|\bGesundheits|\blaut (?:Profil|Vorgabe)|\bProfil:|\bbei euch\b|[Ff]ürs Kind\b"
                              r"|aus dem Chat|Chat vom|(?i:medikament|tablette|thyrox|schilddrüse|blutdruck|cholesterin|diabet|blutzucker|allergi|unverträglich|intoleran|reflux|gicht\b)")
TAGS = {"vegetarisch", "vegan", "High Protein", "Low Carb", "SÄTTIGUNG", "SPORT", "schnell", "einfrierbar", "salzig",
        "salzig-herzhaft", "verarbeitet", "breiig", "warm", "süß", "ballaststoffreich", "ohne Kochen", "Frühstück",
        "Resteverwertung", "Ausnahme", "Ooni"}

fehler, hinweise = [], []


def zahl(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool)


def pruefe_zutaten(rid, zutaten, wo):
    if not isinstance(zutaten, list) or not zutaten:
        fehler.append(f"{rid}: {wo}zutaten fehlt oder ist leer")
        return set()
    namen = set()
    for i, z in enumerate(zutaten):
        if not isinstance(z, dict) or not isinstance(z.get("name"), str) or not z["name"].strip():
            fehler.append(f"{rid}: {wo}zutaten[{i}] braucht einen Namen")
            continue
        if z.get("menge") is not None and not zahl(z["menge"]):
            fehler.append(f"{rid}: {wo}zutaten[{i}] ({z['name']}): menge muss Zahl oder null sein, ist {z['menge']!r}")
        if not isinstance(z.get("einheit", ""), str):
            fehler.append(f"{rid}: {wo}zutaten[{i}] ({z['name']}): einheit muss Text sein")
        namen.add(z["name"])
        if z.get("ref"):
            namen.add(z["ref"])
    return namen


def pruefe_schritte(rid, schritte, namen, anzahl, wo):
    if not isinstance(schritte, list) or not schritte:
        fehler.append(f"{rid}: {wo}schritte fehlt oder ist leer")
        return
    for i, s in enumerate(schritte):
        if isinstance(s, str):
            continue
        if not isinstance(s, dict) or not isinstance(s.get("text"), str):
            fehler.append(f"{rid}: {wo}schritte[{i}] muss Text oder {{text, zutaten}} sein")
            continue
        for v in s.get("zutaten") or []:
            if isinstance(v, dict):
                anteil = v.get("anteil")
                if anteil is not None and not (zahl(anteil) and 0 < anteil <= 1):
                    fehler.append(f"{rid}: {wo}schritte[{i}] anteil muss zwischen 0 und 1 liegen")
                v = v.get("ref", v.get("name"))
            if isinstance(v, int) and 0 <= v < anzahl:
                continue
            if isinstance(v, str) and v in namen:
                continue
            fehler.append(f"{rid}: {wo}schritte[{i}] verweist auf unbekannte Zutat {v!r}")


def pruefe_version():
    """APP_VERSION in app.js, version.json und CACHE_NAME müssen gleich sein."""
    wurzel = PFAD.parent
    try:
        app = re.search(r"const APP_VERSION = (\d+);", (wurzel / "app.js").read_text(encoding="utf-8"))
        sw = re.search(r'CACHE_NAME = "futterassi-v(\d+)"', (wurzel / "service-worker.js").read_text(encoding="utf-8"))
        vj = json.loads((wurzel / "version.json").read_text(encoding="utf-8")).get("version")
    except FileNotFoundError as e:
        fehler.append(f"Versionsprüfung: Datei fehlt: {e.filename}")
        return
    werte = {"app.js": app and int(app.group(1)), "service-worker.js": sw and int(sw.group(1)), "version.json": vj}
    if len(set(werte.values())) != 1:
        fehler.append("Versionen passen nicht zusammen: " + ", ".join(f"{k} {v}" for k, v in werte.items()))


def main():
    try:
        roh = json.loads(PFAD.read_text(encoding="utf-8"))
    except Exception as e:  # noqa: BLE001
        print(f"FEHLER: {PFAD} ist kein gültiges JSON: {e}")
        return 1

    if isinstance(roh, list):
        rezepte = roh
    elif isinstance(roh, dict) and isinstance(roh.get("rezepte"), list):
        rezepte = roh["rezepte"]
    else:
        print("FEHLER: Datei ist weder Liste noch Objekt mit 'rezepte'")
        return 1

    ids = Counter(r.get("id") for r in rezepte if isinstance(r, dict))
    for i, n in ids.items():
        if n > 1:
            fehler.append(f"ID doppelt: {i} ({n}x)")

    for r in rezepte:
        if not isinstance(r, dict):
            fehler.append("Eintrag ist kein Objekt")
            continue
        rid = r.get("id", "?")
        for f in PFLICHT:
            if f not in r:
                fehler.append(f"{rid}: Pflichtfeld {f} fehlt")
        for f in PERSOENLICH:
            if f in r:
                fehler.append(f"{rid}: {f} ist persönlich und gehört ins Profil, nicht in die öffentliche Datei")
        fremd = [t for t in r.get("tags") or [] if t not in TAGS]
        if fremd:
            fehler.append(f"{rid}: Tag {', '.join(map(str, fremd))} ist nicht neutral oder unbekannt. Persönliche Tags gehören als tags_dazu ins Profil")
        fund = PERSOENLICH_TEXT.search(json.dumps(r, ensure_ascii=False))
        if fund:
            fehler.append(f"{rid}: Text enthält {fund.group(0)!r}, bitte neutral formulieren")
        if not re.fullmatch(r"[a-z0-9_-]+", str(rid)):
            fehler.append(f"{rid}: id nur aus a-z, 0-9, - und _")
        if r.get("typ") not in TYPEN:
            fehler.append(f"{rid}: typ {r.get('typ')!r} unbekannt, erlaubt: {', '.join(sorted(TYPEN))}")
        if r.get("status") not in STATUS:
            fehler.append(f"{rid}: status {r.get('status')!r} unbekannt")
        if "einordnung" in r and r["einordnung"] not in EINORDNUNG:
            fehler.append(f"{rid}: einordnung {r['einordnung']!r} unbekannt")
        if not isinstance(r.get("feste_menge", False), (bool, str)):
            fehler.append(f"{rid}: feste_menge muss true oder ein kurzer Text sein")
        if "vortag" in r and not (isinstance(r["vortag"], str) and r["vortag"].strip()):
            fehler.append(f"{rid}: vortag muss ein kurzer Text sein")
        if "basis" in r and not zahl(r["basis"]):
            fehler.append(f"{rid}: basis muss eine Zahl sein")
        for f in ("kcal", "protein", "fett"):
            if f in r and r[f] is not None and not zahl(r[f]):
                fehler.append(f"{rid}: {f} muss Zahl oder null sein")
        for f in ("zeit_aktiv", "zeit_gesamt", "salz_g", "kohlenhydrate", "portionen_real"):
            if r.get(f) is not None and not zahl(r[f]):
                fehler.append(f"{rid}: {f} muss Zahl oder null sein")
        if not isinstance(r.get("tags", []), list):
            fehler.append(f"{rid}: tags muss eine Liste sein")
        sa = r.get("saison")
        if sa is not None and not (isinstance(sa, list) and all(isinstance(m, int) and 1 <= m <= 12 for m in sa)):
            fehler.append(f"{rid}: saison muss eine Liste von Monaten 1 bis 12 sein")
        if not isinstance(r.get("prep", {}), dict):
            fehler.append(f"{rid}: prep muss ein Objekt sein")

        namen = pruefe_zutaten(rid, r.get("zutaten"), "")
        pruefe_schritte(rid, r.get("schritte"), namen, len(r.get("zutaten") or []), "")

        o = r.get("original")
        if o is not None:
            if not isinstance(o, dict):
                fehler.append(f"{rid}: original muss ein Objekt sein")
            else:
                on = pruefe_zutaten(rid, o.get("zutaten"), "original.")
                pruefe_schritte(rid, o.get("schritte"), on, len(o.get("zutaten") or []), "original.")

        bl = r.get("beilagen")
        if bl is not None:
            if not isinstance(bl, dict):
                fehler.append(f"{rid}: beilagen muss ein Objekt mit standard und alternativ sein")
            else:
                typ_von = {x.get("id"): x.get("typ") for x in rezepte if isinstance(x, dict)}
                for teil in ("standard", "alternativ"):
                    liste = bl.get(teil, [])
                    if not isinstance(liste, list):
                        fehler.append(f"{rid}: beilagen.{teil} muss eine Liste sein")
                        continue
                    for bid in liste:
                        if typ_von.get(bid) != "beilage":
                            fehler.append(f"{rid}: beilagen.{teil}: {bid!r} ist kein Rezept mit typ beilage")

        if any(r.get(f) is None for f in ("kcal", "protein", "fett")):
            hinweise.append(rid)

    pruefe_version()
    for f in fehler:
        print("FEHLER:", f)
    if hinweise:
        print(f"Hinweis: Bei {', '.join(hinweise)} fehlen Nährwerte, der Abgleich im Claude-Projekt steht noch aus.")
    print(f"{len(rezepte)} Rezepte geprüft, {len(fehler)} Fehler.")
    return 1 if fehler else 0


if __name__ == "__main__":
    sys.exit(main())
