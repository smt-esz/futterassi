// Einkaufsliste: sammelt die Zutaten der Woche, fasst sie zu Artikeln zusammen
// (Verzeichnis in zutaten.js), sortiert nach Abteilungen und übergibt den Rest
// per Kurzbefehl an die Erinnerungen. Wird vor app.js geladen, nutzt dessen
// Helfer aber erst beim Aufruf.

const VORRAT_TAGE = 28;        // so oft fragt die App bei Grundvorrat nach
const VORRAT_FRAGEN = 4;       // höchstens so viele Nachfragen auf einmal

let ekOffen = null;            // Schlüssel der aufgeklappten Zeile
const ekKlappen = {};          // welche Klappen offen sind

// ---------- ZUSTAND ----------

// Gilt für eine Planung und wird mit ihr geleert:
//   haben     Schlüssel: Menge, die beim Abhaken gebraucht wurde (oder true)
//   menge     Schlüssel: { n, bedarf }, von Hand geänderte Menge
//   gesendet  Schlüssel: { text, n }, steht schon in den Erinnerungen,
//             oder mit weg: true, beim Leeren von der Liste genommen
//   nachkauf  Schlüssel: true, Grundvorrat, der diesmal auf die Liste soll
//   reicht    Schlüssel: true, große Menge Grundvorrat ist geprüft
//   davor     Stand vor der letzten Übergabe oder dem Leeren, zum Zurückholen
// Bleibt dauerhaft:
//   vorrat    Schlüssel: true oder false, nur Abweichungen vom Verzeichnis
//   geprueft  Schlüssel: Datum, an dem der Vorrat zuletzt gereicht hat
//   gekauft   Schlüssel: Datum der letzten Übergabe
//   abt       Schlüssel: Abteilung, wenn von Hand verschoben
//   ausblenden  true, wenn Abgehaktes nicht angezeigt wird
//   ordnung   Abteilungen in der Reihenfolge des eigenen Ladens
//   eigene    [{ id, text, abt, alle, zuletzt }], alle = Tage, 0 = einmalig
function einkaufSauber(raw) {
  const x = raw && typeof raw === "object" ? raw : {};
  const obj = k => x[k] && typeof x[k] === "object" && !Array.isArray(x[k]) ? x[k] : {};
  const ids = ABTEILUNGEN.map(a => a[0]);
  const e = { v: 2 };
  ["haben", "menge", "gesendet", "nachkauf", "reicht", "vorrat", "geprueft", "gekauft", "abt"].forEach(k => { e[k] = Object.assign({}, obj(k)); });
  e.ausblenden = x.ausblenden === true;
  e.davor = x.davor && typeof x.davor === "object" ? x.davor : null;
  const ordnung = (Array.isArray(x.ordnung) ? x.ordnung : []).filter((id, i, alle) => ids.includes(id) && alle.indexOf(id) === i);
  e.ordnung = ordnung.concat(ids.filter(id => !ordnung.includes(id)));
  e.eigene = (Array.isArray(x.eigene) ? x.eigene : []).filter(p => p && p.id && p.text).map(p => ({
    id: String(p.id), text: String(p.text), abt: ids.includes(p.abt) ? p.abt : "sonst",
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
  einkauf.davor = null;
  saveEinkauf();
}

// Dauerhaftes für die Profildatei, und zurück. Einlesen ergänzt nur.
function einkaufFuersProfil() {
  return {
    vorrat: Object.keys(einkauf.vorrat).filter(k => einkauf.vorrat[k]),
    vorrat_nicht: Object.keys(einkauf.vorrat).filter(k => !einkauf.vorrat[k]),
    laden: { ordnung: einkauf.ordnung, abt: einkauf.abt, eigene: einkauf.eigene.filter(p => p.alle) }
  };
}

function einkaufAusProfil(daten) {
  textListe(daten.vorrat).forEach(k => { einkauf.vorrat[artikelSchluessel(k)] = true; });
  textListe(daten.vorrat_nicht).forEach(k => { einkauf.vorrat[artikelSchluessel(k)] = false; });
  const laden = daten.laden && typeof daten.laden === "object" ? daten.laden : {};
  const da = einkauf.eigene.map(p => p.text.toLowerCase());
  einkauf = einkaufSauber(Object.assign({}, einkauf, {
    ordnung: Array.isArray(laden.ordnung) ? laden.ordnung : einkauf.ordnung,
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
function einkaufSammeln() {
  const artikel = new Map();
  const nimm = (name, z, faktor, quelle) => {
    if (KEIN_EINKAUF.test(einkaufNorm(name))) return;
    const a = artikelFinden(name) || { key: artikelSchluessel(name), name: einkaufName(name), abt: "sonst", unbekannt: true };
    if (!a.name) return;
    if (!artikel.has(a.key)) artikel.set(a.key, { a, summe: {}, quellen: new Set() });
    const p = artikel.get(a.key);
    p.quellen.add(quelle);
    if (z.menge == null || isNaN(Number(z.menge))) return;
    const einheit = z.einheit || "Stück";
    p.summe[einheit] = (p.summe[einheit] || 0) + Number(z.menge) * faktor;
  };
  const addiere = (r, faktor) => (r.zutaten || []).forEach(z => {
    if (!z || !z.name) return;
    const namen = z.menge == null ? einkaufTeile(z.name) : [z.name];
    namen.forEach(n => nimm(n, z, faktor, r.name));
  });

  alleSlots().forEach(({ slot }) => {
    if (slot.art !== "rezept") return;
    const r = slotAnsicht(slot);
    if (r) addiere(r, slotPortionen(slot) / ergiebigkeit(r));
    slotBeilagen(slot).forEach(b => {
      const x = rezeptMitId(b.id);
      if (x) addiere(x, b.portionen / ergiebigkeit(x));
    });
  });
  return [...artikel.values()].map(einkaufPosten);
}

// Aus den Summen je Einheit wird eine Menge, die man im Laden greifen kann.
function einkaufPosten({ a, summe, quellen }) {
  const p = { key: a.key, name: a.name, abt: einkauf.abt[a.key] || a.abt, quellen: [...quellen], einheit: "", n: null, zusatz: "", rest: "" };
  const vorrat = einkauf.vorrat[a.key];
  p.vorrat = vorrat === undefined ? !!a.vorrat : vorrat;
  p.unbekannt = !!a.unbekannt;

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
      posten.push({ key, name: e.text, abt: e.abt, quellen: [], einheit: "", n: null, zusatz: "", rest: "", eigen: e });
    }
  });

  posten.forEach(p => {
    p.bedarf = p.n;
    p.einheitPlan = p.einheit;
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
    const hand = einkauf.menge[p.key];
    p.gerechnet = p.n;
    if (hand && hand.bedarf === p.n) {
      p.vonHand = true;
      p.n = hand.n;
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
  });

  const rang = id => einkauf.ordnung.indexOf(id);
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
  return !p.dazu && !p.eigen && !p.vorrat && tage > 0 && tage <= (ABTEILUNG_HALTBAR[p.abt] || 0) ? einkauf.gekauft[p.key] : null;
}

// Text zum Kopieren, falls der Kurzbefehl einmal nicht zur Hand ist.
function einkaufsText() {
  const tage = plan.tage.map(t => t.datum).sort();
  const kopf = tage.length ? `Einkaufsliste ${tagLabel(tage[0])} bis ${tagLabel(tage[tage.length - 1])}` : "Einkaufsliste";
  return [kopf + ", bitte in die Erinnerungen-Liste übernehmen:"].concat(einkaufFehlt().map(p => `- ${p.text}`)).join("\n");
}

// Eine Zeile je Posten, ohne Kopf und Aufzählungszeichen. Der Kurzbefehl macht
// aus jeder Zeile eine Erinnerung, die Reihenfolge ist die der Abteilungen.
function anErinnerungenGeben(posten) {
  const text = posten.map(p => p.text.replace(/\s+/g, " ")).join("\n");
  einkaufMerken("senden");
  const heute = heuteIso();
  posten.forEach(p => {
    // Gemerkt wird der gedeckte Bedarf, nicht die von Hand gewählte Menge.
    // Sonst käme ein bewusst gekürzter Posten gleich wieder.
    einkauf.gesendet[p.key] = { text: p.dazu && !p.nachLeeren ? `${p.dazu}, ${p.text}` : p.text, n: p.bedarf, einheit: p.einheit };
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
  const davor = einkauf.davor;
  const d = { art, davor: art === "leeren" && davor && davor.art === "senden" ? davor : null };
  MERKEN.concat("eigene").forEach(k => { d[k] = JSON.parse(JSON.stringify(einkauf[k])); });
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
    einkauf.davor = d.davor || null;
  }
  saveEinkauf();
}

// Nimmt alles von der Liste, auch Abgehaktes und schon Übergebenes. Die Planung
// bleibt, und was danach neu geplant wird, kommt wieder dazu.
function einkaufLeeren() {
  const posten = einkaufsPosten().filter(p => p.zustand !== "vorrat" && p.zustand !== "weg");
  einkaufMerken("leeren");
  posten.forEach(p => {
    delete einkauf.gesendet[p.key];
    if (p.eigen) {
      if (p.eigen.alle) p.eigen.zuletzt = heuteIso();
      else einkauf.eigene = einkauf.eigene.filter(e => e !== p.eigen);
    } else if (p.vorrat) {
      einkauf.reicht[p.key] = true;
    } else {
      einkauf.gesendet[p.key] = { text: p.text, n: p.bedarf, einheit: p.einheitPlan, quellen: p.quellen, weg: true };
    }
  });
  ["haben", "menge", "nachkauf"].forEach(k => { einkauf[k] = {}; });
  saveEinkauf();
}

function mengeAendern(p, n) {
  if (n <= 0) {
    // Auf null gedreht heißt: ist alles da.
    delete einkauf.menge[p.key];
    einkauf.haben[p.key] = p.bedarf == null ? true : p.bedarf;
  } else if (n === p.gerechnet) {
    delete einkauf.menge[p.key];
  } else {
    einkauf.menge[p.key] = { n, bedarf: p.gerechnet };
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
  const zeichne = () => { wrap.innerHTML = ""; einkaufZeichnen(wrap, zeichne); };
  zeichne();
  return wrap;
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
  return einkauf.ordnung.map(id => {
    const name = ABTEILUNGEN.find(a => a[0] === id)[1];
    return `<option value="${id}"${id === gewaehlt ? " selected" : ""}>${escapeHtml(name)}</option>`;
  }).join("");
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
  const menge = p.mengeText || (p.eigen ? "" : "–");
  z.innerHTML = `
    <div class="ek-kopf">
      <button type="button" class="ek-haken" aria-pressed="${da}">
        <span class="ek-box" aria-hidden="true">${da ? "✓" : ""}</span>
        <span class="ek-text">${escapeHtml(p.name)}${hinweis ? `<small>${escapeHtml(hinweis)}</small>` : ""}</span>
      </button>
      <button type="button" class="ek-menge${p.vonHand ? " hand" : ""}" aria-expanded="${offen}" aria-label="${escapeHtml(p.name)}, ${escapeHtml(p.mengeText || "ohne Menge")}, ändern">
        ${menge ? `<span>${escapeHtml(menge)}</span>` : "<span>…</span>"}${p.zusatz ? `<small>${escapeHtml(p.zusatz)}</small>` : ""}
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
    const einheit = p.n == null ? "Stück" : einkaufEinheit(p, p.n);
    const st = document.createElement("div");
    st.className = "ek-stepper";
    st.innerHTML = `<button type="button" aria-label="weniger">−</button>
      <label><input type="text" inputmode="decimal" value="${einkaufZahl(n)}" aria-label="Menge"><span>${escapeHtml(einheit)}</span></label>
      <button type="button" aria-label="mehr">+</button>`;
    const [weniger, mehr] = st.querySelectorAll("button");
    const setze = wert => {
      mengeAendern(p, wert);
      if (wert <= 0) ekOffen = null;
      zeichne();
    };
    weniger.addEventListener("click", () => setze(n - s <= 0 ? 0 : Math.ceil(n / s - 1.001) * s || s));
    mehr.addEventListener("click", () => setze(Math.floor(n / s + 1.001) * s));
    st.querySelector("input").addEventListener("change", e => {
      const wert = parseFloat(e.target.value.replace(",", "."));
      if (isNaN(wert) || wert < 0) zeichne(); else setze(wert);
    });
    d.appendChild(st);
  }
  if (p.vonHand) {
    d.appendChild(ekKnopf("linkbtn ek-reset", p.gerechnet == null ? "Menge weglassen" : `Zurück auf ${einkaufMengeText(p, p.gerechnet)}`, () => {
      delete einkauf.menge[p.key]; saveEinkauf(); zeichne();
    }));
  }
  if (p.quellen.length) {
    const q = document.createElement("p");
    q.className = "small-note";
    q.textContent = "Für " + p.quellen.join(", ");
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
  const geleert = posten.some(p => p.zustand === "weg") || (einkauf.davor && einkauf.davor.art === "leeren");
  const abgehakt = liste.length - fehlt.length;
  const sichtbar = einkauf.ausblenden ? fehlt : liste;
  const fragen = aktiv ? vorratFragen(posten) : [];
  const auf = p => { einkauf.nachkauf[p.key] = true; saveEinkauf(); zeichne(); };

  const kopf = document.createElement("div");
  kopf.innerHTML = `<h2>Einkauf</h2><p class="small-note">${!aktiv && geleert
    ? "Die Liste ist leer. Was du neu planst, kommt von selbst dazu."
    : posten.length
    ? "Hak ab, was du schon hast. Der Rest geht in die Erinnerungen. Auf die Menge tippen, um sie zu ändern."
    : "Noch nichts geplant. Sobald Gerichte in der Woche stehen, sammelt die App hier alle Zutaten."}</p>`;
  wrap.appendChild(kopf);

  const werkzeug = document.createElement("div");
  werkzeug.className = "ek-werkzeug";
  if (abgehakt) {
    werkzeug.appendChild(ekKnopf("linkbtn ek-ausblenden", `Abgehaktes ${einkauf.ausblenden ? "anzeigen" : "ausblenden"} (${abgehakt})`, () => {
      einkauf.ausblenden = !einkauf.ausblenden; saveEinkauf(); zeichne();
    }));
  }
  if (einkauf.davor && einkauf.davor.art === "leeren") {
    werkzeug.appendChild(ekKnopf("linkbtn ek-doch", "Leeren rückgängig", () => { einkaufZurueck(); zeichne(); }));
  }
  if (aktiv) werkzeug.appendChild(ekKnopf("linkbtn ek-leeren", "Liste leeren", () => { ekOffen = null; einkaufLeeren(); zeichne(); }));
  if (werkzeug.children.length) wrap.appendChild(werkzeug);

  if (fragen.length) {
    const box = document.createElement("div");
    box.className = "ek-fragen";
    box.innerHTML = `<span class="label">Reicht das noch?</span>`;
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

  einkauf.ordnung.forEach(id => {
    const hier = sichtbar.filter(p => p.abt === id);
    if (!hier.length) return;
    const l = document.createElement("h3");
    l.className = "label ek-titel";
    l.textContent = ABTEILUNGEN.find(a => a[0] === id)[1];
    wrap.appendChild(l);
    hier.forEach(p => wrap.appendChild(ekZeile(p, zeichne)));
  });

  // Eigenes dazu: Klopapier, Milch, was in keinem Rezept steht.
  const neu = document.createElement("form");
  neu.className = "ek-neu";
  neu.innerHTML = `<input type="text" placeholder="Noch was? Zum Beispiel Milch" aria-label="Eigener Posten" enterkeyhint="done">
    <select aria-label="Wiederholung">${ekTakte(0)}</select><button type="submit" class="btn secondary klein">Dazu</button>`;
  neu.addEventListener("submit", e => {
    e.preventDefault();
    const text = neu.querySelector("input").value.replace(/\s+/g, " ").trim();
    if (!text) return;
    const a = artikelFinden(text.replace(/^[\d.,]+\s*(g|kg|ml|l|x)?\s+/i, ""));
    einkauf.eigene.push({ id: Date.now().toString(36), text, abt: a ? a.abt : "sonst", alle: Number(neu.querySelector("select").value), zuletzt: null });
    saveEinkauf(); zeichne();
    wrap.querySelector(".ek-neu input").focus({ preventScroll: true });
  });
  wrap.appendChild(neu);

  if (aktiv) {
    const fuss = document.createElement("div");
    fuss.className = "ek-fuss";
    const los = ekKnopf("btn primary full ek-senden", fehlt.length ? `${fehlt.length} Posten an Erinnerungen` : "Alles da oder übergeben",
      () => { ekOffen = null; anErinnerungenGeben(fehlt); zeichne(); });
    los.disabled = !fehlt.length;
    fuss.appendChild(los);
    wrap.appendChild(fuss);
  }

  if (drin.length) {
    const k = ekKlappe("drin", `Steht in den Erinnerungen (${drin.length})`);
    const inhalt = k.querySelector(".klapp-inhalt");
    inhalt.innerHTML = `<p class="small-note" style="margin-top:0">${drin.map(p => escapeHtml(einkauf.gesendet[p.key].text)).join("<br>")}</p>`;
    inhalt.appendChild(ekKnopf("linkbtn ek-zurueck", "Hat nicht geklappt, zurück auf die Liste", () => { einkaufZurueck(); zeichne(); }));
    ekKlappen.drin = ekKlappen.drin === undefined ? true : ekKlappen.drin;
    k.open = ekKlappen.drin;
    wrap.appendChild(k);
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

  const laden = ekKlappe("laden", "Reihenfolge im Laden");
  const li = laden.querySelector(".klapp-inhalt");
  li.innerHTML = `<p class="small-note" style="margin-top:0">So, wie du durch den Laden gehst. In dieser Reihenfolge gehen die Posten auch an die Erinnerungen.</p>`;
  einkauf.ordnung.forEach((id, i) => {
    const z = document.createElement("div");
    z.className = "ek-vorratzeile";
    const name = ABTEILUNGEN.find(a => a[0] === id)[1];
    z.innerHTML = `<span>${escapeHtml(name)}</span>`;
    const schiebe = um => () => {
      einkauf.ordnung.splice(i, 1);
      einkauf.ordnung.splice(i + um, 0, id);
      saveEinkauf(); zeichne();
    };
    const hoch = ekKnopf("ek-pfeil", "↑", schiebe(-1));
    const runter = ekKnopf("ek-pfeil", "↓", schiebe(1));
    hoch.disabled = i === 0;
    runter.disabled = i === einkauf.ordnung.length - 1;
    hoch.setAttribute("aria-label", `${name} nach oben`);
    runter.setAttribute("aria-label", `${name} nach unten`);
    z.append(hoch, runter);
    li.appendChild(z);
  });
  wrap.appendChild(laden);

  const hilfe = ekKlappe("hilfe", "Kurzbefehl und Kopieren");
  const hi = hilfe.querySelector(".klapp-inhalt");
  hi.innerHTML = `
    <p class="small-note" style="margin-top:0">Einmalig auf dem iPhone, in der App Kurzbefehle (Shortcuts). Die Namen der Aktionen können je nach iOS-Version leicht abweichen.</p>
    <ol class="small-note" style="padding-left:20px;margin:0 0 14px">
      <li>Neuer Kurzbefehl, Name genau: <strong>${escapeHtml(SHORTCUT_EINKAUF)}</strong></li>
      <li>"Text teilen" (Split Text), Eingabe: Kurzbefehl-Eingabe, Trennzeichen: Neue Zeilen.</li>
      <li>"Mit jedem wiederholen" (Repeat with Each), Eingabe: das Ergebnis davon.</li>
      <li>In die Wiederholung: "Neue Erinnerung hinzufügen" (Add New Reminder), Text: Wiederholungsobjekt, Liste: eure Einkaufsliste.</li>
    </ol>`;
  const kopieren = ekKnopf("btn secondary full", "Liste als Text kopieren", () => copyToClipboard(einkaufsText(), kopieren, "Liste als Text kopieren"));
  hi.appendChild(kopieren);
  wrap.appendChild(hilfe);
}
