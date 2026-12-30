// Einkaufsliste: sammelt die Zutaten der Woche, fasst sie zu Artikeln zusammen
// (Verzeichnis in zutaten.js), sortiert nach Abteilungen und übergibt den Rest
// per Kurzbefehl an die Erinnerungen. Wird vor app.js geladen, nutzt dessen
// Helfer aber erst beim Aufruf.

const VORRAT_TAGE = 28;        // so oft fragt die App bei Grundvorrat nach
const VORRAT_FRAGEN = 4;       // höchstens so viele Nachfragen auf einmal

let ekOffen = null;            // Schlüssel der aufgeklappten Zeile
let ekLaden = false;           // Unterseite "Mein Laden" statt der Liste
let ekAbtOffen = null;         // dort aufgeklappte Abteilung
let ekMeldung = null;          // einmalige Zeile mit Rückgängig, z. B. nach dem Wischen
const ekKlappen = {};          // welche Klappen offen sind

// ---------- ZUSTAND ----------

// Gilt für eine Planung und wird mit ihr geleert:
//   haben     Schlüssel: Menge, die beim Abhaken gebraucht wurde (oder true)
//   menge     Schlüssel: { n, bedarf, einheit }, von Hand geänderte Menge,
//             einheit nur, wenn sie von der gerechneten abweicht
//   gesendet  Schlüssel: { text, n }, steht schon in den Erinnerungen,
//             oder mit weg: true, beim Leeren von der Liste genommen
//   nachkauf  Schlüssel: true, Grundvorrat, der diesmal auf die Liste soll
//   reicht    Schlüssel: true, große Menge Grundvorrat ist geprüft
//   ab        Datum, ab dem der Plan zählt, gesetzt mit "Alles in die Einkaufsliste"
//   bis       Datum, bis zu dem eingekauft wird, sonst null (alles Geplante)
//   davor     Stand vor der letzten Übergabe oder dem Leeren, zum Zurückholen
// Bleibt dauerhaft:
//   vorrat    Schlüssel: true oder false, nur Abweichungen vom Verzeichnis
//   geprueft  Schlüssel: Datum, an dem der Vorrat zuletzt gereicht hat
//   gekauft   Schlüssel: Datum der letzten Übergabe
//   abt       Schlüssel: Abteilung, wenn von Hand verschoben
//   ausblenden  true, wenn Abgehaktes nicht angezeigt wird
//   abteilungen  [{ id, name, worte }] in der Reihenfolge des eigenen Ladens,
//                worte = was dort liegt, mit Komma getrennt
//   eigene    [{ id, text, abt, alle, zuletzt }], alle = Tage, 0 = einmalig
function einkaufSauber(raw) {
  const x = raw && typeof raw === "object" ? raw : {};
  const obj = k => x[k] && typeof x[k] === "object" && !Array.isArray(x[k]) ? x[k] : {};
  const e = { v: 2 };
  ["haben", "menge", "gesendet", "nachkauf", "reicht", "vorrat", "geprueft", "gekauft", "abt"].forEach(k => { e[k] = Object.assign({}, obj(k)); });
  e.ausblenden = x.ausblenden === true;
  e.ab = /^\d{4}-\d{2}-\d{2}$/.test(x.ab) ? x.ab : null;
  e.bis = /^\d{4}-\d{2}-\d{2}$/.test(x.bis) ? x.bis : null;
  e.davor = x.davor && typeof x.davor === "object" ? x.davor : null;
  e.abteilungen = abteilungenSauber(x.abteilungen, x.ordnung);
  const ids = e.abteilungen.map(a => a.id);
  e.eigene = (Array.isArray(x.eigene) ? x.eigene : []).filter(p => p && p.id && p.text).map(p => ({
    id: String(p.id), text: String(p.text), abt: ids.includes(p.abt) ? p.abt : null,
    alle: Number(p.alle) || 0, zuletzt: p.zuletzt || null
  }));
  // Bis Version 29 waren die Schlüssel gekürzte Zutatennamen.
  if (x.v !== 2) {
    ["haben", "vorrat"].forEach(feld => {
      const neu = {};
      Object.keys(e[feld]).forEach(k => { if (e[feld][k]) neu[artikelSchluessel(k)] = true; });
      e[feld] = neu;
    });
    const neu = {};
    Object.keys(e.gesendet).forEach(k => { neu[artikelSchluessel(k)] = { text: String(e.gesendet[k]), n: null }; });
    e.gesendet = neu;
  }
  return e;
}

// Ohne eigene Abteilungen gilt das Verzeichnis, sortiert nach der ordnung aus
// Version 30. "Sonstiges" gibt es immer, dort landet alles ohne Platz.
function abteilungenSauber(liste, ordnung) {
  let aus = (Array.isArray(liste) ? liste : []).filter(a => a && a.id && String(a.name || "").trim())
    .map(a => ({ id: String(a.id), name: String(a.name).trim(), worte: String(a.worte || "") }))
    .filter((a, i, alle) => alle.findIndex(b => b.id === a.id) === i);
  if (!aus.length) {
    aus = ABTEILUNGEN.map(([id, name]) => ({ id, name, worte: "" }));
    if (Array.isArray(ordnung)) {
      const rang = id => { const i = ordnung.indexOf(id); return i < 0 ? 99 : i; };
      aus.sort((a, b) => rang(a.id) - rang(b.id));
    }
  }
  if (!aus.some(a => a.id === "sonst")) aus.push({ id: "sonst", name: "Sonstiges", worte: "" });
  return aus;
}

function loadEinkauf() {
  try {
    return einkaufSauber(JSON.parse(localStorage.getItem(LS_EINKAUF)));
  } catch (e) {
    return einkaufSauber(null);
  }
}

function saveEinkauf() {
  speichern(LS_EINKAUF, einkauf);
}

// Was im Haus ist und was schon in den Erinnerungen steht, gilt nur für eine Planung.
function einkaufNeueWoche() {
  einkauf.eigene = einkauf.eigene.filter(p => p.alle || !einkauf.gesendet["e:" + p.id]);
  ["haben", "menge", "gesendet", "nachkauf", "reicht"].forEach(k => { einkauf[k] = {}; });
  einkauf.ab = null;
  einkauf.bis = null;
  einkauf.davor = null;
  saveEinkauf();
}

// Dauerhaftes für die Profildatei, und zurück. Einlesen ergänzt nur.
function einkaufFuersProfil() {
  return {
    vorrat: Object.keys(einkauf.vorrat).filter(k => einkauf.vorrat[k]),
    vorrat_nicht: Object.keys(einkauf.vorrat).filter(k => !einkauf.vorrat[k]),
    laden: { abteilungen: einkauf.abteilungen, abt: einkauf.abt, eigene: einkauf.eigene.filter(p => p.alle) }
  };
}

function einkaufAusProfil(daten) {
  textListe(daten.vorrat).forEach(k => { einkauf.vorrat[artikelSchluessel(k)] = true; });
  textListe(daten.vorrat_nicht).forEach(k => { einkauf.vorrat[artikelSchluessel(k)] = false; });
  const laden = daten.laden && typeof daten.laden === "object" ? daten.laden : {};
  const da = einkauf.eigene.map(p => p.text.toLowerCase());
  einkauf = einkaufSauber(Object.assign({}, einkauf, {
    abteilungen: laden.abteilungen || laden.ordnung ? abteilungenSauber(laden.abteilungen, laden.ordnung) : einkauf.abteilungen,
    abt: Object.assign({}, laden.abt, einkauf.abt),
    eigene: einkauf.eigene.concat((Array.isArray(laden.eigene) ? laden.eigene : []).filter(p => p && p.text && !da.includes(String(p.text).toLowerCase())))
  }));
  saveEinkauf();
}

// ---------- ARTIKEL ERKENNEN ----------

// Klammerzusätze wie "(fürs Dressing)" fallen weg.
function einkaufName(name) {
  return String(name || "").replace(/\([^)]*\)/g, "").replace(/\s+/g, " ").replace(/ ,/g, ",").replace(/[\s,]+$/, "").trim();
}

function einkaufNorm(name) {
  return String(name || "").toLowerCase()
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
}

const artikelCache = new Map();
function artikelFinden(name) {
  if (artikelCache.has(name)) return artikelCache.get(name);
  const roh = einkaufNorm(name);
  const ganz = einkaufNorm(einkaufName(name));
  const kurz = ganz.split(/,| oder /)[0].trim();
  const zeile = ARTIKEL.find(([, , , muster, x]) => muster.test(x && x.roh ? roh : x && x.ganz ? ganz : kurz));
  const a = zeile ? Object.assign({ key: zeile[0], name: zeile[1], abt: zeile[2] }, zeile[4]) : null;
  artikelCache.set(name, a);
  return a;
}

// Schlüssel zum Abhaken. Schon fertige Schlüssel bleiben, wie sie sind.
function artikelSchluessel(name) {
  const k = String(name);
  if (/^[ex]:/.test(k) || ARTIKEL.some(z => z[0] === k)) return k;
  const a = artikelFinden(k);
  return a ? a.key : "x:" + einkaufNorm(einkaufName(k));
}

// Wohin gehört ein Artikel? Von Hand verschoben geht vor, dann die Beschreibung
// der Abteilungen, dann das Verzeichnis. Bei mehreren Treffern gewinnt das
// längere Wort, "Räuchertofu" also vor "Tofu".
function abteilungFuer(key, name, vonHaus, hand) {
  const gibt = id => einkauf.abteilungen.some(a => a.id === id);
  if (gibt(hand)) return hand;
  const norm = einkaufNorm(name);
  let treffer = null, laenge = 0;
  einkauf.abteilungen.forEach(a => abteilungWorte(a).forEach(w => {
    if (w.norm.length <= laenge) return;
    // "Tomaten" soll Kirschtomaten mitnehmen, aber nicht die passierten aus dem
    // Glasregal: Teilwörter zählen nur innerhalb derselben Abteilung ab Werk.
    const passt = w.artikel ? w.artikel.key === key || (w.artikel.abt === vonHaus && norm.includes(w.stamm)) : norm.includes(w.stamm);
    if (passt) { treffer = a.id; laenge = w.norm.length; }
  }));
  return treffer || (gibt(vonHaus) ? vonHaus : "sonst");
}

function abteilungWorte(a) {
  return a.worte.split(/[,;\n]/).map(w => w.trim()).filter(w => w.length > 1).map(w => {
    const norm = einkaufNorm(w);
    return { norm, stamm: norm.length > 4 ? norm.replace(/(en|n)$/, "") : norm, artikel: artikelFinden(w) };
  });
}

// Aufzählungen ohne Menge ("Salz, Pfeffer") in einzelne Zutaten zerlegen.
function einkaufTeile(name) {
  const teile = einkaufName(name).split(/,| und /).map(s => s.trim().replace(/^(wenig|etwas) /i, ""))
    .filter(s => !BEIWERK.test(einkaufNorm(s)));
  const bekannt = teile.filter(artikelFinden);
  return bekannt.length ? bekannt : teile.slice(0, 1);
}

// ---------- ZUSAMMENRECHNEN ----------

// Gramm je Einheit, oder null, wenn es keinen sinnvollen Umrechnungswert gibt.
function einkaufGramm(a, einheit) {
  switch (einheit) {
    case "g": case "ml": return 1;
    case "EL": return a.el || 15;
    case "TL": return a.tl || 5;
    case "Scheiben": return a.scheibe || null;
    case "Zweig": return a.zweig || null;
    case "Bund": return a.pack ? a.pack[2] : null;
    case "Stück": case "": return a.st || a.stueck || (a.pack ? a.pack[2] : null);
    default: return null;
  }
}

function einkaufZahl(n) {
  return String(Math.round(n * 10) / 10).replace(".", ",");
}

// Zum Einkaufen gerundet: Stück und Packungen auf ganze, Gramm und Milliliter
// auf glatte Werte, Löffel auf halbe.
function einkaufRunden(n, einheit) {
  if (einheit === "g" || einheit === "ml") return n >= 100 ? Math.ceil(n / 10 - 0.05) * 10 : Math.max(5, Math.ceil(n / 5 - 0.05) * 5);
  if (einheit === "EL" || einheit === "TL") return Math.max(0.5, Math.round(n * 2) / 2);
  return Math.max(1, Math.ceil(n - 0.15));
}

function einkaufEinheit(p, n) {
  return p.pack ? (n === 1 ? p.pack[0] : p.pack[1]) : p.einheit;
}

function einkaufMengeText(p, n) {
  if (n == null) return "";
  return `${einkaufZahl(n)} ${einkaufEinheit(p, n)}`.trim();
}

// Sammelt alle Zutaten der Woche je Artikel, noch ohne Haken und Änderungen.
// Zählt eine Mahlzeit zum Einkauf? Wiederholungen zählen immer mit, denn ob ein
// Gericht neu gekocht wird oder vom letzten Mal übrig ist, steht nicht im Plan.
function einkaufZaehlt({ tag, slot }, ab) {
  return slot.art === "rezept" && (!ab || tag.datum >= ab);
}

// Ist der gewählte Tag vorbei, zählt wieder alles.
function einkaufBis() {
  return einkauf.bis && einkauf.bis >= heuteIso() ? einkauf.bis : null;
}

// Gerichte mit Vorarbeit brauchen ihre Zutaten schon am Tag davor.
function einkaufTag({ tag, slot }) {
  return vortagText(slot) ? isoVon(plusTage(dateVon(tag.datum), -1)) : tag.datum;
}

// Tage, bis zu denen man einkaufen kann. Der letzte fehlt, das wäre alles.
function einkaufBisTage() {
  const tage = [...new Set(alleSlots().filter(e => einkaufZaehlt(e, heuteIso())).map(e => e.tag.datum))].sort().slice(0, -1);
  const bis = einkaufBis();
  if (bis && !tage.includes(bis)) tage.push(bis);
  return tage.sort();
}

// Was nach den geplanten Gerichten angebrochen übrig bleibt: halbe Gurke, Rest
// vom Bund, offene Dose. Nur Frisches und Dosen, bei denen die Größe bekannt ist.
function angebrochenes() {
  return einkaufSammeln(heuteIso(), null).filter(p => {
    const a = p.artikel;
    if (p.vorrat || !a || a.vorrat || a.ohne || ["knoblauch", "ingwer"].includes(p.key)) return false;
    const bund = a.pack && a.pack[0] === "Bund";
    if (bund && !p.gramm) return true;
    const je = a.pack ? a.pack[2] : a.st;
    if (!je || !p.gramm || !(["obst", "kuehl"].includes(a.abt) || (a.pack && a.pack[0] === "Dose"))) return false;
    if (!bund && je < (a.pack ? 100 : 150)) return false;
    return p.n * je - p.gramm >= je * 0.25;
  }).map(p => ({ key: p.key, name: p.name.split(",")[0] }));
}

function einkaufSammeln(ab = einkauf.ab, bis = einkaufBis()) {
  const artikel = new Map();
  const nimm = (name, z, faktor, quelle, portionen) => {
    if (KEIN_EINKAUF.test(einkaufNorm(name))) return;
    const a = artikelFinden(name) || { key: artikelSchluessel(name), name: einkaufName(name), abt: "sonst", unbekannt: true };
    if (!a.name) return;
    if (!artikel.has(a.key)) artikel.set(a.key, { a, summe: {}, quellen: new Map() });
    const p = artikel.get(a.key);
    if (!p.quellen.has(quelle)) p.quellen.set(quelle, { name: quelle, summe: {}, mahlzeiten: new Map(), termine: [] });
    const anteil = p.quellen.get(quelle);
    anteil.mahlzeiten.set(portionen.id, portionen.zahl);
    if (!anteil.termine.includes(portionen.wann)) anteil.termine.push(portionen.wann);
    if (z.menge == null || isNaN(Number(z.menge))) return;
    const einheit = z.einheit || "Stück";
    [p, anteil].forEach(x => { x.summe[einheit] = (x.summe[einheit] || 0) + Number(z.menge) * faktor; });
  };
  const addiere = (r, zahl, wann) => {
    const portionen = { id: {}, zahl, wann };
    (r.zutaten || []).forEach(z => {
      if (!z || !z.name) return;
      const namen = z.menge == null ? einkaufTeile(z.name) : [z.name];
      namen.forEach(n => nimm(n, z, zahl / ergiebigkeit(r), r.name, portionen));
    });
  };

  alleSlots().filter(e => einkaufZaehlt(e, ab) && (!bis || einkaufTag(e) <= bis)).forEach(({ tag, kat, slot }) => {
    const r = slotAnsicht(slot);
    const wann = tagLabel(tag.datum) + (["fruehstueck", "snack"].includes(kat) ? ` ${katLabel(kat)}` : "");
    if (r) addiere(r, slotPortionen(slot), wann);
    slotBeilagen(slot).forEach(b => {
      const x = rezeptMitId(b.id);
      if (x) addiere(x, b.portionen, wann);
    });
  });
  return [...artikel.values()].map(einkaufPosten);
}

// Aus den Summen je Einheit wird eine Menge, die man im Laden greifen kann.
function einkaufPosten({ a, summe, quellen }) {
  const p = { key: a.key, name: a.name, abt: abteilungFuer(a.key, a.name, a.abt, einkauf.abt[a.key]), abtHaus: a.abt, quellen: [...quellen.keys()], anteile: [...quellen.values()], einheit: "", n: null, zusatz: "", rest: "" };
  const vorrat = einkauf.vorrat[a.key];
  p.vorrat = vorrat === undefined ? !!a.vorrat : vorrat;
  p.artikel = a;
  p.unbekannt = !!a.unbekannt;
  p.jeStueck = a.unbekannt ? null : einkaufGramm(a, "Stück");

  let gramm = 0;
  const offen = [];
  Object.keys(summe).forEach(e => {
    const f = a.unbekannt ? null : einkaufGramm(a, e);
    if (f) gramm += summe[e] * f; else offen.push(e);
  });
  p.gramm = gramm;
  p.viel = !!a.viel && gramm >= a.viel;
  if (a.ohne) return p;

  if (gramm > 0 && (a.pack || a.st)) {
    const je = a.pack ? a.pack[2] : a.st;
    p.n = einkaufRunden(gramm / je, "Stück");
    p.einheit = "Stück";
    p.pack = a.pack || null;
    // Stand irgendwo eine Grammangabe, hilft sie beim Abwiegen im Laden.
    if (summe.g || summe.ml) p.zusatz = `ca. ${einkaufRunden(gramm, "g")} g`;
  } else if (gramm > 0) {
    p.einheit = summe.ml && !summe.g ? "ml" : "g";
    p.n = einkaufRunden(gramm, p.einheit);
  } else if (offen.length) {
    p.einheit = offen.shift();
    p.n = einkaufRunden(summe[p.einheit], p.einheit);
  }
  p.rest = offen.map(e => `${einkaufZahl(einkaufRunden(summe[e], e))} ${e}`).join(" + ");
  return p;
}

// ---------- LISTE ----------

function tageSeit(iso) {
  return iso ? Math.round((new Date(heuteIso() + "T12:00:00") - new Date(iso + "T12:00:00")) / 86400000) : Infinity;
}

// Fällig zwei Tage vor Ablauf, damit ein wöchentlicher Einkauf nicht knapp daneben liegt.
function eigenerFaellig(p) {
  return !p.zuletzt || (p.alle > 0 && tageSeit(p.zuletzt) >= p.alle - 2);
}

function eigenerAbt(e) {
  const a = artikelFinden(e.text.replace(/^[\d.,]+\s*(g|kg|ml|l|x)?\s+/i, ""));
  return abteilungFuer(a ? a.key : "", e.text, a ? a.abt : "sonst", e.abt);
}

// "Lasagne" statt "Lasagne, mild", damit die Kennung in eine Zeile passt. Hießen
// zwei Gerichte dann gleich, bleibt der volle Name.
function kurzeGerichte(posten) {
  const namen = [...new Set(posten.flatMap(p => p.quellen))];
  const kurz = n => einkaufName(n).split(/:|,| (?:mit|aus|auf|vom|zum|&) /)[0].trim() || n;
  return new Map(namen.map(n => [n, namen.some(x => x !== n && kurz(x) === kurz(n)) ? n : kurz(n)]));
}

// Was ein Gericht von einem Posten braucht, Gezähltes ohne "Stück".
function anteilMenge(p, a, immerEinheit) {
  return Object.keys(a.summe).map(e => {
    const n = a.summe[e];
    const einheit = e !== "Stück" ? e : p.key === "knoblauch" ? (n <= 1 ? "Zehe" : "Zehen")
      : p.key === "thymian" ? (n <= 1 ? "Zweig" : "Zweige") : EINZAHL[p.key] && !immerEinheit ? "" : e;
    return `${mengeZahl(n, e, true)} ${einheit}`.trim();
  }).join(" + ");
}

// Zeile, wie man sie im Laden liest: "3 Avocados", "750 g Mehl", "2 Dosen Mais".
function einkaufTitel(p) {
  const zaehlbar = p.einheit === "Stück" && !p.rest && EINZAHL[p.key];
  const vorn = zaehlbar ? `${einkaufZahl(p.n)} ${p.n <= 1 ? EINZAHL[p.key] : MEHRZAHL[p.key] || p.name}`
    : `${[einkaufMengeText(p, p.n), p.rest].filter(Boolean).join(" + ")} ${p.name}`.trim();
  const zusatz = [p.zusatz, p.dazu ? "zusätzlich" : ""].filter(Boolean).join(", ");
  return vorn + (zusatz ? ` (${zusatz})` : "");
}

// Alle Posten mit ihrem Zustand:
//   fehlt   kommt auf die Liste
//   da      abgehakt, ist im Haus
//   drin    steht schon in den Erinnerungen
//   vorrat  Grundvorrat, bleibt draußen
//   weg     beim Leeren von der Liste genommen
function einkaufsPosten() {
  const posten = einkaufSammeln();
  einkauf.eigene.forEach(e => {
    const key = "e:" + e.id;
    if (einkauf.gesendet[key] || eigenerFaellig(e)) {
      posten.push({ key, name: e.text, abt: eigenerAbt(e), quellen: [], einheit: "", n: null, zusatz: "", rest: "", eigen: e });
    }
  });

  const kurz = kurzeGerichte(posten);
  posten.forEach(p => {
    p.fuer = (p.anteile || []).map(a => {
      const menge = anteilMenge(p, a);
      return `${a.termine.join(" + ")}: ${kurz.get(a.name)}${menge ? `, ${menge}` : ""}`;
    });
    p.bedarf = p.n;
    p.einheitPlan = p.einheit;
    p.packPlan = p.pack;
    let sent = einkauf.gesendet[p.key];
    // Geleertes kommt nur wieder, wenn der Plan danach mehr oder anderes braucht.
    if (sent && sent.weg && (sent.einheit !== p.einheit || (sent.n == null && p.quellen.some(q => !(sent.quellen || []).includes(q))))) sent = null;
    if (sent && sent.n != null && p.n != null && p.n > sent.n && sent.einheit === p.einheit) {
      // Die Planung ist nach der Übergabe gewachsen: nur der Unterschied fehlt.
      p.n = p.n - sent.n;
      p.zusatz = "";
      p.dazu = sent.text;
      p.nachLeeren = !!sent.weg;
    }
    // Kräuter ohne Menge halten nicht bis zum nächsten Einkauf: Kommt ein Gericht
    // dazu, stehen sie wieder auf der Liste.
    const frisch = !!sent && !sent.weg && sent.n == null && p.n == null && p.abtHaus === "obst" && Array.isArray(sent.quellen)
      && p.quellen.some(q => !sent.quellen.includes(q));
    // Beim Nachkaufen steht nur da, wofür es jetzt ist, nicht das schon Besorgte.
    p.fuerAlle = p.fuer;
    if (sent && Array.isArray(sent.fuer) && (p.dazu || frisch)) {
      const neu = p.fuer.filter(f => !sent.fuer.includes(f));
      if (neu.length) p.fuer = neu;
    }
    if (frisch) sent = null;
    const hand = einkauf.menge[p.key];
    p.gerechnet = p.n;
    if (hand && hand.bedarf === p.n) {
      p.vonHand = true;
      p.n = hand.n;
      if (hand.einheit) { p.einheit = hand.einheit; p.pack = null; }
      if (!p.einheit) p.einheit = "Stück";
      p.zusatz = "";
    } else if (hand) {
      p.neuGerechnet = true;
    }

    const haben = einkauf.haben[p.key];
    if (p.vorrat && !einkauf.nachkauf[p.key] && !sent) p.zustand = "vorrat";
    else if (sent && !p.dazu) p.zustand = sent.weg ? "weg" : "drin";
    else if (haben === true || (haben != null && (p.bedarf == null || p.bedarf <= haben * 1.25))) p.zustand = "da";
    else {
      p.zustand = "fehlt";
      if (haben != null) p.mehrAlsVorhin = true;
    }

    const mengen = [einkaufMengeText(p, p.n), p.rest].filter(Boolean).join(" + ");
    p.mengeText = mengen + (p.dazu && mengen ? " dazu" : "");
    p.text = p.name + (p.mengeText ? `: ${p.mengeText}` : "") + (p.zusatz ? ` (${p.zusatz})` : "");
    p.titel = einkaufTitel(p);
    p.zeile = `${p.titel}|${p.fuer.join(". ") || "Selbst eingetragen"}`;
  });

  const rang = id => einkauf.abteilungen.findIndex(a => a.id === id);
  return posten.sort((a, b) => rang(a.abt) - rang(b.abt) || a.name.localeCompare(b.name, "de"));
}

function einkaufFehlt() {
  return einkaufsPosten().filter(p => p.zustand === "fehlt");
}

// Grundvorrat, bei dem es Zeit für eine Nachfrage ist. Beim ersten Mal bekommt
// jeder Artikel einen versetzten Starttag, sonst kämen alle Fragen auf einmal.
function vorratFragen(posten) {
  let neu = false;
  const faellig = posten.filter(p => p.zustand === "vorrat").filter(p => {
    if (!einkauf.geprueft[p.key]) {
      const streu = [...p.key].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 997, 7) % (VORRAT_TAGE - 6);
      einkauf.geprueft[p.key] = isoVon(plusTage(new Date(), -streu));
      neu = true;
    }
    return (p.viel && !einkauf.reicht[p.key]) || tageSeit(einkauf.geprueft[p.key]) >= VORRAT_TAGE;
  });
  if (neu) saveEinkauf();
  return faellig.sort((a, b) => (b.viel ? 1 : 0) - (a.viel ? 1 : 0)).slice(0, VORRAT_FRAGEN);
}

// Haltbares, das vor nicht allzu langer Zeit schon einmal auf der Liste stand.
function vielleichtNochDa(p) {
  const tage = tageSeit(einkauf.gekauft[p.key]);
  return !p.dazu && !p.eigen && !p.vorrat && tage > 0 && tage <= (ABTEILUNG_HALTBAR[p.abtHaus] || 0) ? einkauf.gekauft[p.key] : null;
}

// Text zum Kopieren, falls der Kurzbefehl einmal nicht zur Hand ist.
function einkaufsText() {
  const tage = plan.tage.map(t => t.datum).sort();
  const kopf = tage.length ? `Einkaufsliste ${tagLabel(tage[0])} bis ${tagLabel(tage[tage.length - 1])}` : "Einkaufsliste";
  return [kopf + ", bitte in die Erinnerungen-Liste übernehmen:"].concat(einkaufFehlt().map(p => `- ${p.titel}${p.fuer.length ? ` (${p.fuer.join(". ")})` : ""}`)).join("\n");
}

// Eine Zeile je Posten, ohne Kopf und Aufzählungszeichen. Der Kurzbefehl macht
// aus jeder Zeile eine Erinnerung, die Reihenfolge ist die der Abteilungen.
// Hinter dem senkrechten Strich steht, für welchen Tag und welches Gericht der
// Posten ist. Der Kurzbefehl trennt dort und schreibt es in die Notizen.
function anErinnerungenGeben(posten) {
  const text = posten.map(p => p.zeile.replace(/\s+/g, " ")).join("\n");
  einkaufMerken("senden");
  const heute = heuteIso();
  posten.forEach(p => {
    // Gemerkt wird der gedeckte Bedarf, nicht die von Hand gewählte Menge.
    // Sonst käme ein bewusst gekürzter Posten gleich wieder.
    einkauf.gesendet[p.key] = { text: p.dazu && !p.nachLeeren ? `${p.dazu}, ${p.titel}` : p.titel, n: p.bedarf, einheit: p.einheitPlan, quellen: p.quellen, fuer: p.fuerAlle };
    delete einkauf.menge[p.key];
    delete einkauf.haben[p.key];
    if (p.eigen) p.eigen.zuletzt = heute;
    else einkauf.gekauft[p.key] = heute;
    if (p.vorrat) einkauf.geprueft[p.key] = heute;
  });
  saveEinkauf();
  window.location.href = `shortcuts://run-shortcut?name=${encodeURIComponent(SHORTCUT_EINKAUF)}&input=text&text=${encodeURIComponent(text)}`;
}

const MERKEN = ["gesendet", "gekauft", "geprueft", "menge", "haben", "nachkauf", "reicht"];

// Hält den Stand fest, bevor übergeben oder geleert wird.
function einkaufMerken(art) {
  // Mehrmals Wischen lässt sich schrittweise zurücknehmen, höchstens fünf Mal.
  const kuerze = (d, tiefe) => d && tiefe ? Object.assign({}, d, { davor: kuerze(d.davor, tiefe - 1) }) : null;
  const d = { art, davor: art === "leeren" ? kuerze(einkauf.davor, 4) : null };
  MERKEN.concat("eigene").forEach(k => { d[k] = JSON.parse(JSON.stringify(einkauf[k])); });
  d.ab = einkauf.ab;
  d.bis = einkauf.bis;
  einkauf.davor = d;
}

function einkaufZurueck() {
  const d = einkauf.davor;
  if (!d) {
    einkauf.gesendet = {};
  } else {
    MERKEN.forEach(k => { einkauf[k] = d[k] || {}; });
    // Was seitdem von Hand dazukam, bleibt stehen.
    const alt = Array.isArray(d.eigene) ? d.eigene : [];
    einkauf.eigene = alt.concat(einkauf.eigene.filter(e => !alt.some(a => a.id === e.id)));
    einkauf.ab = d.ab || null;
    einkauf.bis = d.bis || null;
    einkauf.davor = d.davor || null;
  }
  saveEinkauf();
}

// Nimmt Posten von der Liste, ob offen, abgehakt oder schon übergeben. Die
// Planung bleibt, und was danach neu geplant wird, kommt wieder dazu.
function einkaufWeg(posten) {
  einkaufMerken("leeren");
  posten.forEach(p => {
    const war = einkauf.gesendet[p.key];
    ["gesendet", "haben", "menge", "nachkauf"].forEach(k => { delete einkauf[k][p.key]; });
    if (p.eigen) {
      if (!p.eigen.alle) einkauf.eigene = einkauf.eigene.filter(e => e !== p.eigen);
      else if (!war) p.eigen.zuletzt = heuteIso();
    } else if (p.vorrat) {
      einkauf.reicht[p.key] = true;
    } else {
      einkauf.gesendet[p.key] = { text: p.titel, n: p.bedarf, einheit: p.einheitPlan, quellen: p.quellen, fuer: p.fuerAlle, weg: true };
    }
  });
  saveEinkauf();
}

function einkaufLeeren() {
  einkaufWeg(einkaufsPosten().filter(p => p.zustand !== "vorrat" && p.zustand !== "weg"));
}

function einkaufPlanbar() {
  return alleSlots().some(e => einkaufZaehlt(e, heuteIso()));
}

// Alles, was ab heute geplant ist, kommt mit voller Menge auf die Liste, auch
// wenn es schon abgehakt, übergeben oder geleert war. Eigene Posten bleiben.
function einkaufAllesNeu() {
  einkaufMerken("leeren");
  const nurEigene = o => Object.fromEntries(Object.entries(o).filter(([k]) => k.startsWith("e:")));
  Object.keys(einkauf.gesendet).forEach(k => { delete einkauf.nachkauf[k]; });
  ["gesendet", "haben", "menge"].forEach(k => { einkauf[k] = nurEigene(einkauf[k]); });
  einkauf.ab = heuteIso();
  einkauf.bis = null;
  ekOffen = null;
  ekMeldung = "Alles ab heute steht auf der Liste";
  saveEinkauf();
}

function mengeAendern(p, n) {
  if (n <= 0) {
    // Auf null gedreht heißt: ist alles da.
    delete einkauf.menge[p.key];
    einkauf.haben[p.key] = p.bedarf == null ? true : p.bedarf;
  } else if (n === p.gerechnet && p.einheit === p.einheitPlan) {
    delete einkauf.menge[p.key];
  } else {
    einkauf.menge[p.key] = { n, bedarf: p.gerechnet };
    if (p.einheit && p.einheit !== (p.einheitPlan || "Stück")) einkauf.menge[p.key].einheit = p.einheit;
  }
  saveEinkauf();
}

// Einheiten zur Auswahl: die gerechnete, dazu Stück und Gramm.
function einheitenWahl(p) {
  return [...new Set([p.einheitPlan || "Stück", "Stück", "g"])]
    .map(e => [e, e === "Stück" && p.packPlan ? p.packPlan[1] : e]);
}

// Wechselt die Einheit und rechnet um, wenn das Verzeichnis ein Stückgewicht
// kennt. Sonst steht ein runder Startwert da, den man anpasst.
function einheitWechseln(p, einheit) {
  const wiegt = e => e === "g" || e === "ml";
  if (einheit === (p.einheitPlan || "Stück")) {
    delete einkauf.menge[p.key];
  } else {
    const gramm = !p.vonHand && !p.dazu && p.gramm ? p.gramm
      : p.n == null ? null : wiegt(p.einheit) ? p.n : p.einheit === "Stück" && p.jeStueck ? p.n * p.jeStueck : null;
    const n = wiegt(einheit) ? (gramm ? einkaufRunden(gramm, einheit) : 100)
      : gramm && p.jeStueck ? einkaufRunden(gramm / p.jeStueck, "Stück") : 1;
    einkauf.menge[p.key] = { n, bedarf: p.gerechnet, einheit };
  }
  saveEinkauf();
}

function mengenSchritt(p) {
  if (p.einheit === "g" || p.einheit === "ml") return p.n > 1000 ? 100 : p.n > 100 ? 50 : 10;
  return p.einheit === "EL" || p.einheit === "TL" ? 0.5 : 1;
}

// ---------- ANSICHT ----------

function renderEinkauf() {
  const wrap = document.createElement("div");
  wrap.className = "section einkauf";
  ekLaden = false;
  const zeichne = () => {
    wrap.innerHTML = "";
    if (ekLaden) ladenZeichnen(wrap, zeichne); else einkaufZeichnen(wrap, zeichne);
  };
  zeichne();
  return wrap;
}

// Nach links wischen. Der Inhalt fährt mit, dahinter steht, was passiert.
function ekWischbar(inhalt, text, tun) {
  const huelle = document.createElement("div");
  huelle.className = "ek-wisch";
  huelle.dataset.text = text;
  huelle.appendChild(inhalt);
  let start = null, weg = 0, zieht = false;
  const ende = fertig => {
    if (!start) return;
    start = null;
    if (!zieht) return;
    inhalt.style.transition = "transform .18s ease";
    if (fertig && weg < -90) {
      inhalt.style.transform = "translateX(-100%)";
      setTimeout(tun, 170);
    } else {
      inhalt.style.transform = "";
      huelle.classList.remove("zieht");
    }
  };
  inhalt.addEventListener("pointerdown", e => {
    if (e.target.closest("input, select, textarea") || (e.pointerType === "mouse" && e.button)) return;
    start = { x: e.clientX, y: e.clientY, id: e.pointerId };
    weg = 0; zieht = false;
    inhalt.style.transition = "";
  });
  inhalt.addEventListener("pointermove", e => {
    if (!start || e.pointerId !== start.id) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (!zieht) {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { start = null; return; }
      if (dx > -12 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      zieht = true;
      huelle.classList.add("zieht");
      inhalt.setPointerCapture(e.pointerId);
    }
    weg = Math.min(0, dx);
    huelle.classList.toggle("reicht", weg < -90);
    inhalt.style.transform = `translateX(${weg}px)`;
  });
  inhalt.addEventListener("pointerup", () => ende(true));
  inhalt.addEventListener("pointercancel", () => ende(false));
  // Der Klick nach dem Wischen darf nicht noch abhaken.
  inhalt.addEventListener("click", e => { if (zieht) { e.stopPropagation(); e.preventDefault(); zieht = false; } }, true);
  return huelle;
}

function ekKnopf(klasse, text, tun) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = klasse;
  b.textContent = text;
  b.addEventListener("click", tun);
  return b;
}

function ekKlappe(id, titel) {
  const det = document.createElement("details");
  det.className = "klapp ek-klappe";
  det.dataset.klappe = id;
  det.open = !!ekKlappen[id];
  det.innerHTML = `<summary>${escapeHtml(titel)}</summary><div class="klapp-inhalt"></div>`;
  det.addEventListener("toggle", () => { ekKlappen[id] = det.open; });
  return det;
}

function ekAbteilungen(gewaehlt) {
  return einkauf.abteilungen.map(a => `<option value="${escapeHtml(a.id)}"${a.id === gewaehlt ? " selected" : ""}>${escapeHtml(a.name)}</option>`).join("");
}

function fuerHtml(p) {
  return p.fuer.map(f => `<small class="ek-fuer">${escapeHtml(f)}</small>`).join("");
}

function ekZeile(p, zeichne) {
  const z = document.createElement("div");
  const da = p.zustand === "da";
  const offen = ekOffen === p.key;
  z.className = "ek-zeile" + (da ? " da" : "") + (offen ? " offen" : "");
  z.dataset.key = p.key;
  const frueher = vielleichtNochDa(p);
  const hinweis = p.nachLeeren ? "Nach dem Leeren dazugekommen"
    : p.dazu ? `In den Erinnerungen steht schon: ${p.dazu}`
    : p.mehrAlsVorhin ? "Vorhin abgehakt, jetzt braucht der Plan mehr"
    : p.neuGerechnet ? "Plan geändert, Menge neu gerechnet"
    : frueher && !da ? `Zuletzt am ${tagLabel(frueher)} gekauft, noch was da?` : "";
  z.innerHTML = `
    <div class="ek-kopf">
      <button type="button" class="ek-haken" aria-pressed="${da}">
        <span class="ek-box" aria-hidden="true">${da ? "✓" : ""}</span>
        <span class="ek-text">${escapeHtml(p.titel)}${fuerHtml(p)}${hinweis ? `<small>${escapeHtml(hinweis)}</small>` : ""}</span>
      </button>
      <button type="button" class="ek-menge${p.vonHand ? " hand" : ""}" aria-expanded="${offen}" aria-label="${escapeHtml(p.name)}, ${escapeHtml(p.mengeText || "ohne Menge")}, ändern">
        <span class="ek-ohne">···</span>
      </button>
    </div>`;
  z.querySelector(".ek-haken").addEventListener("click", () => {
    if (da) delete einkauf.haben[p.key];
    else einkauf.haben[p.key] = p.bedarf == null ? true : p.bedarf;
    saveEinkauf(); zeichne();
  });
  z.querySelector(".ek-menge").addEventListener("click", () => { ekOffen = offen ? null : p.key; zeichne(); });
  if (offen) z.appendChild(ekDetail(p, zeichne));
  return z;
}

// Aufgeklappte Zeile: Menge ändern, woher sie kommt, wohin sie gehört.
function ekDetail(p, zeichne) {
  const d = document.createElement("div");
  d.className = "ek-detail";

  if (!p.eigen) {
    const n = p.n == null ? 1 : p.n;
    const s = mengenSchritt(Object.assign({}, p, { n }));
    const st = document.createElement("div");
    st.className = "ek-stepper";
    st.innerHTML = `<button type="button" aria-label="weniger">−</button>
      <label><input type="text" inputmode="decimal" value="${einkaufZahl(n)}" aria-label="Menge"></label>
      <select aria-label="Einheit">${einheitenWahl(p).map(([e, name]) => `<option value="${escapeHtml(e)}"${e === (p.einheit || "Stück") ? " selected" : ""}>${escapeHtml(name)}</option>`).join("")}</select>
      <button type="button" aria-label="mehr">+</button>`;
    const [weniger, mehr] = st.querySelectorAll("button");
    const setze = wert => {
      mengeAendern(p, wert);
      if (wert <= 0) ekOffen = null;
      zeichne();
    };
    weniger.addEventListener("click", () => setze(n - s <= 0 ? 0 : Math.ceil(n / s - 1.001) * s || s));
    mehr.addEventListener("click", () => setze(Math.floor(n / s + 1.001) * s));
    st.querySelector("select").addEventListener("change", e => { einheitWechseln(p, e.target.value); zeichne(); });
    st.querySelector("input").addEventListener("change", e => {
      const wert = parseFloat(e.target.value.replace(",", "."));
      if (isNaN(wert) || wert < 0) zeichne(); else setze(wert);
    });
    d.appendChild(st);
  }
  if (p.vonHand) {
    d.appendChild(ekKnopf("linkbtn ek-reset", p.gerechnet == null ? "Menge weglassen" : `Zurück auf ${einkaufMengeText({ einheit: p.einheitPlan, pack: p.packPlan }, p.gerechnet)}`, () => {
      delete einkauf.menge[p.key]; saveEinkauf(); zeichne();
    }));
  }
  if (p.quellen.length) {
    const q = document.createElement("ul");
    q.className = "small-note ek-anteile";
    q.innerHTML = p.anteile.map(a => {
      const menge = anteilMenge(p, a, true);
      const portionen = [...a.mahlzeiten.values()].reduce((s, n) => s + n, 0);
      return `<li>${escapeHtml(a.name)}: ${menge ? `<strong>${escapeHtml(menge)}</strong> ` : ""}für ${escapeHtml(portionenText(portionen))} ${portionen === 1 ? "Portion" : "Portionen"}</li>`;
    }).join("");
    d.appendChild(q);
  }

  const reihe = document.createElement("div");
  reihe.className = "ek-reihe";
  const wahl = document.createElement("select");
  wahl.setAttribute("aria-label", "Abteilung");
  wahl.innerHTML = ekAbteilungen(p.abt);
  wahl.addEventListener("change", () => {
    if (p.eigen) p.eigen.abt = wahl.value; else einkauf.abt[p.key] = wahl.value;
    saveEinkauf(); zeichne();
  });
  reihe.appendChild(wahl);
  if (p.eigen) {
    const takt = document.createElement("select");
    takt.setAttribute("aria-label", "Wiederholung");
    takt.innerHTML = ekTakte(p.eigen.alle);
    takt.addEventListener("change", () => { p.eigen.alle = Number(takt.value); saveEinkauf(); zeichne(); });
    reihe.appendChild(takt);
    reihe.appendChild(ekKnopf("linkbtn", "Löschen", () => {
      einkauf.eigene = einkauf.eigene.filter(e => e !== p.eigen);
      delete einkauf.haben[p.key];
      saveEinkauf(); zeichne();
    }));
  } else {
    reihe.appendChild(ekKnopf("linkbtn ek-vorrat", p.vorrat ? "Diesmal nicht" : "Habe ich immer da", () => {
      if (p.vorrat) delete einkauf.nachkauf[p.key];
      else { einkauf.vorrat[p.key] = true; einkauf.geprueft[p.key] = heuteIso(); einkauf.reicht[p.key] = true; }
      ekOffen = null; saveEinkauf(); zeichne();
    }));
  }
  d.appendChild(reihe);
  return d;
}

function ekTakte(gewaehlt) {
  return [[0, "Einmalig"], [7, "Jede Woche"], [14, "Alle 2 Wochen"], [28, "Alle 4 Wochen"]]
    .map(([t, name]) => `<option value="${t}"${t === gewaehlt ? " selected" : ""}>${name}</option>`).join("");
}

function einkaufZeichnen(wrap, zeichne) {
  const posten = einkaufsPosten();
  const liste = posten.filter(p => p.zustand === "fehlt" || p.zustand === "da");
  const fehlt = posten.filter(p => p.zustand === "fehlt");
  const drin = posten.filter(p => p.zustand === "drin");
  const vorrat = posten.filter(p => p.zustand === "vorrat");
  const aktiv = liste.length + drin.length > 0;
  const geleert = !!einkauf.davor && einkauf.davor.art === "leeren";
  const abgehakt = liste.length - fehlt.length;
  const sichtbar = einkauf.ausblenden ? fehlt : liste;
  const fragen = aktiv ? vorratFragen(posten) : [];
  const auf = p => { einkauf.nachkauf[p.key] = true; saveEinkauf(); zeichne(); };
  const nimmWeg = (welche, text) => { ekOffen = null; einkaufWeg(welche); ekMeldung = text; zeichne(); };
  const zurueck = () => { einkaufZurueck(); zeichne(); };

  // Kopf: wie weit bin ich, und die zwei Handgriffe zum Aufräumen.
  const kopf = document.createElement("div");
  kopf.className = "ek-oben";
  const stand = fehlt.length ? `<strong>${fehlt.length}</strong> offen${abgehakt ? `, ${abgehakt} schon da` : ""}`
    : drin.length ? "Alles übergeben" : liste.length ? "Alles schon da"
    : geleert || posten.length ? "Die Liste ist leer. Was du neu planst, kommt von selbst dazu."
    : "Noch nichts geplant. Sobald Gerichte in der Woche stehen, sammelt die App hier alle Zutaten.";
  kopf.innerHTML = `<h2>Einkauf</h2><p class="ek-stand">${stand}</p>`;
  kopf.appendChild(ekKnopf("btn secondary klein ek-laden", "Mein Laden", () => { ekLaden = true; ekAbtOffen = null; zeichne(); seiteNachOben(); }));
  if (liste.length) {
    const balken = document.createElement("div");
    balken.className = "ek-balken";
    balken.setAttribute("aria-hidden", "true");
    balken.innerHTML = `<span style="width:${Math.round(abgehakt / liste.length * 100)}%"></span>`;
    kopf.appendChild(balken);
  }
  wrap.appendChild(kopf);

  const bisTage = einkaufBisTage();
  if (bisTage.length) {
    const wahl = document.createElement("label");
    wahl.className = "ek-bis";
    const bis = einkaufBis();
    wahl.innerHTML = `<span>Einkaufen</span><select>
      <option value="">für alles Geplante</option>
      ${bisTage.map(t => `<option value="${t}"${t === bis ? " selected" : ""}>${t === heuteIso() ? "nur für heute" : `bis ${escapeHtml(tagLabel(t))}`}</option>`).join("")}
    </select>`;
    wahl.querySelector("select").addEventListener("change", e => {
      einkauf.bis = e.target.value || null;
      ekOffen = null;
      saveEinkauf();
      zeichne();
    });
    wrap.appendChild(wahl);
    if (bis) {
      const spaeter = document.createElement("p");
      spaeter.className = "small-note ek-spaeter";
      spaeter.textContent = "Was erst danach dran ist, wartet auf den nächsten Einkauf.";
      wrap.appendChild(spaeter);
    }
  }

  const werkzeug = document.createElement("div");
  werkzeug.className = "ek-werkzeug";
  if (abgehakt) {
    werkzeug.appendChild(ekKnopf("linkbtn ek-ausblenden", `Abgehaktes ${einkauf.ausblenden ? "anzeigen" : "ausblenden"} (${abgehakt})`, () => {
      einkauf.ausblenden = !einkauf.ausblenden; saveEinkauf(); zeichne();
    }));
  }
  if (!aktiv && geleert) werkzeug.appendChild(ekKnopf("linkbtn ek-doch", "Leeren rückgängig", zurueck));
  if (!aktiv && einkaufPlanbar()) werkzeug.appendChild(ekKnopf("linkbtn ek-alles", "Alles aus der Planung nochmal", () => { einkaufAllesNeu(); zeichne(); }));
  if (werkzeug.children.length) wrap.appendChild(werkzeug);

  if (fragen.length) {
    const box = document.createElement("div");
    box.className = "ek-fragen";
    box.innerHTML = `<h3 class="label">Reicht das noch?</h3>`;
    fragen.forEach(p => {
      const z = document.createElement("div");
      z.className = "ek-frage";
      z.dataset.key = p.key;
      z.innerHTML = `<span>${escapeHtml(p.name)}${p.viel ? `<small>Diese Woche ca. ${einkaufRunden(p.gramm, "g")} g</small>` : ""}</span>`;
      z.appendChild(ekKnopf("btn secondary klein ek-reicht", "Reicht", () => {
        einkauf.geprueft[p.key] = heuteIso(); einkauf.reicht[p.key] = true;
        saveEinkauf(); zeichne();
      }));
      z.appendChild(ekKnopf("btn secondary klein ek-auf", "Kaufen", () => auf(p)));
      box.appendChild(z);
    });
    wrap.appendChild(box);
  }

  // Eigenes dazu: Klopapier, Milch, was in keinem Rezept steht. Die Wiederholung
  // erscheint erst, wenn etwas im Feld steht.
  const neu = document.createElement("form");
  neu.className = "ek-neu";
  neu.innerHTML = `<input type="text" placeholder="Noch was dazu, z. B. Milch" aria-label="Eigener Posten" enterkeyhint="done">
    <button type="submit" class="btn primary" aria-label="Dazu">+</button><select aria-label="Wiederholung">${ekTakte(0)}</select>`;
  neu.querySelector("input").addEventListener("input", e => neu.classList.toggle("tippt", !!e.target.value.trim()));
  neu.addEventListener("submit", e => {
    e.preventDefault();
    const text = neu.querySelector("input").value.replace(/\s+/g, " ").trim();
    if (!text) return;
    einkauf.eigene.push({ id: Date.now().toString(36), text, abt: null, alle: Number(neu.querySelector("select").value), zuletzt: null });
    saveEinkauf(); zeichne();
    wrap.querySelector(".ek-neu input").focus({ preventScroll: true });
  });
  wrap.appendChild(neu);

  einkauf.abteilungen.forEach(a => {
    const hier = sichtbar.filter(p => p.abt === a.id);
    if (!hier.length) return;
    const karte = document.createElement("section");
    karte.className = "ek-karte";
    karte.innerHTML = `<h3>${escapeHtml(a.name)}</h3>`;
    hier.forEach(p => karte.appendChild(ekWischbar(ekZeile(p, zeichne), "Weg", () => nimmWeg([p], `${p.name} ist runter von der Liste`))));
    wrap.appendChild(karte);
  });
  if (sichtbar.length) {
    const tipp = document.createElement("p");
    tipp.className = "small-note ek-tipp";
    tipp.textContent = "Antippen: hab ich. Nach links wischen: brauch ich nicht.";
    wrap.appendChild(tipp);
  }

  if (drin.length) {
    const k = ekKlappe("drin", `In den Erinnerungen (${drin.length})`);
    k.classList.add("ek-drin");
    const inhalt = k.querySelector(".klapp-inhalt");
    inhalt.innerHTML = `<ul>${drin.map(p => `<li>${escapeHtml(einkauf.gesendet[p.key].text)}${fuerHtml(p)}</li>`).join("")}</ul>`;
    const reihe = document.createElement("div");
    reihe.className = "ek-reihe";
    const leeren = () => nimmWeg(drin, "Übergebenes ist weggeräumt");
    reihe.appendChild(ekKnopf("btn secondary klein ek-drin-leeren", "Leeren", leeren));
    reihe.appendChild(ekKnopf("linkbtn ek-zurueck", "Hat nicht geklappt, zurück auf die Liste", zurueck));
    inhalt.appendChild(reihe);
    if (ekKlappen.drin === undefined) ekKlappen.drin = true;
    k.open = ekKlappen.drin;
    const h = ekWischbar(k, "Leeren", leeren);
    h.classList.add("ek-wisch-karte");
    wrap.appendChild(h);
  }

  if (vorrat.length) {
    const k = ekKlappe("vorrat", `Grundvorrat, bleibt draußen (${vorrat.length})`);
    const inhalt = k.querySelector(".klapp-inhalt");
    inhalt.innerHTML = `<p class="small-note" style="margin-top:0">Brauchst du diese Woche, hast du aber vermutlich da. Etwa alle vier Wochen fragt die App nach, ob es noch reicht.</p>`;
    vorrat.forEach(p => {
      const z = document.createElement("div");
      z.className = "ek-vorratzeile";
      z.dataset.key = p.key;
      z.innerHTML = `<span>${escapeHtml(p.name)}</span>`;
      z.appendChild(ekKnopf("linkbtn ek-auf", "Ist leer", () => auf(p)));
      z.appendChild(ekKnopf("linkbtn ek-nichtimmer", "Kein Vorrat", () => { einkauf.vorrat[p.key] = false; saveEinkauf(); zeichne(); }));
      inhalt.appendChild(z);
    });
    wrap.appendChild(k);
  }

  const wieder = einkauf.eigene.filter(e => e.alle && !posten.some(p => p.eigen === e));
  if (wieder.length) {
    const k = ekKlappe("wieder", `Kommt wieder (${wieder.length})`);
    const inhalt = k.querySelector(".klapp-inhalt");
    wieder.forEach(e => {
      const z = document.createElement("div");
      z.className = "ek-vorratzeile";
      z.innerHTML = `<span>${escapeHtml(e.text)}<small>wieder ab ${escapeHtml(tagLabel(isoVon(plusTage(new Date(e.zuletzt + "T12:00:00"), e.alle - 2))))}</small></span>`;
      z.appendChild(ekKnopf("linkbtn", "Jetzt schon", () => { e.zuletzt = null; saveEinkauf(); zeichne(); }));
      z.appendChild(ekKnopf("linkbtn", "Löschen", () => { einkauf.eigene = einkauf.eigene.filter(x => x !== e); saveEinkauf(); zeichne(); }));
      inhalt.appendChild(z);
    });
    wrap.appendChild(k);
  }

  // Ganz unten, damit man oben nicht aus Versehen drankommt.
  if (aktiv) wrap.appendChild(ekKnopf("linkbtn ek-leeren", "Liste leeren", () => { ekOffen = null; einkaufLeeren(); zeichne(); }));

  // Unten festgehalten: der eine Knopf, und darüber kurz das Rückgängig.
  const fuss = document.createElement("div");
  fuss.className = "ek-fuss";
  if (ekMeldung && geleert) {
    const m = document.createElement("div");
    m.className = "ek-meldung";
    m.setAttribute("role", "status");
    m.innerHTML = `<span>${escapeHtml(ekMeldung)}</span>`;
    m.appendChild(ekKnopf("linkbtn", "Rückgängig", zurueck));
    fuss.appendChild(m);
  }
  ekMeldung = null;
  if (fehlt.length) {
    fuss.appendChild(ekKnopf("btn primary full ek-senden", `${fehlt.length} Posten an Erinnerungen`,
      () => { ekOffen = null; anErinnerungenGeben(fehlt); zeichne(); }));
  }
  if (fuss.children.length) wrap.appendChild(fuss);
}

// ---------- MEIN LADEN ----------

// Abteilungen benennen, beschreiben, sortieren, dazu die Einrichtung des Kurzbefehls.
function ladenZeichnen(wrap, zeichne) {
  const kopf = document.createElement("div");
  kopf.className = "ek-oben";
  kopf.innerHTML = `<h2>Mein Laden</h2>`;
  kopf.appendChild(ekKnopf("btn secondary klein ek-fertig", "Fertig", () => { ekLaden = false; zeichne(); seiteNachOben(); }));
  wrap.appendChild(kopf);
  const text = document.createElement("p");
  text.className = "small-note";
  text.textContent = "Am Griff in deine Reihenfolge ziehen. Antippen, um eine Abteilung umzubenennen und zu beschreiben, was dort liegt.";
  wrap.appendChild(text);

  const karte = document.createElement("section");
  karte.className = "ek-karte ek-abteilungen";
  einkauf.abteilungen.forEach(a => karte.appendChild(abteilungZeile(a, karte, zeichne)));
  wrap.appendChild(karte);

  wrap.appendChild(ekKnopf("btn secondary full ek-abt-neu", "Neue Abteilung", () => {
    const a = { id: "a" + Date.now().toString(36), name: "Neue Abteilung", worte: "" };
    const i = einkauf.abteilungen.findIndex(x => x.id === "sonst");
    einkauf.abteilungen.splice(i, 0, a);
    ekAbtOffen = a.id;
    saveEinkauf(); zeichne();
    const feld = wrap.querySelector(".ek-abt.offen input");
    if (feld) { feld.focus(); feld.select(); }
  }));
  wrap.appendChild(ekKnopf("linkbtn ek-standard", "Alles auf Standard zurücksetzen", () => {
    if (!confirm("Eigene Abteilungen, Beschreibungen und Reihenfolge verwerfen?")) return;
    einkauf.abteilungen = abteilungenSauber();
    einkauf.abt = {};
    ekAbtOffen = null;
    saveEinkauf(); zeichne();
  }));

  const hilfe = ekKlappe("hilfe", "Kurzbefehl und Kopieren");
  const hi = hilfe.querySelector(".klapp-inhalt");
  hi.innerHTML = `
    <p class="small-note" style="margin-top:0">Einmalig auf dem iPhone, in der App Kurzbefehle (Shortcuts). Die Namen der Aktionen können je nach iOS-Version leicht abweichen.</p>
    <ol class="small-note" style="padding-left:20px;margin:0 0 14px">
      <li>Neuer Kurzbefehl, Name genau: <strong>${escapeHtml(SHORTCUT_EINKAUF)}</strong></li>
      <li>"Text teilen" (Split Text), Eingabe: Kurzbefehl-Eingabe, Trennzeichen: Neue Zeilen.</li>
      <li>"Mit jedem wiederholen" (Repeat with Each), Eingabe: das Ergebnis davon. Alles Weitere kommt in die Wiederholung.</li>
      <li>"Text teilen", Eingabe: Wiederholungsobjekt, Trennzeichen: Eigenes, und zwar <strong>|</strong> (senkrechter Strich).</li>
      <li>"Objekt aus Liste abrufen" (Get Item from List): Erstes Objekt aus dem geteilten Text.</li>
      <li>Noch einmal "Objekt aus Liste abrufen": Letztes Objekt aus demselben geteilten Text.</li>
      <li>"Neue Erinnerung hinzufügen" (Add New Reminder), Text: das erste Objekt, Liste: eure Einkaufsliste. Aufklappen und bei Notizen das letzte Objekt einsetzen.</li>
    </ol>
    <p class="small-note">Wer den Kurzbefehl schon hat: Schritt 4 bis 6 vor die Erinnerung setzen und Text und Notizen austauschen. Ohne das steht alles in einer Zeile.</p>`;
  const kopieren = ekKnopf("btn secondary full", "Liste als Text kopieren", () => copyToClipboard(einkaufsText(), kopieren, "Liste als Text kopieren"));
  hi.appendChild(kopieren);
  wrap.appendChild(hilfe);
}

// Was laut Verzeichnis und Beschreibungen gerade in einer Abteilung liegt.
function abteilungInhalt(id) {
  return ARTIKEL.filter(z => abteilungFuer(z[0], z[1], z[2], einkauf.abt[z[0]]) === id).map(z => z[1]);
}

function abteilungZeile(a, karte, zeichne) {
  const offen = ekAbtOffen === a.id;
  const z = document.createElement("div");
  z.className = "ek-abt" + (offen ? " offen" : "");
  z.dataset.id = a.id;
  const kurz = () => a.worte.trim() || abteilungInhalt(a.id).slice(0, 4).join(", ") || "Noch nichts beschrieben";
  z.innerHTML = `<div class="ek-abt-kopf">
      <button type="button" class="ek-griff" aria-label="${escapeHtml(a.name)} verschieben, auch mit Pfeiltasten"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h14M5 12h14M5 16h14"/></svg></button>
      <button type="button" class="ek-abt-name" aria-expanded="${offen}"><strong>${escapeHtml(a.name)}</strong><small>${escapeHtml(kurz())}</small></button>
    </div>`;
  z.querySelector(".ek-abt-name").addEventListener("click", () => { ekAbtOffen = offen ? null : a.id; zeichne(); });
  abteilungZiehen(z, karte, zeichne);
  if (!offen) return z;

  const d = document.createElement("div");
  d.className = "ek-abt-detail";
  d.innerHTML = `<label>Name<input type="text" value="${escapeHtml(a.name)}" autocomplete="off"></label>
    <label>Was liegt hier?<textarea rows="2" placeholder="Zum Beispiel Tofu, Käse, Hummus">${escapeHtml(a.worte)}</textarea></label>
    <p class="small-note ek-abt-inhalt"></p>`;
  const inhalt = () => {
    const alle = abteilungInhalt(a.id);
    d.querySelector(".ek-abt-inhalt").textContent = alle.length
      ? `Landet hier: ${alle.slice(0, 14).join(", ")}${alle.length > 14 ? ` und ${alle.length - 14} weitere` : ""}`
      : "Schreib mit Komma getrennt auf, was hier liegt. Die App sortiert es dann hierher.";
    z.querySelector(".ek-abt-name small").textContent = kurz();
  };
  inhalt();
  d.querySelector("input").addEventListener("input", e => {
    const name = e.target.value.trim();
    if (!name) return;                       // leer gilt nicht, der alte Name bleibt
    a.name = name;
    z.querySelector(".ek-abt-name strong").textContent = name;
    saveEinkauf();
  });
  d.querySelector("textarea").addEventListener("input", e => { a.worte = e.target.value; saveEinkauf(); inhalt(); });
  const reihe = document.createElement("div");
  reihe.className = "ek-reihe";
  reihe.appendChild(ekKnopf("btn secondary klein", "Fertig", () => { ekAbtOffen = null; zeichne(); }));
  if (a.id !== "sonst") {
    reihe.appendChild(ekKnopf("linkbtn ek-abt-weg", "Abteilung löschen", () => {
      if (!confirm(`"${a.name}" löschen? Was dort liegt, wandert zurück an seinen üblichen Platz oder nach ${einkauf.abteilungen.find(x => x.id === "sonst").name}.`)) return;
      einkauf.abteilungen = einkauf.abteilungen.filter(x => x !== a);
      ekAbtOffen = null;
      saveEinkauf(); zeichne();
    }));
  }
  d.appendChild(reihe);
  z.appendChild(d);
  return z;
}

// Ziehen am Griff. Verschoben werden die Nachbarn, die gezogene Zeile bleibt im
// Dokument, sonst verliert der Finger sie.
function abteilungZiehen(z, karte, zeichne) {
  const griff = z.querySelector(".ek-griff");
  let versatz = null;
  const sichern = () => {
    const ids = [...karte.children].map(x => x.dataset.id);
    einkauf.abteilungen.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    saveEinkauf();
  };
  griff.addEventListener("pointerdown", e => {
    if (e.pointerType === "mouse" && e.button) return;
    e.preventDefault();
    griff.setPointerCapture(e.pointerId);
    versatz = e.clientY - z.getBoundingClientRect().top;
    z.classList.add("zieht");
  });
  griff.addEventListener("pointermove", e => {
    if (versatz === null) return;
    const rand = 110;
    if (e.clientY < rand) document.scrollingElement.scrollTop -= 8;
    else if (e.clientY > window.innerHeight - rand) document.scrollingElement.scrollTop += 8;
    z.style.transform = "";
    const hoehe = z.offsetHeight;
    const oben = e.clientY - versatz;
    let n;
    while ((n = z.previousElementSibling) && oben < n.getBoundingClientRect().top + n.offsetHeight / 2) z.after(n);
    while ((n = z.nextElementSibling) && oben + hoehe > n.getBoundingClientRect().top + n.offsetHeight / 2) z.before(n);
    z.style.transform = `translateY(${oben - z.getBoundingClientRect().top}px)`;
  });
  const ende = () => {
    if (versatz === null) return;
    versatz = null;
    z.classList.remove("zieht");
    z.style.transform = "";
    sichern();
  };
  griff.addEventListener("pointerup", ende);
  griff.addEventListener("pointercancel", ende);
  griff.addEventListener("keydown", e => {
    const n = e.key === "ArrowUp" ? z.previousElementSibling : e.key === "ArrowDown" ? z.nextElementSibling : null;
    if (!n) return;
    e.preventDefault();
    if (e.key === "ArrowUp") z.after(n); else z.before(n);
    sichern();
    griff.focus();
  });
}
