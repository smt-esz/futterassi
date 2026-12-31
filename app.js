// Futterassi, lokale Rezept- und Wochenplan-App.
// Datenquelle: rezepte.json, wird im Chat gepflegt und hier nur gelesen.
// Dateinamen stehen nur hier oben und im Service Worker, sonst nirgends.

const DATA_FILE = "rezepte.json";
const SW_FILE = "service-worker.js";
const VERSION_FILE = "version.json";

// Version dieses App-Codes. Muss zu version.json und CACHE_NAME im Service
// Worker passen, werkzeug/pruefe.py vergleicht die drei.
const APP_VERSION = 45;

const FILTER_TAGS = ["vegetarisch", "vegan", "High Protein", "Low Carb", "SÄTTIGUNG", "SPORT", "Alltag", "Genuss"];
const TYP_LABEL = { abendessen: "Abendessen", mittag: "Mittag", fruehstueck: "Frühstück", snack: "Snack", beilage: "Beilage", basis: "Basis" };
const TYP_RANG = { abendessen: 0, mittag: 1, snack: 2, fruehstueck: 3, beilage: 4, basis: 5 };
const PREP_ZIEL = 10;
const STANDARD_PORTIONEN = 2;
const SCHNELL_GRENZE = 20;   // Minuten von Anfang bis Teller, für den Notfall-Filter

const WOCHENTAG_KURZ = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
const MONAT_NAME = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

// Die Schlüssel entsprechen dem Feld typ in rezepte.json, damit die
// Kategorie eines Kochtags direkt die passenden Rezepte vorsortiert.
const KATEGORIEN = [
  { key: "fruehstueck", label: "Frühstück" },
  { key: "mittag", label: "Mittag" },
  { key: "abendessen", label: "Abend" },
  { key: "snack", label: "Snack" }
];
const KATEGORIE_KEYS = KATEGORIEN.map(k => k.key);

// Verwandte Kategorien: Mittag und Abendessen sind im Haushalt austauschbar,
// beim Vorsortieren zählen sie deshalb beide als passend.
const KATEGORIE_NAH = { mittag: ["abendessen"], abendessen: ["mittag"], fruehstueck: [], snack: [] };

function katLabel(key) {
  const k = KATEGORIEN.find(x => x.key === key);
  return k ? k.label : "Abend";
}

const LS_PLAN = "futterassi_plan_v1";
const LS_UI = "futterassi_ui_v1";
const LS_PATCH = "futterassi_patch_v1";
const LS_TIMER = "futterassi_timer_v1";
const LS_ARCHIV = "futterassi_archiv_v1";
const LS_EINKAUF = "futterassi_einkauf_v1";
const LS_HAUSHALT = "futterassi_haushalt_v1";
const LS_PROFIL = "futterassi_profil_v1";

// Name des Kurzbefehls auf dem iPhone, an den der Timer übergeben wird.
const SHORTCUT_NAME = "Küchentimer";
// Kurzbefehl, der die Einkaufsliste in die Erinnerungen schreibt, eine Zeile je Posten.
const SHORTCUT_EINKAUF = "Futterassi Einkauf";

// Felder, die in der App geändert werden dürfen. Alles andere bleibt so, wie es
// aus rezepte.json kommt.
const PATCH_FELDER = ["zutaten", "schritte", "basis", "portionen_real", "_stand"];

// Persönliches. Liegt nur im Profil auf dem Gerät und nie in rezepte.json,
// denn die ist öffentlich lesbar. Die Textfelder ersetzen den neutralen Text
// aus der Datei, tags_dazu kommt zu den Tags des Rezepts hinzu.
const PROFIL_FELDER = {
  urteil: "string", gekocht_am: "string", gekocht_davor: "string", favorit: "boolean", kind_isst: "boolean",
  notiz_eigen: "string", status: "string", notiz: "string", notizen: "string",
  varianten: "string", leichter: "string", quelle: "string", tags_dazu: "liste"
};
// Diese Felder gehören zu einem Kochtermin und werden beim Einlesen zusammen betrachtet.
const KOCH_FELDER = ["gekocht_am", "gekocht_davor", "urteil", "kind_isst"];

let ROH_RECIPES = [];   // exakt so, wie sie aus rezepte.json kommen
let RECIPES = [];       // mit den lokalen Änderungen darübergelegt
let profil = loadProfil();
let patches = loadPatches();
let ui = loadUi();
let plan = loadPlan();

let detail = null;          // { id, portionen, erledigt: Set }
let editor = null;          // { id, basis, zutaten, schritte, notiz_eigen }
let cook = null;            // { el, recipe, i, portionen, zutatenOffen, touchX }
let importErgebnis = null;  // bleibt über das Neuzeichnen hinweg sichtbar
let planHinweis = "";
let geteilterPlan = null;
let archiv = loadArchiv();
let einkauf = loadEinkauf();
let haushalt = loadHaushalt();
let abschluss = null;   // { gerichte: [...], notiz }
let dateiStand = "";
let DATEI_WRAPPER = false;
let driftHinweis = [];
let speicherDefekt = false;
let angekommen = [];    // Namen der Rezepte, deren lokale Änderungen jetzt in rezepte.json stehen

// ---------- Zustand laden und speichern ----------

function loadUi() {
  const d = { view: "katalog", search: "", tags: [], typen: [], sort: "az", showRaus: false, schnell: false, kind: false, saison: false, planAnsicht: "planen", start: "planung", textgroesse: "normal" };
  try {
    const raw = JSON.parse(localStorage.getItem(LS_UI));
    if (!raw || typeof raw !== "object") return d;
    return {
      view: ["planung", "einkauf", "daten"].includes(raw.view) ? raw.view : "katalog",
      search: typeof raw.search === "string" ? raw.search : "",
      tags: Array.isArray(raw.tags) ? raw.tags.filter(t => filterTags().includes(t)) : [],
      typen: Array.isArray(raw.typen) ? raw.typen.filter(t => typeof t === "string") : [],
      sort: ["az", "zeit", "lange", "eiweiss"].includes(raw.sort) ? raw.sort : "az",
      showRaus: raw.showRaus === true,
      schnell: raw.schnell === true,
      kind: raw.kind === true,
      saison: raw.saison === true,
      textgroesse: ["normal", "gross", "riesig"].includes(raw.textgroesse) ? raw.textgroesse : "normal",
      planAnsicht: raw.planAnsicht === "woche" ? "woche" : "planen",
      start: raw.start === "zuletzt" ? "zuletzt" : "planung"
    };
  } catch (e) {
    return d;
  }
}

function loadPlan() {
  const leer = { tage: [] };
  let raw = null;
  try {
    raw = JSON.parse(localStorage.getItem(LS_PLAN));
  } catch (e) {
    return leer;
  }
  if (!raw || typeof raw !== "object") return leer;

  const slotAus = (x) => {
    if (!x || typeof x !== "object") return null;
    const art = ["reste", "brotzeit"].includes(x.art) ? x.art : "rezept";
    const recipeId = typeof x.recipeId === "string" ? x.recipeId : "";
    if (art === "rezept" && !recipeId) return null;
    const slot = {
      art,
      recipeId,
      portionen: portionenNormal(x.portionen),
      notiz: typeof x.notiz === "string" ? x.notiz : "",
      fassung: x.fassung === "original" ? "original" : "",
      beilagen: art === "rezept" ? beilagenNormal(x.beilagen) : null
    };
    if (recipeId && x.vortagFertig === recipeId) slot.vortagFertig = recipeId;
    return slot;
  };

  // Neue Form: nach Tagen gruppiert, jede Mahlzeit ein Feld.
  if (Array.isArray(raw.tage)) {
    const tage = [];
    raw.tage.forEach(t => {
      if (!t || !istIso(t.datum)) return;
      const mahlzeiten = {};
      KATEGORIE_KEYS.forEach(k => {
        // Bis Version 31 stand hier ein einzelnes Gericht statt einer Liste.
        const slots = mahlzeitSlots(t, k).map(slotAus).filter(Boolean);
        if (slots.length) mahlzeiten[k] = slots;
      });
      tage.push({ datum: t.datum, sporttag: t.sporttag === true, mahlzeiten });
    });
    tage.sort((a, b) => (a.datum < b.datum ? -1 : 1));
    return { tage };
  }

  // Alte Form: flache Liste, eine Karte pro Mahlzeit. Wird einmalig umgebaut.
  const alt = Array.isArray(raw.days) ? raw.days : [];
  const tage = [];
  alt.forEach(x => {
    if (!x || typeof x !== "object") return;
    const datum = istIso(x.datum) ? x.datum : labelZuIso(x.label || "");
    if (!datum) return;
    const kat = KATEGORIE_KEYS.includes(x.kategorie) ? x.kategorie : "abendessen";
    let tag = tage.find(t => t.datum === datum);
    if (!tag) { tag = { datum, sporttag: false, mahlzeiten: {} }; tage.push(tag); }
    if (x.sporttag === true) tag.sporttag = true;
    const slot = slotAus(x);
    if (slot) (tag.mahlzeiten[kat] = tag.mahlzeiten[kat] || []).push(slot);
  });
  tage.sort((a, b) => (a.datum < b.datum ? -1 : 1));
  return { tage };
}

function loadPatches() {
  let raw = null;
  try {
    raw = JSON.parse(localStorage.getItem(LS_PATCH));
  } catch (e) {
    return {};
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const sauber = {};
  Object.keys(raw).forEach(id => {
    const p = raw[id];
    if (!p || typeof p !== "object") return;
    const eintrag = {};
    PATCH_FELDER.forEach(f => { if (p[f] !== undefined) eintrag[f] = p[f]; });
    if (Object.keys(eintrag).length) sauber[id] = eintrag;
  });
  return sauber;
}

// ---------- PROFIL ----------

function profilLeer() {
  return { rahmen: "", filter: [], rezepte: {} };
}

function textListe(x) {
  return Array.isArray(x) ? x.filter(t => typeof t === "string" && t.trim()).map(t => t.slice(0, 60)) : [];
}

function profilEintragSauber(x) {
  const aus = {};
  if (!x || typeof x !== "object") return aus;
  Object.keys(PROFIL_FELDER).forEach(f => {
    const art = PROFIL_FELDER[f];
    if (art === "liste") {
      const l = textListe(x[f]);
      if (l.length) aus[f] = l;
    } else if (typeof x[f] === art && x[f] !== "") {
      if (f === "status" && !["stamm", "kandidat", "raus"].includes(x[f])) return;
      aus[f] = x[f];
    }
  });
  return aus;
}

function profilSauber(raw) {
  const p = profilLeer();
  if (!raw || typeof raw !== "object") return p;
  p.rahmen = typeof raw.rahmen === "string" ? raw.rahmen.slice(0, 4000) : "";
  p.filter = textListe(raw.filter);
  if (raw.rezepte && typeof raw.rezepte === "object") {
    Object.keys(raw.rezepte).forEach(id => {
      if (!/^[a-z0-9_-]+$/.test(id) || id === "__proto__") return;
      const e = profilEintragSauber(raw.rezepte[id]);
      if (Object.keys(e).length) p.rezepte[id] = e;
    });
  }
  return p;
}

function loadProfil() {
  let p = profilLeer();
  try {
    p = profilSauber(JSON.parse(localStorage.getItem(LS_PROFIL)));
  } catch (e) {
    /* leeres Profil */
  }
  // Bis Version 28 lagen persönliche Angaben bei den Rezeptänderungen.
  // Sie ziehen einmal ins Profil um, danach räumt loadPatches sie dort weg.
  try {
    const alt = JSON.parse(localStorage.getItem(LS_PATCH));
    let umgezogen = false;
    Object.keys(alt || {}).forEach(id => {
      const e = profilEintragSauber(alt[id]);
      if (!Object.keys(e).length) return;
      p.rezepte[id] = Object.assign({}, p.rezepte[id], e);
      Object.keys(PROFIL_FELDER).forEach(f => delete alt[id][f]);
      umgezogen = true;
    });
    if (umgezogen) {
      // Erst das Profil sichern, dann die alte Stelle leeren.
      localStorage.setItem(LS_PROFIL, JSON.stringify(p));
      localStorage.setItem(LS_PATCH, JSON.stringify(alt));
    }
  } catch (e) {
    /* nichts umzuziehen */
  }
  return p;
}

function saveProfil() {
  speichern(LS_PROFIL, profil);
}

function profilSetzen(id, felder) {
  const neu = Object.assign({}, profil.rezepte[id], felder);
  const sauber = profilEintragSauber(neu);
  if (Object.keys(sauber).length) profil.rezepte[id] = sauber;
  else delete profil.rezepte[id];
  saveProfil();
  RECIPES = mergeRecipes();
}

function filterTags() {
  return FILTER_TAGS.concat(profil.filter.filter(t => !FILTER_TAGS.includes(t)));
}

function profilDatei() {
  return JSON.stringify({
    typ: "futterassi-profil",
    version: 1,
    erstellt: heuteIso(),
    rahmen: profil.rahmen,
    filter: profil.filter,
    personen: haushalt.personen,
    ...einkaufFuersProfil(),
    rezepte: profil.rezepte
  }, null, 2);
}

// Legt eine Profildatei über das, was schon da ist. Es wird nie etwas gelöscht.
// Ist ein Gericht hier später gekocht worden als in der Datei, bleibt die
// eigene Bewertung stehen. Eine eigene Notiz auf dem Gerät bleibt immer.
function profilEinlesen(text) {
  let daten;
  try {
    daten = JSON.parse(text);
  } catch (e) {
    return { ok: false, text: "Das ist kein gültiges JSON, nichts geändert." };
  }
  if (!daten || daten.typ !== "futterassi-profil") return { ok: false, text: "Das ist keine Futterassi-Profildatei, nichts geändert." };
  const neu = profilSauber(daten);
  Object.keys(neu.rezepte).forEach(id => {
    const hier = profil.rezepte[id] || {};
    const datei = neu.rezepte[id];
    const zusammen = Object.assign({}, hier, datei);
    if (hier.gekocht_am && (!datei.gekocht_am || hier.gekocht_am > datei.gekocht_am)) {
      KOCH_FELDER.forEach(f => { if (hier[f] !== undefined) zusammen[f] = hier[f]; });
    }
    if (hier.notiz_eigen) zusammen.notiz_eigen = hier.notiz_eigen;
    profil.rezepte[id] = zusammen;
  });
  if (neu.rahmen) profil.rahmen = neu.rahmen;
  profil.filter = [...new Set(profil.filter.concat(neu.filter))];
  saveProfil();

  if (Array.isArray(daten.personen) && !haushalt.personen.length) {
    speichern(LS_HAUSHALT, { personen: daten.personen });
    haushalt = loadHaushalt();
  }
  einkaufAusProfil(daten);
  RECIPES = mergeRecipes();
  if (speicherDefekt) return { ok: false, text: "Das Gerät konnte das Profil nicht dauerhaft speichern." };
  return { ok: true, text: `Profil eingelesen, Angaben zu ${Object.keys(neu.rezepte).length} Rezepten.` };
}

function loadArchiv() {
  let raw = null;
  try {
    raw = JSON.parse(localStorage.getItem(LS_ARCHIV));
  } catch (e) {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  return raw.filter(w => w && typeof w === "object" && Array.isArray(w.gerichte));
}

// Wer mitisst und was er nicht mag. Bleibt auf dem Gerät, die Namen gehören
// nicht in rezepte.json, die öffentlich lesbar ist.
function loadHaushalt() {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_HAUSHALT));
    const personen = raw && Array.isArray(raw.personen) ? raw.personen : [];
    return {
      personen: personen
        .filter(p => p && typeof p === "object")
        .map(p => ({ name: String(p.name || "").slice(0, 40), mag_nicht: String(p.mag_nicht || "").slice(0, 200) }))
    };
  } catch (e) {
    return { personen: [] };
  }
}

function saveHaushalt() {
  speichern(LS_HAUSHALT, haushalt);
}

function saveArchiv() {
  speichern(LS_ARCHIV, archiv);
}

function savePatches() {
  speichern(LS_PATCH, patches);
}

// Lokale Änderungen werden nie in die Rezeptliste hineingeschrieben, sondern
// beim Laden darübergelegt. So bleibt rezepte.json die Quelle und eine neue
// Datei aus dem Chat kann jederzeit darunter ausgetauscht werden.
function mergeRecipes() {
  return ROH_RECIPES.map(r => {
    const p = patches[r.id];
    const eigen = profil.rezepte[r.id];
    let aus = r;
    if (eigen) {
      aus = Object.assign({}, r, eigen);
      if (eigen.tags_dazu) aus.tags = [...new Set((r.tags || []).concat(eigen.tags_dazu))];
    }
    if (p && Object.keys(p).length) aus = Object.assign({}, aus, p, { _geaendert: true });
    return aus;
  });
}

function patchSetzen(id, felder) {
  const alt = patches[id] || {};
  const persoenlich = {};
  Object.keys(felder).forEach(f => { if (f in PROFIL_FELDER) persoenlich[f] = felder[f]; });
  if (Object.keys(persoenlich).length) profilSetzen(id, persoenlich);
  const neu = Object.assign({}, alt, felder);
  Object.keys(neu).forEach(k => {
    if (neu[k] === undefined || !PATCH_FELDER.includes(k)) delete neu[k];
  });
  const roh = ROH_RECIPES.find(r => r.id === id);
  const echteFelder = Object.keys(neu).filter(f => f !== "_stand");
  if (echteFelder.length) {
    if (roh) neu._stand = feldStempel(roh, echteFelder);
    patches[id] = neu;
  } else {
    delete patches[id];
  }
  savePatches();
  RECIPES = mergeRecipes();
}

function patchLoeschen(id) {
  delete patches[id];
  savePatches();
  RECIPES = mergeRecipes();
}

// Fingerabdruck der Originalfelder, die eine Anpassung überschreibt. Ändert
// der Chat später genau dieses Feld, fällt es beim nächsten Laden auf.
function feldStempel(rezept, felder) {
  const teile = felder.map(f => `${f}:${JSON.stringify(rezept[f])}`);
  let hash = 0;
  const text = teile.join("|");
  for (let i = 0; i < text.length; i++) {
    hash = (hash * 31 + text.charCodeAt(i)) | 0;
  }
  return String(hash);
}

function pruefePatchDrift() {
  driftHinweis = [];
  Object.keys(patches).forEach(id => {
    const roh = ROH_RECIPES.find(r => r.id === id);
    const p = patches[id];
    if (!roh || !p) return;
    const felder = Object.keys(p).filter(f => f !== "_stand");
    const jetzt = feldStempel(roh, felder);
    if (p._stand && p._stand !== jetzt) driftHinweis.push(roh.name);
  });
}

// Steht ein lokal geändertes Feld inzwischen genauso in rezepte.json, ist die
// Änderung im Repo angekommen und wird hier nicht mehr gebraucht. So leert sich
// die Liste "Meine Änderungen" von selbst, sobald Claude sie eingespielt hat.
function aufraeumenAngekommen() {
  angekommen = [];
  let geaendert = false;
  Object.keys(patches).forEach(id => {
    const roh = ROH_RECIPES.find(r => r.id === id);
    const p = patches[id];
    if (!roh || !p) return;
    const felder = Object.keys(p).filter(f => f !== "_stand");
    const gleich = felder.filter(f => JSON.stringify(roh[f]) === JSON.stringify(p[f]));
    if (!gleich.length) return;
    gleich.forEach(f => delete p[f]);
    geaendert = true;
    angekommen.push(roh.name);
    const rest = Object.keys(p).filter(f => f !== "_stand");
    if (!rest.length) delete patches[id];
    // Der Fingerabdruck galt für alle Felder zusammen. Für die übrigen wird er
    // neu genommen, sonst meldet die Drift-Prüfung einen Fehlalarm.
    else p._stand = feldStempel(roh, rest);
  });
  if (geaendert) savePatches();
}

function geaenderteRezepte() {
  return RECIPES.filter(r => patches[r.id]);
}

function speichern(key, wert) {
  try {
    if (wert === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(wert));
  } catch (e) {
    // Privater Safari-Modus oder voller Speicher. Die App läuft weiter,
    // nur ohne Sicherung über den Neustart hinweg.
    speicherDefekt = true;
  }
}
function saveUi() { speichern(LS_UI, ui); }
function savePlan() { speichern(LS_PLAN, plan); }

// ---------- Start ----------

// Die App beginnt mit der Planung und damit mit der Karte Heute, außer unter
// Daten ist "Zuletzt offen" gewählt.
function startAnsicht() {
  if (ui.start !== "planung") return;
  ui.view = "planung";
  ui.planAnsicht = "planen";
  saveUi();
}

// Bleibt die App über Nacht im Hintergrund, stimmt Heute nicht mehr. Dann wird
// beim Zurückkommen neu gezeichnet, aber nie in ein offenes Rezept hinein.
let gezeichneterTag = "";
function neuerTagPruefen() {
  if (document.visibilityState !== "visible" || !gezeichneterTag || gezeichneterTag === heuteIso()) return;
  if (cook || detail || editor || abschluss || planSheet || ausbeute || geteilterPlan) return;
  gezeichneterTag = heuteIso();
  startAnsicht();
  kalenderAnker = isoVon(montagVon(new Date()));
  gewaehltesDatum = null;
  offenerSlot = null;
  render();
  seiteNachOben();
}

async function init() {
  document.querySelectorAll(".tab").forEach(btn => {
    btn.addEventListener("click", () => {
      ui.view = btn.dataset.view;
      saveUi();
      render();
      seiteNachOben();
    });
  });

  // Zusammenkneifen zum Zoomen abfangen. Mit nassen Fingern verrutscht die
  // Ansicht sonst und lässt sich beim Kochen kaum zurückstellen.
  ["gesturestart", "gesturechange", "gestureend"].forEach(typ => {
    document.addEventListener(typ, (e) => e.preventDefault(), { passive: false });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (cook) closeCook();
    else if (ausbeute) ausbeuteSchliessen();
    else if (abschluss) abschlussSchliessen();
    else if (planSheet) planSheetSchliessen();
    else if (editor) editorAbbrechen();
    else if (detail) closeDetail();
  });

  // Der Service Worker wird unabhängig von den Daten registriert. Sonst gäbe es
  // nach einem einzigen fehlgeschlagenen Ladeversuch nie wieder Offline-Betrieb.
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register(SW_FILE).catch(() => {});
  }

  startAnsicht();
  geteiltenPlanLesen();
  document.addEventListener("visibilitychange", neuerTagPruefen);

  // Ein aus der alten Form umgebauter Plan wird einmal in der neuen Form
  // festgeschrieben, damit nicht bei jedem Start neu umgebaut wird.
  if (plan.tage.length) savePlan();

  // Ein laufender Timer überlebt das Schließen der App.
  timerLaden();
  zeichneTimer();

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") timerPruefen();
  });
  window.addEventListener("pageshow", timerPruefen);
  window.addEventListener("focus", timerPruefen);

  const ok = await ladeDaten();
  if (ok) render();
  gezeichneterTag = heuteIso();

  updatePruefen();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && Date.now() - (versionInfo.geprueft || 0) > 30 * 60000) updatePruefen();
  });
}

// ---------- UPDATE ----------

// Die App fragt version.json immer direkt beim Server, am Cache vorbei. Steht
// dort eine höhere Nummer, erscheint oben ein Hinweis mit Knopf.
let versionInfo = { server: null, neu: "", datum: "", geprueft: 0, fehler: "", laeuft: false };

async function updatePruefen() {
  versionInfo.laeuft = true;
  try {
    const res = await fetch(`${VERSION_FILE}?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) throw new Error("Server antwortet mit " + res.status);
    const v = await res.json();
    versionInfo.server = Number(v.version) || null;
    versionInfo.neu = typeof v.neu === "string" ? v.neu : "";
    versionInfo.datum = typeof v.datum === "string" ? v.datum : "";
    versionInfo.fehler = "";
  } catch (e) {
    versionInfo.fehler = (typeof navigator.onLine === "boolean" && !navigator.onLine) ? "Kein Netz" : "Server nicht erreichbar";
  }
  versionInfo.geprueft = Date.now();
  versionInfo.laeuft = false;
  if (ROH_RECIPES.length && !cook) render();
}

function updateDa() {
  return versionInfo.server != null && versionInfo.server > APP_VERSION;
}

// Holt die neue Version sicher: Service Worker neu anstoßen, alle Caches
// leeren, neu laden. Danach kommt jede Datei frisch vom Server.
async function appAktualisieren(knopf) {
  if (knopf) { knopf.disabled = true; knopf.textContent = "Wird aktualisiert …"; }
  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) await reg.update().catch(() => {});
    }
    if (window.caches) {
      const keys = await caches.keys();
      await Promise.all(keys.map(k => caches.delete(k)));
    }
  } catch (e) {
    /* neu laden hilft trotzdem meistens */
  }
  location.reload();
}

function renderUpdateBanner() {
  const box = document.createElement("div");
  box.className = "update-banner";
  box.innerHTML = `
    <div><strong>Neue Version ${escapeHtml(versionInfo.server)}</strong>${versionInfo.neu ? `<span>${escapeHtml(versionInfo.neu)}</span>` : ""}</div>
    <button type="button" class="btn primary">Jetzt aktualisieren</button>`;
  const btn = box.querySelector("button");
  btn.addEventListener("click", () => appAktualisieren(btn));
  return box;
}

// Wer mag was nicht. Die App versteckt nichts, sie zeigt nur Hinweise an
// Rezepten und Beilagen und bietet beim Planen das Tauschen an.
function renderHaushaltKarte() {
  const karte = document.createElement("div");
  karte.className = "day-card haushalt";
  karte.style.marginBottom = "18px";
  karte.innerHTML = `
    <p class="small-note" style="margin-top:0">Was jemand nicht mag, zeigt die App als Hinweis an Rezepten und Beilagen. Wörter werden in den Zutaten gesucht, Gewürze wie Paprikapulver zählen nicht. „breiig“ meint Gerichte mit diesem Stichwort, etwa Porridge oder Kartoffelstampf. Bleibt nur auf diesem Gerät.</p>
    ${haushalt.personen.map((p, i) => `<div class="haushalt-person" data-i="${i}">
      <input type="text" class="hh-name" value="${escapeAttr(p.name)}" placeholder="Name" aria-label="Name">
      <input type="text" class="hh-mag" value="${escapeAttr(p.mag_nicht)}" placeholder="mag nicht, z. B. Paprika, breiig" aria-label="Mag nicht">
      <button type="button" class="chip" data-weg="${i}" aria-label="Person entfernen">Entfernen</button>
    </div>`).join("")}
    <button type="button" class="chip" data-act="person-dazu">+ Person</button>
  `;
  karte.querySelectorAll(".haushalt-person").forEach(z => {
    const p = haushalt.personen[Number(z.dataset.i)];
    z.querySelector(".hh-name").addEventListener("change", e => { p.name = e.target.value.trim().slice(0, 40); saveHaushalt(); });
    z.querySelector(".hh-mag").addEventListener("change", e => { p.mag_nicht = e.target.value.trim().slice(0, 200); saveHaushalt(); });
  });
  karte.querySelectorAll("[data-weg]").forEach(b => b.addEventListener("click", () => {
    haushalt.personen.splice(Number(b.dataset.weg), 1);
    saveHaushalt();
    render();
  }));
  karte.querySelector('[data-act="person-dazu"]').addEventListener("click", () => {
    haushalt.personen.push({ name: `Person ${haushalt.personen.length + 1}`, mag_nicht: "" });
    saveHaushalt();
    render();
  });
  return karte;
}

// Das Persönliche in der App: einlesen, sichern, löschen.
function renderProfilKarte() {
  const karte = document.createElement("div");
  karte.className = "day-card profil";
  karte.style.marginBottom = "18px";
  const anzahl = Object.keys(profil.rezepte).length;
  karte.innerHTML = `
    <span class="label">Mein Profil</span>
    <p style="margin:0"><strong>${anzahl ? `Eigene Angaben zu ${anzahl} Rezepten` : "Noch kein Profil auf diesem Gerät"}</strong></p>
    <p class="small-note" style="margin:0">Bewertungen, eigene Notizen, Vorlieben und Vorgaben. Das liegt nur auf diesem Gerät, die Rezepte im Netz wissen davon nichts. Für ein zweites Gerät die Datei hier sichern und dort einlesen.</p>
    ${profil.rahmen ? `<details><summary class="small-note" style="margin:0">Vorgaben anzeigen</summary><p class="small-note" style="margin:8px 0 0">${escapeHtml(profil.rahmen)}</p></details>` : ""}
    <label class="btn ${anzahl ? "secondary" : "primary"} full profil-datei">Profildatei einlesen<input type="file" accept=".json,application/json"></label>
    <button type="button" class="btn secondary full" data-act="profil-sichern"${anzahl ? "" : " disabled"}>Profil als Datei sichern</button>
    ${anzahl ? `<button type="button" class="linkbtn" data-act="profil-weg">Profil von diesem Gerät löschen</button>` : ""}
  `;
  karte.querySelector("input").addEventListener("change", async e => {
    const datei = e.target.files && e.target.files[0];
    if (!datei) return;
    let ergebnis;
    try {
      ergebnis = profilEinlesen(await datei.text());
    } catch (err) {
      ergebnis = { ok: false, text: "Die Datei ließ sich nicht lesen." };
    }
    render();
    if (ergebnis.ok) meldung(ergebnis.text);
    else alert(ergebnis.text);
  });
  karte.querySelector('[data-act="profil-sichern"]').addEventListener("click", () => {
    const name = `futterassi-profil-${heuteIso()}.json`;
    const datei = typeof File === "function" ? new File([profilDatei()], name, { type: "application/json" }) : null;
    if (datei && navigator.canShare && navigator.canShare({ files: [datei] })) {
      navigator.share({ files: [datei] }).catch(e => { if (!e || e.name !== "AbortError") datenDownload(name, profilDatei(), "application/json"); });
    } else datenDownload(name, profilDatei(), "application/json");
  });
  const weg = karte.querySelector('[data-act="profil-weg"]');
  if (weg) weg.addEventListener("click", () => {
    if (!confirm("Bewertungen, eigene Notizen, Vorgaben und Personen von diesem Gerät löschen? Sichere vorher die Datei, wenn du sie behalten willst. Die Planung bleibt.")) return;
    profil = profilLeer();
    saveProfil();
    haushalt = { personen: [] };
    saveHaushalt();
    ui.tags = ui.tags.filter(t => filterTags().includes(t));
    saveUi();
    RECIPES = mergeRecipes();
    render();
  });
  return karte;
}

function renderVersionKarte() {
  const karte = document.createElement("div");
  karte.className = "day-card";
  karte.style.marginBottom = "18px";
  const zeit = versionInfo.geprueft ? new Date(versionInfo.geprueft).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) : "";
  let status;
  if (versionInfo.laeuft) status = "Wird geprüft …";
  else if (versionInfo.fehler) status = `${versionInfo.fehler}, zuletzt versucht ${zeit} Uhr`;
  else if (updateDa()) status = `Version ${versionInfo.server} ist da.`;
  else if (versionInfo.server != null) status = `Aktuell. Geprüft ${zeit} Uhr.`;
  else status = "Noch nicht geprüft.";
  karte.innerHTML = `
    <span class="label">App-Version</span>
    <div class="daten-zahlen">
      <div><strong>${APP_VERSION}</strong><span>auf diesem Gerät</span></div>
      <div><strong>${versionInfo.server != null ? escapeHtml(versionInfo.server) : "?"}</strong><span>auf dem Server</span></div>
    </div>
    <p class="small-note" style="margin:4px 0 10px">${escapeHtml(status)}${versionInfo.neu && versionInfo.server != null ? ` Neu in ${escapeHtml(versionInfo.server)}: ${escapeHtml(versionInfo.neu)}` : ""}</p>
  `;
  const pruefen = document.createElement("button");
  pruefen.type = "button";
  pruefen.className = "btn secondary full";
  pruefen.textContent = "Nach Updates suchen";
  pruefen.addEventListener("click", async () => {
    pruefen.disabled = true;
    pruefen.textContent = "Wird geprüft …";
    await updatePruefen();
    render();
  });
  if (updateDa()) {
    const los = document.createElement("button");
    los.type = "button";
    los.className = "btn primary full";
    los.style.marginBottom = "8px";
    los.textContent = `Auf Version ${versionInfo.server} aktualisieren`;
    los.addEventListener("click", () => appAktualisieren(los));
    karte.appendChild(los);
  }
  karte.appendChild(pruefen);
  const neuLaden = document.createElement("button");
  neuLaden.type = "button";
  neuLaden.className = "linkbtn";
  neuLaden.style.marginTop = "8px";
  neuLaden.textContent = "Trotzdem alles frisch laden";
  neuLaden.addEventListener("click", () => {
    if (confirm("App-Dateien neu vom Server holen? Planung und Änderungen bleiben erhalten.")) appAktualisieren(neuLaden);
  });
  karte.appendChild(neuLaden);
  return karte;
}

async function ladeDaten() {
  try {
    const res = await fetch(DATA_FILE, { cache: "no-store" });
    if (!res.ok) throw new Error("Server antwortet mit " + res.status);
    const roh = await res.json();

    // Zwei Formen sind erlaubt: die blanke Liste wie bisher, oder ein Objekt
    // mit den Feldern stand und rezepte. Damit lässt sich der Dateistand
    // mitliefern, ohne dass alte Dateien brechen.
    const daten = Array.isArray(roh) ? roh : (roh && Array.isArray(roh.rezepte) ? roh.rezepte : null);
    if (!daten) throw new Error("Datei enthält keine Rezeptliste");

    DATEI_WRAPPER = !Array.isArray(roh);
    const kopfDatum = (res.headers && typeof res.headers.get === "function") ? res.headers.get("Last-Modified") : null;
    dateiStand = (!Array.isArray(roh) && roh.stand) ? String(roh.stand) : (kopfDatum || "");
    ROH_RECIPES = daten.filter(r => r && r.id && r.name);
    aufraeumenAngekommen();
    RECIPES = mergeRecipes();
    pruefePlanBezuege();
    pruefePatchDrift();
    return true;
  } catch (e) {
    zeigeLadefehler(e);
    return false;
  }
}

function zeigeLadefehler(e) {
  const lokal = location.protocol === "file:";
  const offline = typeof navigator.onLine === "boolean" && !navigator.onLine;

  let grund;
  if (lokal) {
    grund = "Die Seite läuft als lokal geöffnete Datei (file://). So lassen sich die Rezeptdaten nicht laden, die App braucht einen Webserver, zum Beispiel GitHub Pages.";
  } else if (offline) {
    grund = "Das Gerät ist offline und im Cache liegen noch keine Rezepte. Einmal mit Netz öffnen, danach geht es auch offline.";
  } else {
    grund = "Die Datei " + DATA_FILE + " wurde nicht gefunden oder ist beschädigt. Liegt sie im selben Verzeichnis wie index.html und ist sie gültiges JSON?";
  }

  const app = document.getElementById("app");
  app.innerHTML = `
    <div class="empty">
      <p><strong>Rezepte konnten nicht geladen werden.</strong></p>
      <p class="small-note">${escapeHtml(grund)}</p>
      <p class="small-note">Technische Meldung: ${escapeHtml(e && e.message ? e.message : String(e))}</p>
    </div>`;

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn primary";
  btn.textContent = "Nochmal versuchen";
  btn.addEventListener("click", async () => {
    const ok = await ladeDaten();
    if (ok) render();
  });
  app.querySelector(".empty").appendChild(btn);
}

// Nach einem Update von rezepte.json können Plan-Einträge auf Rezepte zeigen,
// die es nicht mehr gibt. Nicht stillschweigend löschen, sondern anzeigen.
function pruefePlanBezuege() {
  const ids = new Set(RECIPES.map(r => r.id));
  const fehlend = new Set();
  plan.tage.forEach(tag => {
    KATEGORIE_KEYS.forEach(k => {
      mahlzeitSlots(tag, k).forEach(slot => {
        if (slot.art === "rezept" && slot.recipeId && !ids.has(slot.recipeId)) fehlend.add(slot.recipeId);
      });
    });
  });
  planHinweis = fehlend.size
    ? `${fehlend.size} Eintrag/Einträge im Plan zeigen auf Rezepte, die es in ${DATA_FILE} nicht mehr gibt: ${[...fehlend].join(", ")}. Sie fehlen im Kopiertext.`
    : "";
}

function seiteNachOben() {
  document.scrollingElement.scrollTop = 0;
}

function textgroesseAnwenden() {
  document.body.classList.toggle("text-gross", ui.textgroesse === "gross");
  document.body.classList.toggle("text-riesig", ui.textgroesse === "riesig");
}

function render() {
  textgroesseAnwenden();
  document.querySelectorAll(".tab").forEach(b => {
    const aktiv = b.dataset.view === ui.view;
    b.classList.toggle("active", aktiv);
    b.setAttribute("aria-current", aktiv ? "page" : "false");
  });
  const app = document.getElementById("app");
  app.innerHTML = "";
  if (speicherDefekt) {
    const w = document.createElement("p");
    w.className = "small-note";
    w.textContent = "Dieses Gerät speichert gerade nichts dauerhaft, die Planung ist nach dem Schließen weg. Privater Safari-Modus oder voller Speicher.";
    app.appendChild(w);
  }
  if (updateDa()) app.appendChild(renderUpdateBanner());
  if (geteilterPlan) app.appendChild(renderGeteilt());
  else if (ui.view === "planung") app.appendChild(renderPlanung());
  else if (ui.view === "einkauf") app.appendChild(renderEinkauf());
  else if (ui.view === "daten") app.appendChild(renderDaten());
  else app.appendChild(renderKatalog());
}

// ---------- KATALOG ----------

// Oben im Katalog stehen nur die vier Mahlzeiten, in der Reihenfolge des Tages.
// Alles andere liegt nach Gruppen sortiert hinter dem Filterknopf.
const SORTIERUNG = [["az", "A bis Z"], ["zeit", "Schnellste zuerst"], ["lange", "Lange nicht gekocht"], ["eiweiss", "Meistes Eiweiß"]];
const KOPF_TYPEN = ["fruehstueck", "mittag", "abendessen", "snack"];
const FILTER_NAMEN = { "SÄTTIGUNG": "macht satt", "SPORT": "Sport" };
let filterOffen = false;

function filterGruppen() {
  const umschalten = (feld, wert) => () => {
    ui[feld] = ui[feld].includes(wert) ? ui[feld].filter(x => x !== wert) : ui[feld].concat(wert);
  };
  const tag = x => ({ text: FILTER_NAMEN[x] || x, an: ui.tags.includes(x), tun: umschalten("tags", x) });
  const typ = x => ({ text: typLabel(x), an: ui.typen.includes(x), tun: umschalten("typen", x) });
  const schalter = (text, feld) => ({ text, an: ui[feld], tun: () => { ui[feld] = !ui[feld]; } });
  const passt = ["SPORT", "Alltag", "Genuss"];
  const eigene = filterTags().filter(x => !FILTER_TAGS.includes(x));
  return {
    kopf: KOPF_TYPEN.filter(x => vorhandeneTypen().includes(x)).map(typ),
    gruppen: [
      ["Ernährung", FILTER_TAGS.filter(x => !passt.includes(x)).map(tag)],
      ["Passt für", FILTER_TAGS.filter(x => passt.includes(x)).map(tag).concat(schalter("Kind isst mit", "kind"))],
      ["Zeit", [schalter(`bis ${SCHNELL_GRENZE} Min.`, "schnell"), schalter(`Saison ${MONAT_NAME[new Date().getMonth()]}`, "saison")]],
      ["Eigene", eigene.map(tag)],
      ["Sonst noch", vorhandeneTypen().filter(x => !KOPF_TYPEN.includes(x)).map(typ).concat(schalter("Aussortierte mitzeigen", "showRaus"))]
    ].filter(g => g[1].length)
  };
}

function renderKatalog() {
  const wrap = document.createElement("div");
  wrap.className = "section";

  const sb = document.createElement("div");
  sb.className = "search";
  const input = document.createElement("input");
  input.type = "search";
  input.placeholder = "Rezept oder Zutat suchen";
  input.value = ui.search;
  input.setAttribute("autocomplete", "off");
  input.setAttribute("autocorrect", "off");
  input.setAttribute("enterkeyhint", "done");
  input.setAttribute("aria-label", "Rezept oder Zutat suchen");
  const feld = document.createElement("div");
  feld.className = "such-feld";
  feld.appendChild(input);
  const leeren = document.createElement("button");
  leeren.type = "button";
  leeren.className = "such-leeren";
  leeren.setAttribute("aria-label", "Suche löschen");
  leeren.innerHTML = "<span>&times;</span>";
  // Der Fokus bleibt, wo er ist: Ist die Tastatur offen, kann man gleich weitertippen.
  leeren.addEventListener("pointerdown", e => e.preventDefault());
  leeren.addEventListener("mousedown", e => e.preventDefault());
  leeren.addEventListener("click", () => {
    ui.search = "";
    input.value = "";
    saveUi();
    update();
  });
  feld.appendChild(leeren);
  sb.appendChild(feld);
  const filterKnopf = document.createElement("button");
  filterKnopf.type = "button";
  filterKnopf.className = "filter-knopf";
  filterKnopf.addEventListener("click", () => { filterOffen = !filterOffen; update(); });
  sb.appendChild(filterKnopf);
  wrap.appendChild(sb);

  const chipbar = document.createElement("div");
  chipbar.className = "chips mahlzeiten";
  wrap.appendChild(chipbar);

  const tafel = document.createElement("div");
  tafel.className = "filter-tafel";
  wrap.appendChild(tafel);

  const zeile = document.createElement("div");
  zeile.className = "list-head";
  wrap.appendChild(zeile);

  const grid = document.createElement("div");
  grid.className = "recipe-list";
  wrap.appendChild(grid);

  function chip(text, aktiv, onClick) {
    const c = document.createElement("button");
    c.type = "button";
    c.className = "chip" + (aktiv ? " active" : "");
    c.textContent = text;
    c.setAttribute("aria-pressed", aktiv ? "true" : "false");
    c.addEventListener("click", () => { onClick(); saveUi(); update(); });
    return c;
  }

  // Nur Chips und Liste werden neu gezeichnet, das Suchfeld bleibt stehen.
  // Sonst schließt sich auf dem iPhone bei jedem Filterklick die Tastatur.
  function update() {
    const liste = filteredRecipes();
    const { kopf, gruppen } = filterGruppen();
    const an = gruppen.flatMap(g => g[1]).filter(f => f.an);
    leeren.hidden = !ui.search;
    filterKnopf.innerHTML = `Filter${an.length ? `<b>${an.length}</b>` : ""}`;
    filterKnopf.classList.toggle("offen", filterOffen);
    filterKnopf.setAttribute("aria-expanded", filterOffen ? "true" : "false");

    chipbar.innerHTML = "";
    kopf.forEach(f => chipbar.appendChild(chip(f.text, f.an, f.tun)));

    // Zugeklappt stehen nur die gesetzten Filter da, Antippen nimmt sie weg.
    tafel.innerHTML = "";
    tafel.classList.toggle("offen", filterOffen);
    if (filterOffen) {
      gruppen.forEach(([name, filter]) => {
        const g = document.createElement("div");
        g.className = "filter-gruppe";
        g.setAttribute("role", "group");
        g.setAttribute("aria-label", name);
        g.innerHTML = `<span class="label">${escapeHtml(name)}</span><div></div>`;
        filter.forEach(f => g.lastElementChild.appendChild(chip(f.text, f.an, f.tun)));
        tafel.appendChild(g);
      });
      const zu = document.createElement("button");
      zu.type = "button";
      zu.className = "btn primary full";
      zu.textContent = liste.length === 1 ? "1 Rezept zeigen" : `${liste.length} Rezepte zeigen`;
      zu.addEventListener("click", () => { filterOffen = false; update(); seiteNachOben(); });
      tafel.appendChild(zu);
    } else {
      an.forEach(f => {
        const c = chip(f.text, false, f.tun);
        c.classList.add("gesetzt");
        c.removeAttribute("aria-pressed");
        c.setAttribute("aria-label", `Filter ${f.text} entfernen`);
        tafel.appendChild(c);
      });
    }

    zeile.innerHTML = "";
    const zahl = document.createElement("span");
    zahl.className = "small-note";
    zahl.style.margin = "0";
    zahl.textContent = `${liste.length} von ${RECIPES.length} Rezepten`;
    zeile.appendChild(zahl);
    if (ui.tags.length || ui.typen.length || ui.showRaus || ui.schnell || ui.kind || ui.saison) {
      const reset = document.createElement("button");
      reset.type = "button";
      reset.className = "linkbtn";
      reset.textContent = "Filter zurücksetzen";
      reset.addEventListener("click", () => {
        ui.tags = []; ui.typen = []; ui.showRaus = false; ui.schnell = false; ui.kind = false; ui.saison = false;
        saveUi();
        update();
      });
      tafel.appendChild(reset);
    }
    const sort = document.createElement("select");
    sort.className = "sortieren";
    sort.setAttribute("aria-label", "Sortieren");
    sort.innerHTML = SORTIERUNG.map(([k, t]) => `<option value="${k}"${ui.sort === k ? " selected" : ""}>${t}</option>`).join("");
    sort.addEventListener("change", () => { ui.sort = sort.value; saveUi(); update(); });
    zeile.appendChild(sort);

    grid.innerHTML = "";
    if (!liste.length) {
      grid.innerHTML = `<div class="empty">Nichts gefunden. Weniger Wörter probieren oder Filter zurücksetzen. Ein Minus schließt aus, zum Beispiel „nudeln -feta“.</div>`;
      return;
    }
    liste.forEach(r => grid.appendChild(renderCard(r)));
  }

  input.addEventListener("input", (e) => {
    ui.search = e.target.value;
    saveUi();
    update();
  });

  update();
  return wrap;
}

// Kategorien kommen aus den Daten, nicht aus einer festen Liste. Taucht in
// rezepte.json ein neuer typ auf, erscheint er automatisch als Filter.
function typLabel(t) {
  if (!t) return "";
  return TYP_LABEL[t] || (String(t).charAt(0).toUpperCase() + String(t).slice(1));
}

function vorhandeneTypen() {
  const rang = t => (TYP_RANG[t] != null ? TYP_RANG[t] : 9);
  return [...new Set(RECIPES.map(r => r.typ).filter(Boolean))]
    .sort((a, b) => rang(a) - rang(b) || String(a).localeCompare(String(b), "de"));
}

function suchtext(r) {
  const zutaten = (r.zutaten || []).map(z => (z && z.name) ? z.name : "").join(" ");
  return `${r.name} ${(r.tags || []).join(" ")} ${zutaten}`.toLowerCase();
}

// Jedes Wort zählt einzeln, die Reihenfolge ist egal, ein Minus davor schließt aus.
// Umlaute und ue gelten als gleich, "Tomaten" findet auch "Tomate".
function suchNorm(s) {
  return String(s).toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss");
}

function suchWorte(eingabe) {
  return suchNorm(eingabe).split(/[\s,;]+/).map(w => {
    const ohne = /^[-–]/.test(w);
    const wort = w.replace(/^[-–]+/, "");
    return { ohne, wort: wort.length > 5 ? wort.replace(/n$/, "") : wort };
  }).filter(w => w.wort);
}

function filteredRecipes() {
  const worte = suchWorte(ui.search);
  const imNamen = r => worte.length > 0 && worte.every(w => w.ohne || suchNorm(r.name).includes(w.wort));
  const passt = r => {
    const text = suchNorm(suchtext(r));
    return worte.every(w => text.includes(w.wort) !== w.ohne);
  };
  return RECIPES.filter(r => {
    if (!ui.showRaus && r.status === "raus") return false;
    if (ui.typen.length && !ui.typen.includes(r.typ)) return false;
    if (worte.length && !passt(r)) return false;
    if (ui.kind && !kindIsstMit(r)) return false;
    if (ui.saison && !inSaison(r)) return false;
    if (ui.schnell) {
      const min = gesamtMinuten(r);
      if (min == null || min > SCHNELL_GRENZE) return false;
    }
    if (ui.tags.length) {
      const rtags = r.tags || [];
      const stufe = einordnung(r).stufe;
      if (!ui.tags.every(t => t === "Alltag" ? stufe === "alltag" : t === "Genuss" ? stufe === "genuss" : rtags.includes(t))) return false;
    }
    return true;
  }).sort((a, b) => {
    const name = a.name.localeCompare(b.name, "de");
    // Fehlt der Wert, kommt das Rezept ans Ende.
    const nach = (wert, richtung) => {
      const x = wert(a), y = wert(b);
      if (x == null || y == null) return (x == null) - (y == null) || name;
      return (x < y ? -1 : x > y ? 1 : 0) * richtung || name;
    };
    if (ui.sort === "zeit") return nach(gesamtMinuten, 1);
    if (ui.sort === "lange") return nach(r => istIso(r.gekocht_am) ? r.gekocht_am : null, 1);
    if (ui.sort === "eiweiss") return nach(r => Number(r.protein) || null, -1);
    return imNamen(b) - imNamen(a) || name;
  });
}

// Der farbige Streifen an der Karte steht für die Mahlzeit, nicht für Tags.
// Frühstück bernstein, Mittag petrol, Abend dunkelrot, Snack grün, Basis grau.
function mapCategory(r) {
  return r.typ || "";
}

// Zeiten. Wenn rezepte.json die Felder zeit_aktiv und zeit_gesamt mitbringt,
// gelten die. Sonst wird das Freitextfeld zeit gelesen:
// "15 Min. aktiv, 25 Min. Ofenzeit" ergibt 15 aktiv und 40 gesamt.
function minutenListe(text) {
  const treffer = [];
  const re = /(\d{1,3})\s*(?:bis|-|–)?\s*(\d{1,3})?\s*(min|std|stunde)/gi;
  let m;
  while ((m = re.exec(String(text || "")))) {
    const zahl = Number(m[2] || m[1]);
    treffer.push({ minuten: /^std|^stunde/i.test(m[3]) ? zahl * 60 : zahl, stelle: m.index, text: m[0] });
  }
  return treffer;
}

function aktivMinuten(r) {
  if (Number(r.zeit_aktiv) > 0) return Number(r.zeit_aktiv);
  const text = String(r.zeit || "");
  const treffer = minutenListe(text);
  if (!treffer.length) return null;
  const aktiv = treffer.find(t => /aktiv/i.test(text.slice(t.stelle, t.stelle + t.text.length + 8)));
  return aktiv ? aktiv.minuten : treffer[0].minuten;
}

function gesamtMinuten(r) {
  if (Number(r.zeit_gesamt) > 0) return Number(r.zeit_gesamt);
  const tage = /(\d+)\s*Tage?\b/i.exec(String(r.zeit || ""));
  if (tage) return Number(tage[1]) * 1440;
  const treffer = minutenListe(r.zeit);
  if (!treffer.length) return null;
  return treffer.reduce((a, t) => a + t.minuten, 0);
}

function zeitText(r) {
  if (Number(r.zeit_aktiv) > 0 || Number(r.zeit_gesamt) > 0) {
    const teile = [];
    if (Number(r.zeit_aktiv) > 0) teile.push(`${r.zeit_aktiv} Min aktiv`);
    if (Number(r.zeit_gesamt) > 0) teile.push(`${r.zeit_gesamt} Min gesamt`);
    return teile.join(", ");
  }
  return r.zeit || "";
}

// Salz pro Portion. Steht nur zur Verfügung, wenn rezepte.json das Feld salz_g
// mitbringt. Ohne Feld bleibt jede Aussage dazu eine Schätzung, deshalb null.
function salzWert(r) {
  const n = Number(r && r.salz_g);
  return isFinite(n) && n >= 0 && r.salz_g !== null && r.salz_g !== undefined && r.salz_g !== "" ? n : null;
}

function salzText(n) {
  return `${String(round1(n)).replace(".", ",")} g`;
}

function statusClass(status) {
  if (status === "stamm") return "stamm";
  if (status === "raus") return "out";
  return "candidate";
}
function statusText(status) {
  return String(status || "kandidat").toUpperCase();
}

function renderCard(r) {
  // Kein button-Element mehr, weil in der Fußzeile ein eigener Knopf sitzt und
  // ein Knopf im Knopf ungültiges Markup wäre.
  const card = document.createElement("div");
  card.className = "card card-button";
  card.setAttribute("role", "button");
  card.tabIndex = 0;
  const cat = mapCategory(r);
  if (cat) card.setAttribute("data-category", cat);

  // Kandidat ist der Normalfall und steht nur im Rezept selbst.
  const badges = statusClass(r.status) === "candidate" ? [] : [`<span class="badge status ${statusClass(r.status)}">${escapeHtml(statusText(r.status))}</span>`];
  if (r.typ) badges.push(`<span class="badge typ" data-typ="${escapeAttr(r.typ)}">${escapeHtml(typLabel(r.typ))}</span>`);
  if (r._geaendert) badges.push(`<span class="badge geaendert">GEÄNDERT</span>`);
  const ein = einordnung(r);
  if (ein.stufe === "genuss") badges.push(`<span class="badge genuss">GENUSS</span>`);
  else if (ein.stufe === "abstriche") badges.push(`<span class="badge abstriche">ABSTRICHE</span>`);
  if ((r.tags || []).includes("SPORT")) badges.push(`<span class="badge sport">SPORT</span>`);
  if (r.rest) badges.push(`<span class="badge rest">REST</span>`);
  if (r.urteil === "Highlight") badges.push(`<span class="badge gut">HIGHLIGHT</span>`);
  else if (r.urteil === "kommt wieder") badges.push(`<span class="badge gut">KOMMT WIEDER</span>`);
  if (inSaison(r)) badges.push(`<span class="badge saison">SAISON</span>`);
  if (r.prep && r.prep.geeignet) badges.push(`<span class="badge">PREP</span>`);
  const ab = abneigungen(r);
  if (ab.length) badges.push(`<span class="badge abneigung" title="${escapeAttr(abneigungText(ab))}">${escapeHtml(abneigungText(ab))}</span>`);

  const metrics = [];
  if (r.kcal) metrics.push(`<span class="metric"><strong>${escapeHtml(r.kcal)}</strong>&nbsp;kcal</span>`);
  if (r.protein) metrics.push(`<span class="metric"><strong>${escapeHtml(r.protein)}</strong>&nbsp;g Eiweiß</span>`);
  if (r.fett) metrics.push(`<span class="metric"><strong>${escapeHtml(r.fett)}</strong>&nbsp;g Fett</span>`);
  if (salzWert(r) != null) metrics.push(`<span class="metric"><strong>${escapeHtml(salzText(salzWert(r)))}</strong>&nbsp;Salz</span>`);
  if (ui.sort === "lange" && istIso(r.gekocht_am)) metrics.push(`<span class="metric">zuletzt ${escapeHtml(tagLabel(r.gekocht_am))}</span>`);
  if (zeitText(r)) metrics.push(`<span class="metric">${escapeHtml(zeitText(r))}</span>`);

  card.innerHTML = `
    <h3>${escapeHtml(r.name)}</h3>
    <div class="card-meta">${badges.join("")}</div>
    ${ein.stufe !== "alltag" && ein.abweichungen.length ? `<div class="card-abw">${escapeHtml(ein.abweichungen.join(" · "))}</div>` : ""}
    <div class="card-footer">
      <div class="metrics">${metrics.join("")}</div>
      <button class="card-plan" type="button" aria-label="${escapeAttr(r.name)} einplanen">+</button>
    </div>
  `;
  card.addEventListener("click", () => openDetail(r.id));
  card.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openDetail(r.id); }
  });
  card.querySelector(".card-plan").addEventListener("click", (e) => {
    e.stopPropagation();
    planSheetOeffnen(r.id);
  });
  return card;
}

// ---------- EINPLANEN AUS DEM KATALOG ----------

let planSheet = null;   // { recipeId, datum, kat, fassung, solo, ersetzen }

function planSheetOeffnen(recipeId, datum, kat, fassung) {
  const r = rezeptMitId(recipeId);
  if (!r) return;
  const vorschlag = KATEGORIE_KEYS.includes(r.typ) ? r.typ : "abendessen";
  planSheet = { recipeId, datum: datum || heuteIso(), kat: kat || vorschlag, fassung: fassung === "original" && hatOriginal(r) ? "original" : "" };
  scrollSperre(true);
  drawPlanSheet();
}

function planSheetSchliessen() {
  planSheet = null;
  const el = document.getElementById("plan-sheet");
  if (el) el.remove();
  if (!detail && !cook) scrollSperre(false);
}

function drawPlanSheet() {
  if (!planSheet) return;
  const r = rezeptMitId(planSheet.recipeId);
  if (!r) return planSheetSchliessen();

  // Scrollstände merken, das Blatt wird beim Umschalten neu aufgebaut.
  const altInhalt = document.querySelector("#plan-sheet .sheet-inhalt");
  const altTage = document.querySelector("#plan-sheet .sheet-tage");
  const standHoch = altInhalt ? altInhalt.scrollTop : 0;
  const standQuer = altTage ? altTage.scrollLeft : 0;

  let el = document.getElementById("plan-sheet");
  if (!el) {
    el = document.createElement("div");
    el.id = "plan-sheet";
    el.className = "sheet";
    document.body.appendChild(el);
    el.addEventListener("click", (e) => { if (e.target === el) planSheetSchliessen(); });
  }

  const start = new Date();
  const tage = [];
  for (let i = 0; i < 14; i++) tage.push(isoVon(plusTage(start, i)));

  const tag = tagObjekt(planSheet.datum, false);
  const belegt = mahlzeitSlots(tag, planSheet.kat).filter(slotGefuellt);
  const haupt = r.typ === "beilage" && !planSheet.ersetzen ? beilagenTraeger(belegt) : null;

  const seiten = beilagenVorschlag(r).standard.map(rezeptMitId).filter(Boolean);

  el.innerHTML = `
    <div class="sheet-inhalt">
      <div class="sheet-kopf">
        <div>
          <span class="label">Einplanen</span>
          <div class="sheet-titel">${escapeHtml(r.name)}</div>
        </div>
        <button type="button" class="back" aria-label="Schließen">&times;</button>
      </div>

      <span class="label" style="display:block;margin:16px 0 8px">Tag</span>
      <div class="sheet-tage">
        ${tage.map(iso => {
          const d = dateVon(iso);
          const t = plan.tage.find(x => x.datum === iso);
          const anzahl = t ? KATEGORIE_KEYS.filter(k => mahlzeitSlots(t, k).some(slotGefuellt)).length : 0;
          return `<button type="button" class="sheet-tag${iso === planSheet.datum ? " aktiv" : ""}" data-iso="${iso}">
            <span class="sheet-wt">${WOCHENTAG_KURZ[d.getDay()]}</span>
            <span class="sheet-nr">${d.getDate()}</span>
            <span class="sheet-punkte">${Array.from({ length: anzahl }).map(() => "<i></i>").join("")}</span>
          </button>`;
        }).join("")}
      </div>

      <span class="label" style="display:block;margin:16px 0 8px">Mahlzeit</span>
      <div class="segmented">
        ${KATEGORIEN.map(k => `<button type="button" data-kat="${k.key}"${k.key === planSheet.kat ? ' class="aktiv"' : ""}>${escapeHtml(k.label)}</button>`).join("")}
      </div>

      ${hatOriginal(r) ? `<span class="label" style="display:block;margin:16px 0 8px">Fassung</span>
      <div class="segmented">
        <button type="button" data-fassung=""${planSheet.fassung !== "original" ? ' class="aktiv"' : ""}>Angepasst</button>
        <button type="button" data-fassung="original"${planSheet.fassung === "original" ? ' class="aktiv"' : ""}>Original</button>
      </div>
      ${planSheet.fassung === "original" ? `<p class="small-note" style="margin:8px 0 0">Zutaten und Nährwerte des Ausgangsrezepts, die Einkaufsliste nimmt diese Fassung.</p>` : ""}` : ""}

      ${seiten.length ? `<span class="label" style="display:block;margin:16px 0 8px">Dazu</span>
      <div class="segmented">
        <button type="button" data-seiten=""${planSheet.solo ? "" : ' class="aktiv"'}>${escapeHtml(seiten.map(x => x.name).join(", "))}</button>
        <button type="button" data-seiten="ohne"${planSheet.solo ? ' class="aktiv"' : ""}>Ohne Beilagen</button>
      </div>` : ""}

      ${belegt.length ? `<span class="label" style="display:block;margin:16px 0 4px">Schon geplant</span>
      <p class="small-note" style="margin:0 0 8px">${escapeHtml(belegt.map(slotText).join(" + "))}</p>
      <div class="segmented">
        <button type="button" data-ersetzen=""${planSheet.ersetzen ? "" : ' class="aktiv"'}>Dazu</button>
        <button type="button" data-ersetzen="1"${planSheet.ersetzen ? ' class="aktiv"' : ""}>Ersetzen</button>
      </div>
      ${haupt ? `<p class="small-note" style="margin:8px 0 0">Kommt als Beilage zu ${escapeHtml(slotGericht(haupt))}.</p>` : ""}` : ""}

      <button class="btn primary full" type="button" id="sheet-ok" style="margin-top:16px">
        ${belegt.length ? (planSheet.ersetzen ? "Ersetzen: " : "Dazu: ") : "Einplanen: "}${escapeHtml(tagLabel(planSheet.datum))}, ${escapeHtml(katLabel(planSheet.kat))}
      </button>
    </div>
  `;

  const inhaltNeu = el.querySelector(".sheet-inhalt");
  const tageNeu = el.querySelector(".sheet-tage");
  if (inhaltNeu) inhaltNeu.scrollTop = standHoch;
  if (tageNeu) tageNeu.scrollLeft = standQuer;

  el.querySelector(".back").addEventListener("click", planSheetSchliessen);
  el.querySelectorAll("[data-iso]").forEach(b => {
    b.addEventListener("click", () => { planSheet.datum = b.dataset.iso; planSheet.ersetzen = false; drawPlanSheet(); });
  });
  el.querySelectorAll("[data-kat]").forEach(b => {
    b.addEventListener("click", () => { planSheet.kat = b.dataset.kat; planSheet.ersetzen = false; drawPlanSheet(); });
  });
  el.querySelectorAll("[data-fassung]").forEach(b => {
    b.addEventListener("click", () => { planSheet.fassung = b.dataset.fassung; drawPlanSheet(); });
  });
  el.querySelectorAll("[data-seiten]").forEach(b => {
    b.addEventListener("click", () => { planSheet.solo = !!b.dataset.seiten; drawPlanSheet(); });
  });
  el.querySelectorAll("[data-ersetzen]").forEach(b => {
    b.addEventListener("click", () => { planSheet.ersetzen = !!b.dataset.ersetzen; drawPlanSheet(); });
  });
  el.querySelector("#sheet-ok").addEventListener("click", () => {
    const ziel = tagObjekt(planSheet.datum, true);
    if (planSheet.ersetzen) mahlzeitSetzen(ziel, planSheet.kat, []);
    const neu = slotHinzu(ziel, planSheet.kat, { recipeId: planSheet.recipeId, fassung: planSheet.fassung || "", beilagen: planSheet.solo ? [] : null });
    savePlan();
    const wohin = `${tagLabel(planSheet.datum)}, ${katLabel(planSheet.kat)}`;
    kalenderAnker = isoVon(montagVon(dateVon(planSheet.datum)));
    gewaehltesDatum = planSheet.datum;
    planSheetSchliessen();
    pruefePlanBezuege();
    render();
    meldung(neu ? `Eingeplant für ${wohin}` : `Steht schon drin: ${wohin}`);
  });
}

// Kurze Rückmeldung am unteren Rand, verschwindet von allein.
function meldung(text) {
  const alt = document.getElementById("toast");
  if (alt) alt.remove();
  const el = document.createElement("div");
  el.id = "toast";
  el.className = "toast";
  el.textContent = text;
  document.body.appendChild(el);
  setTimeout(() => { if (el.parentNode) el.remove(); }, 2600);
}

// ---------- DETAIL ----------

function scrollSperre(an) {
  document.body.classList.toggle("locked", an);
}

function rezeptMitId(id) {
  return RECIPES.find(r => r.id === id) || null;
}

function detailRezept() {
  return detail ? rezeptMitId(detail.id) : null;
}

// Nur importierte Rezepte tragen ein Feld original mit der unangepassten
// Ausgangsversion. Umgeschaltet werden ausschließlich diese sechs Felder,
// alles andere am Rezept gilt weiter für die angepasste Fassung.
const ORIGINAL_FELDER = ["zutaten", "schritte", "kcal", "protein", "fett", "quelle"];

function hatOriginal(r) {
  return !!(r && r.original && typeof r.original === "object");
}

function variantenAnsicht(r, variante) {
  if (!hatOriginal(r) || variante !== "original") return r;
  const sicht = Object.assign({}, r);
  ORIGINAL_FELDER.forEach(f => {
    if (r.original[f] !== undefined) sicht[f] = r.original[f];
  });
  // Die Mengen des Originals gelten für die Portionszahl der Quelle. Fehlt sie
  // im Feld original, bleibt die Basis der angepassten Fassung stehen.
  const opor = Number(r.original.portionen);
  if (isFinite(opor) && opor > 0) sicht.basis = opor;
  sicht.portionen_real = null;
  sicht._variante = "original";
  return sicht;
}

// Eine Mahlzeit kann die Originalfassung tragen (slot.fassung === "original").
// Nur wirksam, wenn das Rezept ein Feld original hat.
function slotOriginal(slot) {
  if (!slot || slot.art !== "rezept" || slot.fassung !== "original") return false;
  return hatOriginal(rezeptMitId(slot.recipeId));
}

// Die Fassung, die für diese Mahlzeit zählt: Zutaten, Nährwerte, Portionsbasis.
function slotAnsicht(slot) {
  if (!slot || slot.art !== "rezept") return null;
  const r = rezeptMitId(slot.recipeId);
  if (!r) return null;
  return variantenAnsicht(r, slotOriginal(slot) ? "original" : "angepasst");
}

// Einordnung: Wie alltagstauglich ist ein Gericht? Kein Verbot,
// nur Sichtbarkeit. Stufen: alltag, abstriche, genuss. Steht im Rezept
// einordnung und abweichungen (Liste kurzer Stichworte), gilt das. Sonst wird
// abgeleitet: ausnahme ergibt genuss, die Tags salzig und verarbeitet ergeben
// abstriche. Die Originalfassung gilt als genuss, wenn original.einordnung fehlt.
const EINORDNUNG_STUFEN = ["alltag", "abstriche", "genuss"];

function einordnung(r) {
  let stufe;
  let abw;
  if (r && r._variante === "original") {
    const o = r.original || {};
    stufe = EINORDNUNG_STUFEN.includes(o.einordnung) ? o.einordnung : "genuss";
    abw = Array.isArray(o.abweichungen) ? o.abweichungen : [];
  } else {
    const tags = ((r && r.tags) || []).map(t => String(t).toLowerCase());
    const abgeleitet = [];
    if (tags.includes("salzig")) abgeleitet.push("Salz");
    if (tags.includes("verarbeitet")) abgeleitet.push("verarbeitet");
    stufe = EINORDNUNG_STUFEN.includes(r && r.einordnung) ? r.einordnung
      : (r && r.ausnahme ? "genuss" : (abgeleitet.length ? "abstriche" : "alltag"));
    abw = Array.isArray(r && r.abweichungen) ? r.abweichungen : abgeleitet;
  }
  return { stufe, abweichungen: abw.map(String) };
}

function einordnungLabel(stufe) {
  return stufe === "genuss" ? "Genuss" : stufe === "abstriche" ? "Mit Abstrichen" : "Alltag";
}

// Kasten für Detail, Mahlzeit und Wochenblatt. Bei alltag bleibt er leer.
function einordnungBox(r, opts) {
  const o = opts || {};
  const ein = einordnung(r);
  if (ein.stufe === "alltag" && !r._variante) return "";
  const teile = [];
  if (r._variante === "original") teile.push("Ausgangsrezept, Zutaten und Nährwerte wie in der Quelle.");
  else teile.push("Bewusst gewählt, kein Verbot.");
  if (ein.abweichungen.length) teile.push(`Abweichungen: ${ein.abweichungen.join(", ")}.`);
  if (o.leichter && r._variante !== "original" && r.leichter) teile.push(`Leichter gebaut: ${r.leichter}`);
  const titel = r._variante === "original" ? `Originalfassung, ${einordnungLabel(ein.stufe)}` : einordnungLabel(ein.stufe);
  return `<div class="note-box ${ein.stufe}" style="margin:${o.rand || "0 0 10px"}"><strong>${escapeHtml(titel)}</strong><p>${escapeHtml(teile.join(" "))}</p></div>`;
}

// Das ist die Fassung, die gerade auf dem Bildschirm steht. Kochmodus,
// Portionen und Zutaten kopieren hängen daran. Der Wochenplan hängt an der
// Fassung, die beim Einplanen gewählt wurde (slot.fassung).
function detailAnsicht() {
  const r = detailRezept();
  if (!r) return null;
  return variantenAnsicht(r, detail.variante);
}

function openDetail(idOderRezept) {
  const id = typeof idOderRezept === "string" ? idOderRezept : (idOderRezept && idOderRezept.id);
  const r = rezeptMitId(id);
  if (!r) return;
  detail = { id, portionen: ergiebigkeit(r), erledigt: new Set(), variante: "angepasst" };
  scrollSperre(true);
  drawDetail();
  const overlay = document.getElementById("overlay");
  overlay.scrollTop = 0;
}

function closeDetail() {
  detail = null;
  editor = null;
  const overlay = document.getElementById("overlay");
  overlay.classList.add("hidden");
  overlay.innerHTML = "";
  if (!cook) scrollSperre(false);
}

function drawDetail() {
  const basisRezept = detailRezept();
  if (!basisRezept) return;
  const r = detailAnsicht();
  const overlay = document.getElementById("overlay");
  overlay.classList.remove("hidden");

  const metaBadges = [`<span class="badge status ${statusClass(r.status)}">${escapeHtml(statusText(r.status))}</span>`];
  if (r.typ) metaBadges.push(`<span class="badge typ" data-typ="${escapeAttr(r.typ)}">${escapeHtml(typLabel(r.typ))}</span>`);
  if (r._geaendert) metaBadges.push(`<span class="badge geaendert">GEÄNDERT</span>`);
  if (zeitText(r)) metaBadges.push(`<span class="badge">${escapeHtml(zeitText(r))}</span>`);
  if (salzWert(r) != null) metaBadges.push(`<span class="badge">${escapeHtml(salzText(salzWert(r)))} Salz</span>`);
  if (r.geraete) metaBadges.push(`<span class="badge">${escapeHtml(r.geraete)}</span>`);

  // Eingeklappt liegt alles, was beim Kochen nicht in der Hand gebraucht wird.
  // Offen bleiben Umbauhinweis, Varianten und die eigene Notiz.
  const klapp = [];
  if (r.notiz) klapp.push(["Notiz", r.notiz]);
  if (r.notizen) klapp.push(["Ergänzt gegenüber dem Original", r.notizen]);
  if (r.rest) klapp.push(["Rest", String(r.rest)]);
  if (r.prep && r.prep.geeignet) {
    const teile = ["geeignet"];
    if (r.prep.haltbar_tage) teile.push(`${r.prep.haltbar_tage} Tage haltbar`);
    if (r.prep.aufwaermen) teile.push(String(r.prep.aufwaermen));
    if (r.prep.einfrierbar) teile.push("einfrierbar");
    klapp.push(["Meal Prep", teile.join(", ")]);
  }
  if (r.gekocht_am) klapp.push(["Zuletzt gekocht", String(r.gekocht_am) + (r.urteil ? `, ${r.urteil}` : "")]);
  if (typeof r.kind_isst === "boolean") klapp.push(["Kind", r.kind_isst ? "hat gegessen" : "hat nicht gegessen"]);
  if (r.portionen_real) klapp.push(["Tatsächliche Portionen", portionenText(r.portionen_real)]);
  if (r.quelle) klapp.push(["Quelle", String(r.quelle)]);

  overlay.innerHTML = `
    <div class="overlay-head">
      <button class="back" type="button" aria-label="Zurück">&larr;</button>
      <div class="overlay-head-aktionen">
        <button class="btn secondary klein" type="button" id="btn-plan">Einplanen</button>
        <button class="btn primary klein js-cook" type="button">Kochmodus</button>
      </div>
    </div>
    <h1 class="detail-title">${escapeHtml(r._variante === "original" && r.original && r.original.name ? r.original.name : r.name)}</h1>
    <div class="recipe-meta">${metaBadges.join("")}</div>
    ${hatOriginal(basisRezept) ? `<div class="segmented klein variante">
      <button type="button" data-variante="angepasst"${detail.variante !== "original" ? ' class="aktiv"' : ""}>Angepasst</button>
      <button type="button" data-variante="original"${detail.variante === "original" ? ' class="aktiv"' : ""}>Original</button>
    </div>
    <p class="small-note" style="margin:8px 0 14px">${detail.variante === "original"
      ? "Ausgangsrezept. In die Woche kommt es nur, wenn du beim Einplanen die Fassung Original wählst."
      : "Angepasste Fassung. Das Ausgangsrezept steht unter Original."}</p>` : ""}
    ${naehrwertZeile(r)}

    ${einordnungBox(r, { leichter: true })}
    ${abneigungen(r).length ? `<div class="warn-abneigung" style="margin-bottom:10px">Mag nicht alle: ${escapeHtml(abneigungText(abneigungen(r)))}</div>` : ""}
    ${beilagenZeileDetail(r)}
    ${r.varianten ? `<div class="note-box" style="margin-bottom:10px"><strong>Varianten</strong><p>${escapeHtml(r.varianten)}</p></div>` : ""}
    ${r.notiz_eigen ? `<div class="note-box eigen" style="margin-bottom:10px"><strong>Meine Notiz</strong><p>${escapeHtml(r.notiz_eigen)}</p></div>` : ""}

    ${klapp.length ? `<details class="klapp">
      <summary>Notizen, Quelle und Prep</summary>
      <div class="klapp-inhalt">
        ${klapp.map(([t, v]) => `<div class="klapp-zeile"><strong>${escapeHtml(t)}</strong><span>${escapeHtml(v)}</span></div>`).join("")}
      </div>
    </details>` : ""}

    <span class="label" style="display:block;margin:22px 0 8px">Portionen</span>
    <div class="portions" style="margin-bottom:24px">
      <span class="small-note" style="margin:0">Rezeptbasis ${escapeHtml(r.basis || 2)}${r.portionen_real ? `, gemessen ${escapeHtml(portionenText(r.portionen_real))}` : ""}</span>
      ${r.feste_menge ? `<strong>${escapeHtml(festeMengeName(r))}</strong>` : `<div class="portion-control">
        <button type="button" data-d="-1" aria-label="Weniger Portionen">−</button>
        <span class="portion-value">${escapeHtml(portionenText(detail.portionen))}</span>
        <button type="button" data-d="1" aria-label="Mehr Portionen">+</button>
      </div>`}
    </div>

    <span class="label" style="display:block;margin-bottom:4px">Zutaten</span>
    <p class="small-note" style="margin-top:0">Antippen streicht eine Zutat durch.</p>
    <ul class="ingredients" id="zutaten-list" style="margin-bottom:24px"></ul>

    <span class="label" style="display:block;margin-bottom:8px">Zubereitung</span>
    <ol class="steps" id="schritte-liste" style="margin-bottom:28px"></ol>

    <div class="detail-actions">
      <button class="btn secondary full" type="button" id="btn-copy">Zutaten kopieren</button>
      <button class="btn secondary full" type="button" id="btn-edit">Anpassen</button>
    </div>
  `;

  overlay.querySelector(".back").addEventListener("click", closeDetail);
  overlay.querySelectorAll("[data-variante]").forEach(b => {
    b.addEventListener("click", () => {
      if (detail.variante === b.dataset.variante) return;
      detail.variante = b.dataset.variante;
      detail.portionen = ergiebigkeit(detailAnsicht());
      detail.erledigt = new Set();
      drawDetail();
    });
  });
  overlay.querySelector("#btn-edit").addEventListener("click", () => {
    // Bearbeitet wird immer die angepasste Fassung, nie das Original.
    detail.variante = "angepasst";
    editorOeffnen(r.id);
  });
  overlay.querySelectorAll("[data-beilage]").forEach(b => b.addEventListener("click", () => openDetail(b.dataset.beilage)));
  overlay.querySelector("#btn-plan").addEventListener("click", () => planSheetOeffnen(r.id, undefined, undefined, detail.variante));

  overlay.querySelectorAll(".portion-control button").forEach(b => {
    b.addEventListener("click", () => {
      const d = parseInt(b.dataset.d, 10);
      detail.portionen = Math.min(20, Math.max(0.5, detail.portionen + d * 0.5));
      overlay.querySelector(".portion-value").textContent = portionenText(detail.portionen);
      drawZutaten();
    });
  });

  overlay.querySelector("#btn-copy").addEventListener("click", (e) => {
    const factor = detail.portionen / ergiebigkeit(r);
    const lines = (r.zutaten || []).map(z => zutatLine(z, factor));
    copyToClipboard(lines.join("\n"), e.currentTarget, "Zutaten kopieren");
  });

  // Die Kopfzeile bleibt beim Scrollen stehen, der Kochmodus ist also immer erreichbar.
  overlay.querySelectorAll(".js-cook").forEach(b => {
    b.addEventListener("click", () => openCookMode(r, detail.portionen));
  });

  drawZutaten();
}

function beilagenZeileDetail(r) {
  const v = beilagenVorschlag(r);
  if (!v.standard.length && !v.alternativ.length) return "";
  const knopf = id => `<button type="button" class="chip" data-beilage="${escapeAttr(id)}">${escapeHtml(rezeptMitId(id).name)}</button>`;
  return `<div class="beilagen-detail">
    <span class="label">Dazu</span>
    <div class="mahlzeit-chips">${v.standard.map(knopf).join("")}</div>
    ${v.alternativ.length ? `<span class="label">Oder stattdessen</span><div class="mahlzeit-chips">${v.alternativ.map(knopf).join("")}</div>` : ""}
    <p class="small-note" style="margin:4px 0 0">Im Plan lassen sich Beilagen tauschen und aufteilen. Der Kochmodus aus dem Plan kocht sie mit.</p>
  </div>`;
}

function naehrwertZeile(r) {
  const werte = [];
  if (r.kcal) werte.push(`<span class="metric"><strong>${escapeHtml(r.kcal)}</strong>&nbsp;kcal</span>`);
  if (r.protein) werte.push(`<span class="metric"><strong>${escapeHtml(r.protein)}</strong>&nbsp;g Eiweiß</span>`);
  if (r.fett) werte.push(`<span class="metric"><strong>${escapeHtml(r.fett)}</strong>&nbsp;g Fett</span>`);
  if (salzWert(r) != null) werte.push(`<span class="metric"><strong>${escapeHtml(salzText(salzWert(r)))}</strong>&nbsp;Salz</span>`);
  if (!werte.length) return "";
  return `<div class="metrics" style="margin-bottom:16px">${werte.join("")}</div>`;
}

function drawZutaten() {
  const r = detailAnsicht();
  if (!r) return;
  const factor = detail.portionen / ergiebigkeit(r);
  const el = document.getElementById("zutaten-list");
  if (!el) return;
  document.getElementById("schritte-liste").innerHTML = (r.schritte || [])
    .map(s => `<li><p>${escapeHtml(schrittTextFuer(s, factor))}</p></li>`).join("");
  el.innerHTML = (r.zutaten || []).map((z, i) => {
    const done = detail.erledigt.has(i) ? " done" : "";
    return `<li class="tapbar${done}" data-i="${i}"><span>${escapeHtml(z && z.name)}</span><span class="amount">${escapeHtml(zutatLine(z, factor, true))}</span></li>`;
  }).join("");
  el.querySelectorAll("li").forEach(li => {
    li.addEventListener("click", () => {
      const i = parseInt(li.dataset.i, 10);
      if (detail.erledigt.has(i)) detail.erledigt.delete(i);
      else detail.erledigt.add(i);
      li.classList.toggle("done");
    });
  });
}

// Mengen, die man abmessen kann: Umgerechnetes in Gramm und ml wird gerundet,
// Löffel und Stücke stehen als Bruch da. ⅔ statt 0,7 und 265 g statt 266,7 g.
const BRUECHE = [[0, ""], [1 / 4, "¼"], [1 / 3, "⅓"], [1 / 2, "½"], [2 / 3, "⅔"], [3 / 4, "¾"], [1, ""]];

function mengeZahl(n, einheit, umgerechnet) {
  const komma = x => String(round1(x)).replace(".", ",");
  if (["g", "ml", "kg", "l"].includes(einheit)) {
    if (!umgerechnet || einheit === "kg" || einheit === "l") return komma(n);
    if (n >= 100) return String(Math.round(n / 5) * 5);
    return n >= 10 ? String(Math.round(n)) : komma(n);
  }
  if (n >= 10) return String(Math.round(n));
  if (n <= 0) return "0";
  if (n < 0.19) return "⅛";
  const ganz = Math.floor(n);
  const naechster = BRUECHE.reduce((a, b) => (Math.abs(b[0] - (n - ganz)) < Math.abs(a[0] - (n - ganz)) ? b : a));
  const voll = ganz + (naechster[0] === 1 ? 1 : 0);
  return (voll || !naechster[1] ? String(voll) : "") + naechster[1];
}

// Mengen im Schritttext gehen mit den Portionen mit. Zwei Ausnahmen: Wasser zum
// Dampfgaren richtet sich nach der Garzeit, sonst kocht der Topf trocken. Und
// was je Stück gilt ("Eine Toastscheibe mit ½ EL"), bleibt auch.
const TEXT_MENGE = /(\d+(?:[.,]\d+)?)?([½¼¾⅓⅔])?(\s?)(g|ml|EL|TL|kg|l)(?![a-zäöüß])/g;

function schrittTextFuer(s, factor) {
  const text = schrittText(s);
  const f = factor * ((s && s.faktor) || 1);
  if (Math.abs(f - 1) < 0.001) return text;
  const dampf = /varoma|dampfgar|dämpf/i.test(text);
  return text.replace(TEXT_MENGE, (alles, zahl, bruch, luecke, einheit, stelle) => {
    if (!zahl && !bruch) return alles;
    if (dampf && /^\s+Wasser\b/.test(text.slice(stelle + alles.length))) return alles;
    if (/(?:^|[.:;]\s+|,\s+)(?:eine?n?|jede[nsmr]?)\s[^.;:]*$|\b(?:je|pro)\s[^.;:]*$/i.test(text.slice(0, stelle))) return alles;
    const n = Number((zahl || "0").replace(",", ".")) + (bruch ? BRUECHE.find(b => b[1] === bruch)[0] : 0);
    return mengeZahl(n * f, einheit, true) + luecke + einheit;
  });
}

function zutatLine(z, factor, onlyMenge) {
  if (!z) return "";
  let menge = "";
  if (z.menge != null && z.menge !== "" && !isNaN(Number(z.menge))) {
    // Wasser zum Dampfgaren bleibt gleich, siehe schrittTextFuer.
    const f = /^Wasser\b.*Varoma/i.test(z.name || "") ? 1 : factor;
    menge = `${mengeZahl(Number(z.menge) * f, z.einheit, f !== 1)}${z.einheit ? " " + z.einheit : ""}`;
  } else {
    menge = z.einheit || "";
  }
  if (onlyMenge) return menge;
  return `${menge ? menge + " " : ""}${z.name || ""}`.trim();
}

// Wie viele Portionen kommen bei den Mengen aus der Datei wirklich heraus.
// Sobald portionen_real gemessen ist, gilt der Wert, sonst die Rezeptbasis.
function ergiebigkeit(r) {
  const real = Number(r && r.portionen_real);
  if (isFinite(real) && real > 0) return real;
  return (r && r.basis) || 2;
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

// ---------- REZEPT ANPASSEN ----------

const EINHEITEN = ["g", "ml", "Stück", "EL", "TL", "Bund", "Scheiben", ""];

function editorOeffnen(id) {
  const r = rezeptMitId(id);
  if (!r) return;
  editor = {
    id,
    basis: r.basis || 2,
    zutaten: (r.zutaten || []).map(z => ({
      menge: z.menge == null ? "" : z.menge,
      einheit: z.einheit || "",
      name: z.name || ""
    })),
    schritte: (r.schritte || []).slice(),   // Originalform, für den Erhalt der Verweise
    notiz_eigen: r.notiz_eigen || ""
  };
  scrollSperre(true);
  drawEditor();
  document.getElementById("overlay").scrollTop = 0;
}

function editorAbbrechen() {
  editor = null;
  if (detail) drawDetail();
  else closeDetail();
}

function drawEditor() {
  if (!editor) return;
  const roh = ROH_RECIPES.find(x => x.id === editor.id);
  const r = rezeptMitId(editor.id);
  const overlay = document.getElementById("overlay");
  overlay.classList.remove("hidden");

  overlay.innerHTML = `
    <div class="overlay-head">
      <button class="back" type="button" aria-label="Abbrechen">&larr;</button>
      <span class="label">Anpassen</span>
    </div>
    <h1 class="detail-title">${escapeHtml(r.name)}</h1>
    <p class="small-note">
      Änderungen liegen nur auf diesem Gerät und legen sich über ${escapeHtml(DATA_FILE)}.
      Im Reiter Daten kannst du sie als vollständige Datei herunterladen oder als kurzen Textblock in den Chat geben.
    </p>

    <span class="label" style="display:block;margin:20px 0 8px">Rezeptbasis</span>
    <div class="portions" style="margin-bottom:20px">
      <span class="small-note" style="margin:0">Für wie viele Portionen gelten die Mengen</span>
      <div class="portion-control">
        <button type="button" data-basis="-1" aria-label="Weniger">−</button>
        <span class="portion-value">${editor.basis}</span>
        <button type="button" data-basis="1" aria-label="Mehr">+</button>
      </div>
    </div>

    <span class="label" style="display:block;margin-bottom:8px">Zutaten</span>
    <div class="edit-zutaten">
      ${editor.zutaten.map((z, i) => `
        <div class="edit-zeile" data-i="${i}">
          <input class="edit-menge" type="text" inputmode="decimal" value="${escapeAttr(z.menge)}" aria-label="Menge" placeholder="Menge">
          <select class="edit-einheit" aria-label="Einheit">
            ${EINHEITEN.concat(EINHEITEN.includes(z.einheit) ? [] : [z.einheit]).map(e =>
              `<option value="${escapeAttr(e)}"${e === z.einheit ? " selected" : ""}>${escapeHtml(e || "ohne")}</option>`).join("")}
          </select>
          <input class="edit-name" type="text" value="${escapeAttr(z.name)}" aria-label="Zutat" placeholder="Zutat">
          <button type="button" class="edit-weg" data-weg="${i}" aria-label="Zutat entfernen">×</button>
        </div>`).join("")}
    </div>
    <button class="btn secondary full" type="button" id="edit-plus" style="margin-top:10px">+ Zutat</button>

    <span class="label" style="display:block;margin:24px 0 8px">Zubereitung</span>
    <p class="small-note" style="margin-top:0">Ein Schritt pro Zeile. Leere Zeilen fallen weg.</p>
    <textarea id="edit-schritte" class="edit-flaeche" aria-label="Zubereitungsschritte">${escapeHtml(editor.schritte.map(schrittText).join("\n"))}</textarea>

    <span class="label" style="display:block;margin:24px 0 8px">Meine Notiz</span>
    <textarea id="edit-notiz" aria-label="Eigene Notiz" placeholder="Was beim nächsten Mal anders soll">${escapeHtml(editor.notiz_eigen)}</textarea>

    <div class="detail-actions" style="margin-top:24px">
      <button class="btn secondary full" type="button" id="edit-abbruch">Abbrechen</button>
      <button class="btn primary full" type="button" id="edit-speichern">Speichern</button>
    </div>
    ${patches[editor.id] ? `<button class="btn secondary full" type="button" id="edit-reset" style="margin-top:10px">Auf ${escapeHtml(DATA_FILE)} zurücksetzen</button>` : ""}
    <p class="small-note">Original: ${escapeHtml((roh && (roh.zutaten || []).length) || 0)} Zutaten, ${escapeHtml((roh && (roh.schritte || []).length) || 0)} Schritte.</p>
  `;

  const uebernehmen = () => {
    overlay.querySelectorAll(".edit-zeile").forEach(zeile => {
      const i = parseInt(zeile.dataset.i, 10);
      if (!editor.zutaten[i]) return;
      editor.zutaten[i].menge = zeile.querySelector(".edit-menge").value.trim();
      editor.zutaten[i].einheit = zeile.querySelector(".edit-einheit").value;
      editor.zutaten[i].name = zeile.querySelector(".edit-name").value;
    });
    // Unveränderte Zeilen behalten ihre Zutatenverweise, geänderte werden
    // wieder zu reinem Text.
    const alteSchritte = editor.schritte;
    editor.schritte = overlay.querySelector("#edit-schritte").value
      .split(/\n/).map(x => x.trim()).filter(Boolean)
      .map((zeile, i) => {
        const alt = alteSchritte[i];
        if (alt && typeof alt === "object" && schrittText(alt) === zeile) return alt;
        const passend = alteSchritte.find(a => schrittText(a) === zeile);
        return passend && typeof passend === "object" ? passend : zeile;
      });
    editor.notiz_eigen = overlay.querySelector("#edit-notiz").value.trim();
  };

  overlay.querySelector(".back").addEventListener("click", editorAbbrechen);
  overlay.querySelector("#edit-abbruch").addEventListener("click", editorAbbrechen);

  overlay.querySelectorAll("[data-basis]").forEach(b => {
    b.addEventListener("click", () => {
      uebernehmen();
      editor.basis = Math.min(20, Math.max(1, editor.basis + parseInt(b.dataset.basis, 10)));
      drawEditor();
    });
  });

  overlay.querySelectorAll("[data-weg]").forEach(b => {
    b.addEventListener("click", () => {
      uebernehmen();
      editor.zutaten.splice(parseInt(b.dataset.weg, 10), 1);
      drawEditor();
    });
  });

  overlay.querySelector("#edit-plus").addEventListener("click", () => {
    uebernehmen();
    editor.zutaten.push({ menge: "", einheit: "g", name: "" });
    drawEditor();
  });

  overlay.querySelector("#edit-speichern").addEventListener("click", () => {
    uebernehmen();
    editorSpeichern();
  });

  const reset = overlay.querySelector("#edit-reset");
  if (reset) {
    reset.addEventListener("click", () => {
      if (!confirm("Alle eigenen Änderungen an diesem Rezept verwerfen?")) return;
      patchLoeschen(editor.id);
      editor = null;
      drawDetail();
      render();
    });
  }
}

// Gespeichert wird nur, was wirklich vom Original abweicht. Damit bleibt der
// Patch klein und eine neue rezepte.json überschreibt unveränderte Felder.
function editorSpeichern() {
  const roh = ROH_RECIPES.find(x => x.id === editor.id);
  if (!roh) return;

  const zutaten = editor.zutaten
    .filter(z => String(z.name || "").trim())
    .map(z => {
      const zahl = String(z.menge).replace(",", ".").trim();
      return {
        menge: zahl === "" || isNaN(Number(zahl)) ? null : Number(zahl),
        einheit: z.einheit || "",
        name: String(z.name).trim()
      };
    });

  const felder = {};
  const gleich = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  if (!gleich(zutaten, roh.zutaten || [])) felder.zutaten = zutaten;
  if (!gleich(editor.schritte, roh.schritte || [])) felder.schritte = editor.schritte;
  if (editor.basis !== (roh.basis || 2)) felder.basis = editor.basis;
  if (editor.notiz_eigen) felder.notiz_eigen = editor.notiz_eigen;

  // Felder, die jetzt wieder dem Original entsprechen, fallen aus dem Patch.
  const alt = patches[editor.id] || {};
  const zusammen = {};
  ["zutaten", "schritte", "basis", "notiz_eigen"].forEach(f => {
    zusammen[f] = felder[f] !== undefined ? felder[f] : undefined;
  });
  ["portionen_real"].forEach(f => {
    if (alt[f] !== undefined) zusammen[f] = alt[f];
  });

  patches[editor.id] = {};
  savePatches();
  patchSetzen(editor.id, zusammen);

  const id = editor.id;
  editor = null;
  if (detail) detail.id = id;
  drawDetail();
  render();
}

// ---------- SCHRITTE ----------

// Ein Schritt ist entweder ein Text wie bisher oder ein Objekt
// { text, zutaten: [...] }. In der Liste zutaten stehen entweder die Positionen
// der Zutat (0 für die erste) oder ihr Feld ref, sonst ihr Name.
function schrittText(s) {
  if (typeof s === "string") return s;
  return s && typeof s === "object" ? String(s.text || "") : "";
}

function schrittRefs(s) {
  if (!s || typeof s !== "object" || !Array.isArray(s.zutaten)) return null;
  return s.zutaten;
}

function zutatZuRef(r, ref) {
  const liste = r.zutaten || [];
  if (typeof ref === "number") return liste[ref] || null;
  const gesucht = normName(ref);
  if (!gesucht) return null;
  return liste.find(z => z && (normName(z.ref) === gesucht || normName(z.name) === gesucht)) || null;
}

// ---------- KOCHMODUS ----------

// cook.i: -1 ist die Vorbereitung, danach 0 bis n-1 die Schritte.
// cook.ansicht: "schritt", "zutaten" oder "uebersicht". Auf dem iPad stehen die
// Zutaten immer links und die Schritte rechts, auf dem Handy sind es Reiter.
// Fortschritt wird gespeichert, damit ein versehentliches Schließen nichts kostet.
const LS_KOCH = "futterassi_koch_v1";
const KOCH_MERKEN_STUNDEN = 12;

function kochSchluessel(r) {
  return `${r.id}|${r._variante || ""}|${r._beilagenKey || ""}`;
}

function kochStandLaden(r) {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_KOCH));
    if (!raw || raw.key !== kochSchluessel(r)) return null;
    if (Date.now() - (raw.zeit || 0) > KOCH_MERKEN_STUNDEN * 3600000) return null;
    return raw;
  } catch (e) {
    return null;
  }
}

function kochStandSpeichern() {
  if (!cook) return;
  speichern(LS_KOCH, {
    key: kochSchluessel(cook.recipe),
    i: cook.i,
    portionen: cook.portionen,
    bereit: [...cook.bereit],
    drin: [...cook.drin],
    zeit: Date.now()
  });
}

function openCookMode(r, portionen) {
  const el = document.createElement("div");
  el.className = "cook fullscreen";
  document.body.appendChild(el);
  const stand = kochStandLaden(r);
  const gesamt = (r.schritte || []).length;
  const fortsetzen = stand && stand.i >= 0 && stand.i < gesamt && (!portionen || stand.portionen === portionen);
  cook = {
    el, recipe: r,
    i: fortsetzen ? stand.i : -1,
    portionen: portionen || ergiebigkeit(r),
    ansicht: "schritt",
    bereit: new Set(fortsetzen ? stand.bereit || [] : []),
    drin: new Set(fortsetzen ? stand.drin || [] : []),
    fortgesetzt: !!fortsetzen,
    // Welche Zutat in welchen Schritten gebraucht wird, für die Liste links.
    nutzung: (r.schritte || []).map(s => schrittZutatenMitAnteil(r, s)),
    touch: null
  };
  scrollSperre(true);
  wakeLockAn();

  // Geblättert wird nur bei einem klar waagerechten Wisch über den Schritt.
  // Schräges Scrollen hat sonst mitten im Lesen den Schritt gewechselt.
  el.addEventListener("touchstart", (e) => {
    const p = e.touches.length === 1 && e.target.closest(".koch-rechts") ? e.touches[0] : null;
    cook.touch = p && { x: p.clientX, y: p.clientY };
  }, { passive: true });
  el.addEventListener("touchend", (e) => {
    if (!cook || !cook.touch) return;
    const dx = e.changedTouches[0].clientX - cook.touch.x;
    const dy = e.changedTouches[0].clientY - cook.touch.y;
    cook.touch = null;
    if (Math.abs(dx) < 80 || Math.abs(dx) < 3 * Math.abs(dy) || cook.ansicht !== "schritt" || cook.i < 0) return;
    if (dx < 0) schrittVor(); else schrittZurueck();
  }, { passive: true });

  drawCook();
}

function closeCook() {
  if (!cook) return;
  kochStandSpeichern();
  cook.el.remove();
  cook = null;
  if (!timers.length) wakeLockAus();
  zeichneTimer();
  if (!detail) scrollSperre(false);
}

// Mengen im Schritt: Zutat aus der Liste, auf die Portionen umgerechnet. Steht
// am Verweis ein anteil (0,5 für die Hälfte), wird nur dieser Teil gezeigt.
function kochMenge(z, factor, anteil) {
  const f = factor * (anteil || 1);
  const menge = zutatLine(z, f, true);
  if (anteil && anteil < 1 && z.menge != null) return `${menge} (von ${zutatLine(z, factor, true)})`;
  return menge;
}

// Beim Kochen mit Beilagen bekommt jede Beilage in der Zutatenliste eine Überschrift.
function kochGruppenKopf(r, idx) {
  const zl = r.zutaten || [];
  const g = zl[idx] && zl[idx].gruppe;
  if (!g || (idx > 0 && zl[idx - 1] && zl[idx - 1].gruppe === g)) return "";
  return `<p class="koch-gruppe">${escapeHtml(g)}</p>`;
}

function kochZutatZeile(z, factor, key, haken, anteil) {
  const teil = anteil && anteil < 1 && z.menge != null;
  const menge = zutatLine(z, factor * (teil ? anteil : 1), true);
  return `<button type="button" class="koch-zutat${haken ? " haken" : ""}" data-key="${escapeAttr(key)}" aria-pressed="${haken}">
    <span class="koch-box">${haken ? "✓" : ""}</span>
    <span class="koch-name">${escapeHtml(z.name || "")}</span>
    <span class="koch-menge">${escapeHtml(menge || "")}${teil ? `<small>von ${escapeHtml(zutatLine(z, factor, true))}</small>` : ""}</span>
  </button>`;
}

// Linke Spalte: alle Zutaten. Beim Vorbereiten zum Abhaken, danach sind die für
// den aktuellen Schritt hervorgehoben und die verbrauchten blass.
function kochZutatenListe(r, factor) {
  return (r.zutaten || []).map((z, idx) => {
    const kopf = kochGruppenKopf(r, idx);
    if (cook.i < 0) return kopf + kochZutatZeile(z, factor, String(idx), cook.bereit.has(String(idx)));
    const jetzt = cook.nutzung[cook.i].find(n => n.idx === idx);
    if (jetzt) {
      const key = `${cook.i}:${idx}`;
      return kopf + kochZutatZeile(z, factor, key, cook.drin.has(key), jetzt.anteil).replace('class="koch-zutat', 'class="koch-zutat jetzt');
    }
    const war = cook.nutzung.slice(0, cook.i).some(s => s.some(n => n.idx === idx));
    const kommt = cook.nutzung.slice(cook.i + 1).some(s => s.some(n => n.idx === idx));
    return kopf + `<div class="koch-zutat${war && !kommt ? " vorbei" : ""}"><span class="koch-box leer"></span>
      <span class="koch-name">${escapeHtml(z && z.name)}</span><span class="koch-menge">${escapeHtml(zutatLine(z, factor, true))}</span></div>`;
  }).join("");
}

function kochOffenText() {
  const alle = (cook.recipe.zutaten || []).length;
  const offen = alle - cook.bereit.size;
  return offen > 0 ? `Bereitstellen und abhaken, noch ${offen} von ${alle}` : "Alles da";
}

// Verkleinert die Schrift einer Spalte so weit, bis alles ohne Scrollen passt.
// Auf dem Handy nur ein wenig, dort bleibt Lesbarkeit wichtiger.
function kochPassen() {
  if (!cook) return;
  const breit = window.matchMedia(KOCH_BREIT).matches;
  cook.el.querySelectorAll(".cook-scroll").forEach(sp => {
    const kleinst = breit ? 0.3 : 0.7;
    let k = 1;
    sp.style.setProperty("--k", k);
    while (sp.clientHeight && sp.scrollHeight > sp.clientHeight + 1 && k > kleinst) {
      k = Math.round((k - 0.05) * 100) / 100;
      sp.style.setProperty("--k", k);
    }
  });
}
const KOCH_BREIT = "(min-width: 760px) and (min-height: 600px)";
window.addEventListener("resize", kochPassen);

function drawCook() {
  if (!cook) return;
  const r = cook.recipe;
  const steps = r.schritte || [];
  const gesamt = steps.length;
  const factor = cook.portionen / ergiebigkeit(r);
  const vorbereitung = cook.i < 0;
  const aktText = !vorbereitung && gesamt ? schrittTextFuer(steps[cook.i], factor) : "";
  // Beim Neuzeichnen bleibt jede Spalte dort stehen, wo sie war.
  const seite = `${cook.i}|${cook.ansicht}`;
  const stand = sel => { const x = cook.el.querySelector(sel); return x ? x.scrollTop : 0; };
  const obenLinks = stand(".koch-links"), obenRechts = cook.seite === seite ? stand(".koch-rechts") : 0;
  cook.seite = seite;

  let rechts;
  if (cook.ansicht === "uebersicht" || vorbereitung) {
    rechts = `<ol class="koch-uebersicht">${steps.map((s, i) => `<li><button type="button" data-sprung="${i}" class="${i === cook.i ? "aktiv" : ""}${i < cook.i ? " erledigt" : ""}">
        <span class="koch-nr">${i + 1}</span><span>${kochTextHtml(schrittTextFuer(s, factor))}</span></button></li>`).join("")}</ol>`;
  } else {
    const treffer = cook.nutzung[cook.i] || [];
    const lang = aktText.length > 150 ? " lang" : aktText.length > 90 ? " mittel" : "";
    rechts = `<p class="koch-text${lang}">${kochTextHtml(aktText)}</p>
      ${treffer.length ? `<div class="koch-liste koch-im-schritt">${treffer.map(t => {
        const key = `${cook.i}:${t.idx}`;
        return kochZutatZeile(t.z, factor, key, cook.drin.has(key), t.anteil);
      }).join("")}</div>` : ""}
      ${cook.i < gesamt - 1 ? `<p class="koch-naechster"><span>Als Nächstes</span>${escapeHtml(schrittTextFuer(steps[cook.i + 1], factor))}</p>` : `<p class="koch-naechster"><span>Letzter Schritt</span>Danach fragt die App kurz, wie viele Portionen herausgekommen sind.</p>`}`;
  }

  const zeigtLinks = cook.ansicht === "zutaten" || (vorbereitung && cook.ansicht === "schritt");
  const reiter = (ansicht, text, an) => `<button class="cook-pill${an ? " an" : ""}" type="button" data-ansicht="${ansicht}" aria-pressed="${an}">${text}</button>`;
  const weiterText = vorbereitung ? "Los geht's" : cook.ansicht !== "schritt" ? "Zum Schritt" : cook.i < gesamt - 1 ? "Weiter" : "Fertig";

  cook.el.classList.toggle("zeigt-links", zeigtLinks);
  cook.el.classList.toggle("vorbereiten", vorbereitung);
  cook.el.classList.toggle("viele", (r.zutaten || []).length > 14);
  cook.el.innerHTML = `
    <div class="koch-oben">
      <button class="cook-close" type="button" aria-label="Kochmodus schließen">&times;</button>
      <div class="cook-title">${escapeHtml(r.name)}<small>${escapeHtml(portionenText(cook.portionen))} Portionen${r._variante === "original" ? " · Original" : ""}${cook.fortgesetzt ? ` · <button type="button" class="koch-vonvorn">fortgesetzt, von vorn?</button>` : ""}</small></div>
    </div>
    <div class="koch-reiter${vorbereitung ? " vorbereiten" : ""}">
      ${reiter("zutaten", "Zutaten", zeigtLinks)}
      ${vorbereitung ? "" : reiter("schritt", `Schritt ${cook.i + 1} / ${gesamt}`, cook.ansicht === "schritt")}
      ${reiter("uebersicht", "Alle Schritte", cook.ansicht === "uebersicht")}
    </div>
    <div class="koch-leiste">${steps.map((s, i) => `<button type="button" data-sprung="${i}" class="${i === cook.i ? "aktiv" : i < cook.i ? "erledigt" : ""}" aria-label="Schritt ${i + 1}">${i + 1}</button>`).join("")}</div>
    <div class="koch-timerfeld">${timerZeile(vorbereitung ? "" : aktText)}</div>
    <div class="cook-scroll koch-links">
      ${vorbereitung ? `<p class="koch-kopf">Vorbereiten</p><p class="koch-hinweis">${kochOffenText()}</p>` : ""}
      <div class="koch-liste">${kochZutatenListe(r, factor)}</div>
    </div>
    <div class="cook-scroll koch-rechts">${rechts}</div>
    <div class="cook-actions">
      <button class="btn secondary" type="button" id="cook-prev" ${vorbereitung && cook.ansicht === "schritt" ? "disabled" : ""}>Zurück</button>
      <button class="btn primary" type="button" id="cook-next">${weiterText}</button>
    </div>
  `;
  kochPassen();
  cook.el.querySelector(".koch-links").scrollTop = obenLinks;
  cook.el.querySelector(".koch-rechts").scrollTop = obenRechts;

  const q = sel => cook.el.querySelector(sel);
  q(".cook-close").addEventListener("click", closeCook);
  cook.el.querySelectorAll("[data-ansicht]").forEach(b => b.addEventListener("click", () => {
    cook.ansicht = cook.i < 0 && b.dataset.ansicht === "zutaten" ? "schritt" : b.dataset.ansicht;
    drawCook();
  }));
  cook.el.querySelectorAll("[data-sprung]").forEach(b => b.addEventListener("click", () => {
    cook.i = parseInt(b.dataset.sprung, 10);
    cook.ansicht = "schritt";
    cook.fortgesetzt = false;
    kochStandSpeichern();
    drawCook();
  }));
  cook.el.querySelectorAll(".koch-zutat[data-key]").forEach(b => b.addEventListener("click", () => {
    const menge = vorbereitung ? cook.bereit : cook.drin;
    const key = b.dataset.key;
    const an = !menge.has(key);
    if (an) menge.add(key); else menge.delete(key);
    kochStandSpeichern();
    // Nur den Haken setzen, nichts neu bauen: So bleibt die Seite ruhig stehen.
    cook.el.querySelectorAll(".koch-zutat[data-key]").forEach(z => {
      if (z.dataset.key !== key) return;
      z.classList.toggle("haken", an);
      z.setAttribute("aria-pressed", an ? "true" : "false");
      z.querySelector(".koch-box").textContent = an ? "✓" : "";
    });
    const hinweis = q(".koch-hinweis");
    if (hinweis) hinweis.textContent = kochOffenText();
  }));
  const vonvorn = q(".koch-vonvorn");
  if (vonvorn) vonvorn.addEventListener("click", () => {
    cook.i = -1; cook.bereit.clear(); cook.drin.clear(); cook.fortgesetzt = false;
    kochStandSpeichern();
    drawCook();
  });
  q("#cook-prev").addEventListener("click", schrittZurueck);
  q("#cook-next").addEventListener("click", schrittVor);

  cook.el.querySelectorAll("[data-timer]").forEach(b => {
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      const wert = b.dataset.timer;
      if (wert === "uhr") {
        const zeiten = findeZeiten(aktText);
        anUhrUebergeben(zeiten[0] || 10);
        return;
      }
      if (wert.startsWith("stop:")) timerStopp(wert.slice(5));
      else timerStart(parseInt(wert, 10), cook.i >= 0 ? `Schritt ${cook.i + 1}` : "");
      drawCook();
    });
  });
}

// Zeiten und Temperaturen im Schritttext fett, damit sie beim Hinsehen auffallen.
function kochTextHtml(text) {
  return escapeHtml(text).replace(
    /(\d{1,3}(?:[,.]\d)?\s*(?:bis|-|–)?\s*(?:\d{1,3})?\s*(?:Minuten|Minute|Min\.?|Stunden|Stunde|Std\.?|°C|Grad))/g,
    "<strong>$1</strong>");
}

// ---------- TIMER ----------

// Zeitangaben aus dem Schritttext ziehen, damit der Timer ohne Tippen startet.
// Bei Spannen wie "20 bis 25 Minuten" gilt der obere Wert.
function findeZeiten(text) {
  const gefunden = [];
  const re = /(\d{1,3})\s*(?:bis|-|–|—)?\s*(\d{1,3})?\s*(minuten|minute|min\.?|stunden|stunde|std\.?)/gi;
  let m;
  while ((m = re.exec(String(text || "")))) {
    const zahl = Number(m[2] || m[1]);
    const stunden = /^(stunden|stunde|std)/i.test(m[3]);
    const minuten = stunden ? zahl * 60 : zahl;
    if (minuten > 0 && minuten <= 240) gefunden.push(minuten);
  }
  return [...new Set(gefunden)];
}

// Mehrere Timer gleichzeitig, etwa Nudeln und Soße. Jeder rechnet mit einem
// Endzeitpunkt statt mit einem Zähler. Legt iOS die Seite bei ausgeschaltetem
// Display schlafen, steht danach trotzdem die richtige Zeit da. Ein Wecker bei
// dunklem Bildschirm ist damit nicht möglich, dafür fehlt dem Browser die
// Berechtigung, im Hintergrund zu laufen.
let timers = [];       // [{ id, label, ende: ms, gesamt: sek, alarm: bool }]
let timerTickId = null;

function mmss(sek) {
  const negativ = sek < 0;
  const abs = Math.abs(sek);
  const m = Math.floor(abs / 60);
  const s = abs % 60;
  return `${negativ ? "+" : ""}${m}:${pad2(s)}`;
}

function timerRest(t) {
  return t ? Math.round((t.ende - Date.now()) / 1000) : 0;
}

function timerSpeichern() {
  speichern(LS_TIMER, timers.length ? timers : null);
}

function timerLaden() {
  let raw = null;
  try {
    raw = JSON.parse(localStorage.getItem(LS_TIMER));
  } catch (e) {
    return;
  }
  // Ältere Fassung: ein einzelnes Objekt.
  const liste = Array.isArray(raw) ? raw : (raw && raw.ende ? [raw] : []);
  // Mehr als eine Stunde über der Zeit: nicht mehr interessant.
  timers = liste
    .filter(t => t && t.ende && Date.now() - t.ende < 3600000)
    .map((t, i) => ({ id: String(t.id || `t${i}${t.ende}`), label: t.label || "", ende: t.ende, gesamt: t.gesamt || 0, alarm: t.ende <= Date.now() }));
  timerSpeichern();
  if (timers.length) timerLauf();
}

function timerStart(minuten, label) {
  if (!minuten || minuten <= 0) return;
  timers.push({ id: `t${Date.now()}`, label: label || "", ende: Date.now() + minuten * 60000, gesamt: minuten * 60, alarm: false });
  timers.sort((a, b) => a.ende - b.ende);
  timerSpeichern();
  tonFreischalten();
  wakeLockAn();
  timerLauf();
  zeichneTimer();
}

// Ohne id: alle Timer aus (Knopf in der Leiste außerhalb des Kochmodus nimmt
// den nächsten fälligen, siehe zeichneTimer).
function timerStopp(id) {
  timers = id ? timers.filter(t => t.id !== id) : [];
  timerSpeichern();
  if (!timers.length) {
    if (timerTickId) { clearInterval(timerTickId); timerTickId = null; }
    if (!cook) wakeLockAus();
  }
  zeichneTimer();
}

function timerLauf() {
  if (timerTickId) clearInterval(timerTickId);
  timerTickId = setInterval(timerPruefen, 500);
}

function timerPruefen() {
  if (!timers.length) return;
  let neuFertig = false;
  timers.forEach(t => {
    if (!t.alarm && timerRest(t) <= 0) { t.alarm = true; neuFertig = true; }
  });
  if (neuFertig) {
    timerSpeichern();
    piep();
    if (navigator.vibrate) { try { navigator.vibrate([400, 200, 400, 200, 600]); } catch (e) { /* egal */ } }
  }
  zeichneTimer();
}

// Im Kochmodus stehen alle Timer groß oben. Außerhalb läuft eine Leiste am
// unteren Rand mit dem nächsten fälligen Timer.
function zeichneTimer() {
  if (cook) {
    const anzeigen = cook.el.querySelectorAll(".koch-timer[data-id]");
    if (anzeigen.length !== timers.length) { drawCook(); }
    else {
      anzeigen.forEach(box => {
        const t = timers.find(x => x.id === box.dataset.id);
        if (!t) return;
        box.classList.toggle("fertig", t.alarm);
        box.querySelector(".cook-timer-rest").textContent = mmss(timerRest(t));
        const knopf = box.querySelector("[data-timer]");
        if (knopf) knopf.textContent = t.alarm ? "Ok" : "Stopp";
      });
    }
  }

  let leiste = document.getElementById("timer-bar");
  if (!timers.length || cook) {
    if (leiste) leiste.remove();
    document.body.classList.remove("timer-an");
    return;
  }
  document.body.classList.add("timer-an");
  if (!leiste) {
    leiste = document.createElement("div");
    leiste.id = "timer-bar";
    leiste.className = "timer-bar";
    leiste.innerHTML = `
      <span class="timer-bar-rest"></span>
      <button type="button" class="timer-bar-stop">Stopp</button>
    `;
    document.body.appendChild(leiste);
  }
  const t = timers.find(x => x.alarm) || timers[0];
  const rest = timerRest(t);
  const mehr = timers.length > 1 ? ` · +${timers.length - 1}` : "";
  leiste.classList.toggle("fertig", !!t.alarm);
  leiste.querySelector(".timer-bar-rest").textContent = (t.alarm ? `Zeit um ${mmss(rest)}` : mmss(rest)) + (t.label ? ` ${t.label}` : "") + mehr;
  const stop = leiste.querySelector(".timer-bar-stop");
  stop.textContent = t.alarm ? "Ok" : "Stopp";
  stop.onclick = () => timerStopp(t.id);
}

function timerZeile(schrittText) {
  const laufend = timers.map(t => `<div class="cook-timer koch-timer${t.alarm ? " fertig" : ""}" data-id="${escapeAttr(t.id)}">
      <span class="cook-timer-rest">${mmss(timerRest(t))}</span>
      <span class="cook-timer-label">${t.alarm ? "Zeit um" : "läuft"}${t.label ? ` · ${escapeHtml(t.label)}` : ""}</span>
      <button type="button" class="cook-timer-btn" data-timer="stop:${escapeAttr(t.id)}">${t.alarm ? "Ok" : "Stopp"}</button>
    </div>`).join("");
  const zeiten = findeZeiten(schrittText);
  const start = zeiten.length ? `<div class="cook-timer koch-timer-start">
    ${zeiten.slice(0, 3).map(m => `<button type="button" class="cook-timer-btn" data-timer="${m}">${timers.length ? "+ " : ""}${m} Min</button>`).join("")}
    <button type="button" class="cook-timer-btn leise" data-timer="uhr">iPhone-Uhr</button>
  </div>` : "";
  return laufend + start;
}

// Der Browser darf nur nach einer Berührung Ton abspielen. Beim Start des Timers
// wird deshalb einmal kurz und lautlos angeschubst, damit der Ton später kommt.
let audioCtx = null;
function tonFreischalten() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    g.gain.value = 0.0001;
    o.connect(g);
    g.connect(audioCtx.destination);
    o.start();
    o.stop(audioCtx.currentTime + 0.03);
  } catch (e) {
    /* egal */
  }
}

function piep() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === "suspended") audioCtx.resume();
    [0, 0.45, 0.9, 1.35].forEach(versatz => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.connect(g);
      g.connect(audioCtx.destination);
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.0001, audioCtx.currentTime + versatz);
      g.gain.exponentialRampToValueAtTime(0.35, audioCtx.currentTime + versatz + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + versatz + 0.3);
      o.start(audioCtx.currentTime + versatz);
      o.stop(audioCtx.currentTime + versatz + 0.32);
    });
  } catch (e) {
    /* kein Ton, kein Drama */
  }
}

// Übergabe an die Uhr des iPhones. Das geht nur über einen Kurzbefehl, den du
// selbst anlegst, der Name steht oben in SHORTCUT_NAME.
function anUhrUebergeben(minuten) {
  const url = `shortcuts://run-shortcut?name=${encodeURIComponent(SHORTCUT_NAME)}&input=text&text=${minuten}`;
  try {
    window.location.href = url;
  } catch (e) {
    /* egal */
  }
}

// Welche Zutaten gehören zu diesem Schritt? Gepflegte Verweise im Schritt
// gehen vor: { text, zutaten: ["Name", 3, { name: "Olivenöl", anteil: 0.5 }] }.
// Eine leere Liste heißt: in diesem Schritt keine Zutaten.
function schrittZutatenMitAnteil(r, schritt) {
  const liste = r.zutaten || [];
  const refs = schrittRefs(schritt);
  if (refs) {
    const treffer = [];
    refs.forEach(ref => {
      const anteil = ref && typeof ref === "object" && Number(ref.anteil) > 0 ? Number(ref.anteil) : null;
      const schluessel = ref && typeof ref === "object" ? (ref.ref != null ? ref.ref : ref.name) : ref;
      const z = zutatZuRef(r, schluessel);
      const idx = liste.indexOf(z);
      if (z && !treffer.some(t => t.idx === idx)) treffer.push({ z, idx, anteil });
    });
    if (treffer.length || !refs.length) return treffer;
  }
  return schrittZutatenRaten(r, schritt).map(z => ({ z, idx: liste.indexOf(z), anteil: null }));
}

function schrittZutaten(r, schritt) {
  return schrittZutatenMitAnteil(r, schritt).map(t => t.z);
}

// Ohne gepflegte Verweise wird geraten, aber nur über ganze Wörter. "Oliven"
// passt nicht mehr auf "Olivenöl", "Knoblauch" aber auf "Knoblauchzehe" und
// "Öl" auf "Olivenöl".
const RATEN_STOPP = new Set(["oder", "und", "mit", "frisch", "frische", "frischer", "gehackt", "fein", "grob", "klein", "etwas",
  "nach", "bedarf", "prise", "stück", "scheiben", "für", "zum", "zur", "der", "die", "das", "abgetropft", "dose", "glas",
  "natur", "wunsch", "entkernt", "halbiert", "gemahlen", "getrocknet", "geschält", "statt", "unbehandelt", "optional",
  "rote", "roter", "rotes", "grüne", "grüner", "weiße", "weißer", "schwarze", "schwarzer", "gelbe", "fester", "griechischer"]);
const RATEN_GRUNDWORT = ["öl", "salz", "zucker", "milch", "mehl", "essig", "käse", "sahne", "zwiebel", "zwiebeln", "pfeffer",
  "paprika", "saft", "brühe", "joghurt", "nudeln", "reis", "tomaten", "senf", "gurke", "quark", "linsen", "bohnen"];

function ratenWorte(text) {
  return normName(text).split(" ").filter(w => w.length >= 2);
}

function ratenPasst(zw, sw) {
  if (zw === sw) return true;
  for (const e of ["n", "en", "e", "s", "es", "er", "ern", "em"]) {
    if (sw === zw + e || zw === sw + e) return true;
  }
  if (sw.length >= 5 && zw.startsWith(sw)) return true;
  if (RATEN_GRUNDWORT.includes(sw) && zw.endsWith(sw) && zw.length - sw.length >= 3) return true;
  return false;
}

function schrittZutatenRaten(r, schritt) {
  const sw = ratenWorte(schrittText(schritt));
  if (!sw.length) return [];
  return (r.zutaten || []).filter(z => {
    if (!z || !z.name) return false;
    const zw = ratenWorte(String(z.name).split("(")[0]).filter(w => w.length >= 3 && !RATEN_STOPP.has(w));
    return zw.some(a => sw.some(b => ratenPasst(a, b)));
  }).slice(0, 8);
}

function schrittVor() {
  if (!cook) return;
  // Vor dem ersten Schritt heißt der Knopf immer "Los geht's".
  if (cook.ansicht !== "schritt" && cook.i >= 0) { cook.ansicht = "schritt"; drawCook(); return; }
  cook.ansicht = "schritt";
  const gesamt = (cook.recipe.schritte || []).length;
  cook.fortgesetzt = false;
  if (cook.i < gesamt - 1) { cook.i++; kochStandSpeichern(); drawCook(); }
  else {
    const r = cook.recipe;
    const menge = cook.portionen;
    closeCook();
    speichern(LS_KOCH, null);
    // Nach dem Original wird nicht gefragt, die gemessene Ausbeute gehört
    // zur angepassten Fassung.
    if (!r._variante) mengeFragen(r, menge);
  }
}

// Direkt nach dem Kochen steht der Topf da, das ist der ehrlichste Moment für
// die Frage nach der Ausbeute. Übersprungen wird sie mit einem Tipper.
function mengeFragen(r, gekochteMenge) {
  ausbeute = {
    id: r.id,
    name: r.name,
    gekocht: gekochteMenge,
    wert: r.portionen_real ? Number(r.portionen_real) : ergiebigkeit(r)
  };
  scrollSperre(true);
  drawAusbeute();
}

let ausbeute = null;

function ausbeuteSchliessen() {
  ausbeute = null;
  const el = document.getElementById("ausbeute-sheet");
  if (el) el.remove();
  if (!detail && !cook) scrollSperre(false);
}

function drawAusbeute() {
  if (!ausbeute) return;
  let el = document.getElementById("ausbeute-sheet");
  if (!el) {
    el = document.createElement("div");
    el.id = "ausbeute-sheet";
    el.className = "sheet";
    document.body.appendChild(el);
    el.addEventListener("click", (e) => { if (e.target === el) ausbeuteSchliessen(); });
  }

  const r = rezeptMitId(ausbeute.id);
  const basis = r ? (r.basis || 2) : 2;

  el.innerHTML = `
    <div class="sheet-inhalt">
      <div class="sheet-kopf">
        <div>
          <span class="label">Fertig</span>
          <div class="sheet-titel">${escapeHtml(ausbeute.name)}</div>
        </div>
        <button type="button" class="back" aria-label="Schließen">&times;</button>
      </div>
      <p class="small-note">Wie viele Portionen sind aus den Mengen des Rezepts geworden? Der Wert landet als portionen_real im Rezept, danach rechnet die App alle Mengen darauf um statt auf die geschätzte Basis.</p>
      <div class="portions" style="margin:14px 0">
        <span class="small-note" style="margin:0">Rezeptbasis ${escapeHtml(basis)}</span>
        <div class="portion-control">
          <button type="button" data-a="-0.5" aria-label="Weniger">−</button>
          <span class="portion-value">${escapeHtml(portionenText(ausbeute.wert))}</span>
          <button type="button" data-a="0.5" aria-label="Mehr">+</button>
        </div>
      </div>
      <button class="btn primary full" type="button" id="aus-ok">Ausbeute merken</button>
      <button class="btn secondary full" type="button" id="aus-weg" style="margin-top:8px">Überspringen</button>
    </div>
  `;

  const anzeige = el.querySelector(".portion-value");
  el.querySelectorAll("[data-a]").forEach(b => {
    b.addEventListener("click", () => {
      ausbeute.wert = portionenNormal(ausbeute.wert + parseFloat(b.dataset.a));
      if (anzeige) anzeige.textContent = portionenText(ausbeute.wert);
    });
  });
  el.querySelector(".back").addEventListener("click", ausbeuteSchliessen);
  el.querySelector("#aus-weg").addEventListener("click", ausbeuteSchliessen);
  el.querySelector("#aus-ok").addEventListener("click", () => {
    patchSetzen(ausbeute.id, { portionen_real: ausbeute.wert, gekocht_am: heuteIso() });
    const wert = ausbeute.wert;
    ausbeuteSchliessen();
    if (detail) drawDetail();
    render();
    meldung(`Gemerkt: ergibt ${portionenText(wert)} Portionen`);
  });
}

function schrittZurueck() {
  if (!cook) return;
  if (cook.ansicht !== "schritt") { cook.ansicht = "schritt"; drawCook(); return; }
  if (cook.i < 0) return;
  cook.i--;
  cook.fortgesetzt = false;
  kochStandSpeichern();
  drawCook();
}

// Bildschirmsperre im Kochmodus verhindern. Wird nicht überall unterstützt,
// deshalb vollständig abgesichert. Ohne Unterstützung passiert schlicht nichts.
let wakeLock = null;
async function wakeLockAn() {
  try {
    if (navigator.wakeLock && navigator.wakeLock.request) {
      wakeLock = await navigator.wakeLock.request("screen");
    }
  } catch (e) {
    wakeLock = null;
  }
}
function wakeLockAus() {
  try { if (wakeLock) wakeLock.release(); } catch (e) { /* egal */ }
  wakeLock = null;
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && cook && !wakeLock) wakeLockAn();
});

// ---------- PLANUNG: DATUM UND KATEGORIEN ----------

function pad2(n) { return String(n).padStart(2, "0"); }
function isoVon(d) { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; }
function dateVon(iso) { const p = String(iso).split("-").map(Number); return new Date(p[0], (p[1] || 1) - 1, p[2] || 1); }
function istIso(s) { return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s); }
function heuteIso() { return isoVon(new Date()); }
function tagLabel(iso) {
  const d = dateVon(iso);
  return `${WOCHENTAG_KURZ[d.getDay()]} ${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.`;
}
function montagVon(d) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}
function plusTage(d, n) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() + n);
  return x;
}

// "Mi 19.08." aus dem Chat-Text zurück in ein echtes Datum. Das Jahr steht dort
// nie, deshalb wird das nächstliegende genommen, Fenster ein halbes Jahr.
function labelZuIso(label) {
  const m = String(label || "").match(/(\d{1,2})\s*\.\s*(\d{1,2})\s*\./);
  if (!m) return null;
  const tag = Number(m[1]);
  const monat = Number(m[2]);
  if (monat < 1 || monat > 12 || tag < 1 || tag > 31) return null;
  const heute = new Date();
  let jahr = heute.getFullYear();
  const diff = (new Date(jahr, monat - 1, tag) - heute) / 86400000;
  if (diff < -180) jahr += 1;
  else if (diff > 185) jahr -= 1;
  const d = new Date(jahr, monat - 1, tag);
  if (d.getMonth() !== monat - 1) return null;
  return isoVon(d);
}

const ART_LABEL = { reste: "Reste", brotzeit: "Brotzeit" };

// Halbe Portionen sind erlaubt, damit "Kind isst mit" mit 2,5 abgebildet ist.
function portionenNormal(wert) {
  const n = Number(wert);
  if (!isFinite(n) || n <= 0) return null;
  return Math.min(12, Math.max(0.5, Math.round(n * 2) / 2));
}

function portionenText(n) {
  return String(n).replace(".", ",");
}

function leererSlot() {
  return { art: "rezept", recipeId: "", portionen: null, notiz: "", fassung: "", beilagen: null };
}

function slotGefuellt(slot) {
  if (!slot) return false;
  if (slot.art !== "rezept") return true;
  return !!rezeptMitId(slot.recipeId);
}

function slotGericht(slot) {
  if (!slot) return "";
  if (slot.art !== "rezept") {
    const zusatz = String(slot.notiz || "").trim();
    return ART_LABEL[slot.art] + (zusatz ? " " + zusatz : "");
  }
  const r = rezeptMitId(slot.recipeId);
  return r ? r.name + (slotOriginal(slot) ? " (Original)" : "") : "";
}

// Eine Mahlzeit ist standardmäßig für die beiden Erwachsenen. Die Rezeptbasis
// sagt nur, für wie viele Portionen die Mengen in der Datei gelten, nicht,
// wie viele davon auf den Tisch kommen.
function slotPortionen(slot) {
  if (!slot) return STANDARD_PORTIONEN;
  if (slot.portionen) return slot.portionen;
  return festeMenge(slot) ? ergiebigkeit(slotAnsicht(slot)) : STANDARD_PORTIONEN;
}

// Gerichte wie Lasagne passen genau in eine Form (feste_menge im Rezept). Sie
// werden ganz gekocht und höchstens auf mehrere Tage verteilt.
function festeMenge(slot) {
  const r = slot && slot.art === "rezept" && rezeptMitId(slot.recipeId);
  return !!(r && r.feste_menge);
}

// In feste_menge kann statt true auch stehen, wie das Ganze heißt: "Ganzes Brot".
function festeMengeName(r) {
  return typeof r.feste_menge === "string" ? r.feste_menge : "Ganze Form";
}

// Fehlt ein Teil der Form im Plan? Etwa, weil ein verteilter Tag gelöscht wurde.
function formUnvollstaendig(slot) {
  if (!festeMenge(slot)) return false;
  const vk = vorkochInfo(slot);
  return (vk ? vk.gruppe.portionen : slotPortionen(slot)) % ergiebigkeit(slotAnsicht(slot)) !== 0;
}

// ---------- BEILAGEN ----------

// Beilagen sind eigene Rezepte mit typ "beilage". Ein Hauptgericht schlägt in
// rezepte.json vor: beilagen.standard kommt automatisch mit, beilagen.alternativ
// steht beim Tauschen oben. Im Plan hat jede Beilage eigene Portionen, so kann
// eine Beilage geteilt werden: 1,5 Stampf und 1 Salzkartoffeln.
function beilagenNormal(wert) {
  if (!Array.isArray(wert)) return null;
  return wert
    .filter(b => b && typeof b.id === "string" && b.id)
    .map(b => ({ id: b.id, portionen: portionenNormal(b.portionen) || 1 }))
    .slice(0, 12);
}

function alleBeilagen() {
  return RECIPES.filter(r => r.typ === "beilage" && r.status !== "raus")
    .sort((a, b) => a.name.localeCompare(b.name, "de"));
}

function beilagenVorschlag(r) {
  const b = r && r.beilagen && typeof r.beilagen === "object" ? r.beilagen : {};
  const ids = liste => (Array.isArray(liste) ? liste : []).filter(id => {
    const x = rezeptMitId(id);
    return x && x.typ === "beilage";
  });
  return { standard: ids(b.standard), alternativ: ids(b.alternativ) };
}

// Ohne eigene Wahl im Plan gelten die Standardbeilagen des Rezepts, für so
// viele Portionen wie das Hauptgericht.
function slotBeilagen(slot) {
  if (!slot || slot.art !== "rezept") return [];
  if (Array.isArray(slot.beilagen)) return slot.beilagen.filter(b => rezeptMitId(b.id));
  const r = rezeptMitId(slot.recipeId);
  return beilagenVorschlag(r).standard.map(id => ({ id, portionen: festeMenge(slot) ? Math.min(STANDARD_PORTIONEN, slotPortionen(slot)) : slotPortionen(slot) }));
}

function beilagenKurz(slot) {
  const liste = slotBeilagen(slot);
  if (!liste.length) return "";
  const alle = slotPortionen(slot);
  return liste.map(b => {
    const x = rezeptMitId(b.id);
    return x.name + (b.portionen !== alle ? ` ${portionenText(b.portionen)}` : "");
  }).join(", ");
}

// Für eine Person, die eine Beilage nicht mag, wird eine Portion abgezweigt und
// durch die erste passende Alternative ersetzt.
function beilageTauschen(slot, index, person) {
  const liste = slotBeilagen(slot).map(b => Object.assign({}, b));
  const alt = liste[index];
  if (!alt) return liste;
  const r = rezeptMitId(slot.recipeId);
  const vorschlag = beilagenVorschlag(r);
  const kandidaten = vorschlag.alternativ.concat(alleBeilagen().map(x => x.id))
    .filter((id, i, a) => a.indexOf(id) === i)
    .filter(id => id !== alt.id && !liste.some(b => b.id === id))
    .filter(id => !person || !abneigungenVon(rezeptMitId(id), person).length);
  const ersatz = kandidaten[0];
  if (!ersatz) return liste;
  if (alt.portionen > 1) {
    alt.portionen = portionenNormal(alt.portionen - 1);
    liste.splice(index + 1, 0, { id: ersatz, portionen: 1 });
  } else {
    liste[index] = { id: ersatz, portionen: alt.portionen };
  }
  return liste;
}

// ---------- HAUSHALT UND ABNEIGUNGEN ----------

// "mag nicht" ist eine Liste aus Wörtern. Ein Wort, das als Tag an Rezepten
// vorkommt (zum Beispiel breiig), wird mit den Tags verglichen, alles andere
// mit den Zutaten. Gewürze zählen nicht: Paprikapulver ist keine Paprika.
const GEWUERZ_MERKMAL = /pulver|gewürz|gemahlen|edelsüß|rosenscharf|geräuchert|rauch|prise/i;

function abneigungsWorte(person) {
  return String(person && person.mag_nicht || "")
    .split(/[,;\n]+/).map(w => w.trim()).filter(Boolean);
}

function istGewuerz(z) {
  return GEWUERZ_MERKMAL.test(z.name || "") || ["TL", "EL"].includes(z.einheit);
}

function abneigungenVon(r, person) {
  if (!r) return [];
  const tags = (r.tags || []).map(t => String(t).toLowerCase());
  const treffer = [];
  abneigungsWorte(person).forEach(wort => {
    const w = wort.toLowerCase();
    if (tags.includes(w)) { treffer.push(wort); return; }
    const sicher = w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp("(^|[^a-zäöüß])" + sicher, "i");
    if ((r.zutaten || []).some(z => z && z.name && !istGewuerz(z) && re.test(z.name))) treffer.push(wort);
  });
  return treffer;
}

// [{ person, was: ["Paprika"] }] für alle, die etwas an diesem Rezept nicht mögen.
function abneigungen(r) {
  return haushalt.personen
    .map(p => ({ person: p, was: abneigungenVon(r, p) }))
    .filter(x => x.was.length);
}

function abneigungText(liste) {
  return liste.map(x => `${x.person.name || "jemand"}: ${x.was.join(", ")}`).join(" · ");
}

// ---------- KOCHEN MIT BEILAGEN ----------

// Hauptgericht und Beilagen werden für den Kochmodus zu einem Rezept
// zusammengelegt. Die Beilagen-Mengen werden so vorgerechnet, dass der
// Portionsfaktor des Hauptgerichts sie wieder richtig macht. Ihre Schritte
// kommen hinten dran, die Verweise zeigen per Index auf die neuen Zeilen.
function kochRezeptMitBeilagen(r, portionen, beilagen) {
  if (!r || !beilagen || !beilagen.length) return r;
  const faktorHaupt = portionen / ergiebigkeit(r);
  const zutaten = (r.zutaten || []).map(z => Object.assign({}, z));
  const schritte = (r.schritte || []).slice();
  beilagen.forEach(b => {
    const x = rezeptMitId(b.id);
    if (!x) return;
    const faktor = (b.portionen / ergiebigkeit(x)) / faktorHaupt;
    const versatz = zutaten.length;
    const gruppe = `${x.name}, ${portionenText(b.portionen)} P`;
    (x.zutaten || []).forEach(z => {
      const kopie = Object.assign({}, z, { gruppe });
      if (z.menge != null && !isNaN(Number(z.menge))) kopie.menge = Number(z.menge) * faktor;
      zutaten.push(kopie);
    });
    (x.schritte || []).forEach(s => {
      const refs = schrittZutatenMitAnteil(x, s).map(t => (t.anteil ? { ref: versatz + t.idx, anteil: t.anteil } : versatz + t.idx));
      schritte.push({ text: `${x.name}: ${schrittText(s)}`, zutaten: refs, faktor });
    });
  });
  return Object.assign({}, r, {
    zutaten, schritte,
    _beilagenKey: beilagen.map(b => `${b.id}:${b.portionen}`).join(",")
  });
}

function tagObjekt(datum, anlegenWennFehlt) {
  let tag = plan.tage.find(t => t.datum === datum);
  if (!tag && anlegenWennFehlt) {
    tag = { datum, sporttag: false, mahlzeiten: {} };
    plan.tage.push(tag);
  }
  return tag || null;
}

function tagHatInhalt(tag) {
  return KATEGORIE_KEYS.some(k => mahlzeitSlots(tag, k).some(slotGefuellt));
}

// Alle geplanten Gerichte der Woche, sortiert nach Datum und Tageszeit.
function alleSlots(quelle) {
  const q = quelle || plan;
  const rang = k => Math.max(0, KATEGORIE_KEYS.indexOf(k));
  const raus = [];
  q.tage.forEach(tag => {
    KATEGORIE_KEYS.forEach(k => {
      mahlzeitSlots(tag, k).filter(slotGefuellt).forEach(slot => raus.push({ tag, kat: k, slot }));
    });
  });
  return raus.sort((a, b) => (a.tag.datum < b.tag.datum ? -1 : a.tag.datum > b.tag.datum ? 1 :
    rang(a.kat) - rang(b.kat)));
}

// Dasselbe nach Mahlzeiten gebündelt: [{ tag, kat, slots }].
function alleMahlzeiten(quelle) {
  const raus = [];
  alleSlots(quelle).forEach(({ tag, kat, slot }) => {
    const m = raus[raus.length - 1];
    if (m && m.tag === tag && m.kat === kat) m.slots.push(slot);
    else raus.push({ tag, kat, slots: [slot] });
  });
  return raus;
}

// Was eine Person bei dieser Mahlzeit isst, Beilagen eingerechnet. Stehen
// mehrere Gerichte da, zählt jedes nach seinem Anteil: zweimal 1 Portion für
// zwei Leute heißt, jeder isst eins davon. Zweimal 2 Portionen heißt, alle
// essen beides. fehlt: mindestens ein Gericht hat keine Kalorienangabe.
function mahlzeitWerte(slots) {
  const w = { kcal: 0, protein: 0, salz: 0, hatSalz: false, fehlt: false };
  const gerichte = slots.filter(s => slotAnsicht(s));
  // Die ganze Form sagt nichts darüber, wie viele Leute heute mitessen.
  const esser = Math.max(STANDARD_PORTIONEN, ...gerichte.filter(s => !festeMenge(s)).map(slotPortionen));
  const dazu = (r, anteil) => {
    if (r.kcal == null) w.fehlt = true;
    w.kcal += (Number(r.kcal) || 0) * anteil;
    w.protein += (Number(r.protein) || 0) * anteil;
    if (salzWert(r) != null) { w.salz += salzWert(r) * anteil; w.hatSalz = true; }
  };
  gerichte.forEach(s => {
    const anteil = gerichte.length === 1 || festeMenge(s) ? 1 : slotPortionen(s) / esser;
    dazu(slotAnsicht(s), anteil);
    slotBeilagen(s).forEach(b => dazu(rezeptMitId(b.id), anteil * b.portionen / (festeMenge(s) ? esser : slotPortionen(s))));
  });
  return w;
}

function werteText(w) {
  if (!w.kcal && !w.protein) return "";
  const teile = [];
  if (w.kcal) teile.push(`${w.fehlt ? "mind. " : ""}${Math.round(w.kcal)} kcal`);
  if (w.protein) teile.push(`${Math.round(w.protein)} g Eiweiß`);
  return teile.join(" · ");
}

function slotText(slot) {
  const dazu = beilagenKurz(slot);
  return slotGericht(slot) + (dazu ? ` mit ${dazu}` : "");
}

function sortierteTage() {
  return plan.tage.slice().sort((a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : 0));
}

// ---------- VORKOCHEN, ABGELEITET ----------

// Steht dasselbe Gericht an mehreren Stellen der Woche, wird es einmal gekocht,
// und zwar am frühesten Termin. Die Menge ist die Summe aller Portionen.
function vorkochGruppen(quelle) {
  const nachRezept = new Map();
  alleSlots(quelle).forEach(eintrag => {
    if (eintrag.slot.art !== "rezept") return;
    // Angepasst und Original desselben Rezepts sind zwei verschiedene Gerichte.
    const id = eintrag.slot.recipeId + (slotOriginal(eintrag.slot) ? "|original" : "");
    if (!nachRezept.has(id)) nachRezept.set(id, []);
    nachRezept.get(id).push(eintrag);
  });

  const gruppen = [];
  nachRezept.forEach((eintraege) => {
    if (eintraege.length < 2) return;
    const original = slotOriginal(eintraege[0].slot);
    const r = rezeptMitId(eintraege[0].slot.recipeId);
    if (!r) return;
    const kochtag = eintraege[0].tag.datum;
    const portionen = eintraege.reduce((a, e) => a + slotPortionen(e.slot), 0);
    const haltbar = (r.prep && Number(r.prep.haltbar_tage)) || null;

    const nutzung = eintraege.map(e => {
      const abstand = Math.round((dateVon(e.tag.datum) - dateVon(kochtag)) / 86400000);
      let lagerung = "frisch";
      if (abstand > 0 && haltbar && abstand > haltbar) lagerung = r.prep && r.prep.einfrierbar ? "einfrieren" : "zu lang";
      return { eintrag: e, abstand, lagerung };
    });

    gruppen.push({ rezept: r, original, kochtag, portionen, nutzung, haltbar });
  });

  return gruppen.sort((a, b) => (a.kochtag < b.kochtag ? -1 : 1));
}

// Zu welcher Vorkoch-Gruppe gehört diese Mahlzeit, und ist sie der Kochtag?
function vorkochInfo(slot, quelle) {
  for (const g of vorkochGruppen(quelle)) {
    const treffer = g.nutzung.find(n => n.eintrag.slot === slot);
    if (treffer) return { gruppe: g, kochtag: treffer === g.nutzung[0], info: treffer };
  }
  return null;
}

function mittagPortionen() {
  return alleSlots()
    .filter(e => e.kat === "mittag" && e.slot.art === "rezept" && !istBeilage(e.slot))
    .reduce((a, e) => a + slotPortionen(e.slot), 0);
}

// ---------- PLANUNG: ANSICHT ----------

let kalenderAnker = isoVon(montagVon(new Date()));
let gewaehltesDatum = null;
let vergangeneOffen = false;
let offenerSlot = null;   // { datum, kat }, die aufgeklappte Mahlzeit

let chatOffen = false;

function renderPlanung() {
  const wrap = document.createElement("div");
  wrap.className = "section";

  const um = document.createElement("div");
  um.className = "segmented";
  um.style.marginBottom = "16px";
  um.innerHTML = `
    <button type="button" data-ansicht="planen"${ui.planAnsicht !== "woche" ? ' class="aktiv"' : ""}>Planen</button>
    <button type="button" data-ansicht="woche"${ui.planAnsicht === "woche" ? ' class="aktiv"' : ""}>Wochenblatt</button>
  `;
  um.querySelectorAll("[data-ansicht]").forEach(b => {
    b.addEventListener("click", () => {
      ui.planAnsicht = b.dataset.ansicht;
      saveUi();
      render();
      seiteNachOben();
    });
  });
  wrap.appendChild(um);

  if (ui.planAnsicht === "woche") {
    wrap.appendChild(renderWochenblatt());
    return wrap;
  }

  if (planHinweis) {
    const w = document.createElement("div");
    w.className = "note-box exception";
    w.style.marginBottom = "14px";
    w.innerHTML = `<strong>Plan prüfen</strong><p>${escapeHtml(planHinweis)}</p>`;
    const clean = document.createElement("button");
    clean.type = "button";
    clean.className = "btn secondary full";
    clean.style.marginTop = "10px";
    clean.textContent = "Verwaiste Einträge entfernen";
    clean.addEventListener("click", () => {
      const ids = new Set(RECIPES.map(r => r.id));
      plan.tage.forEach(tag => {
        KATEGORIE_KEYS.forEach(k => {
          mahlzeitSetzen(tag, k, mahlzeitSlots(tag, k).filter(s => s.art !== "rezept" || ids.has(s.recipeId)));
        });
      });
      plan.tage = plan.tage.filter(tagHatInhalt);
      savePlan();
      pruefePlanBezuege();
      render();
    });
    w.appendChild(clean);
    wrap.appendChild(w);
  }

  const heuteKarte = renderHeute();
  if (heuteKarte) wrap.appendChild(heuteKarte);

  wrap.appendChild(renderKalender());

  const dayList = document.createElement("div");
  dayList.className = "day-list";
  const zuZeigen = sortierteTage().filter(tagHatInhalt).map(t => t.datum);
  if (gewaehltesDatum && !zuZeigen.includes(gewaehltesDatum)) zuZeigen.push(gewaehltesDatum);
  zuZeigen.sort();
  // Vergangene Tage klappen ein, sonst scrollt man ab Mitte der Woche immer daran vorbei.
  const vorbei = zuZeigen.filter(d => d < heuteIso() && d !== gewaehltesDatum);
  if (vorbei.length) {
    const alt = document.createElement("details");
    alt.className = "klapp vorbei";
    alt.open = vergangeneOffen;
    alt.innerHTML = `<summary>${vorbei.length === 1 ? "1 vergangener Tag" : `${vorbei.length} vergangene Tage`}</summary><div class="day-list"></div>`;
    alt.addEventListener("toggle", () => { vergangeneOffen = alt.open; });
    vorbei.forEach(datum => alt.lastElementChild.appendChild(renderTagKarte(datum)));
    dayList.appendChild(alt);
  }
  zuZeigen.filter(d => !vorbei.includes(d)).forEach(datum => dayList.appendChild(renderTagKarte(datum)));

  if (!zuZeigen.length) {
    const leer = document.createElement("p");
    leer.className = "small-note";
    leer.textContent = "Noch nichts geplant. Oben einen Tag antippen, dann stehen die vier Mahlzeiten darunter.";
    dayList.appendChild(leer);
  }
  wrap.appendChild(dayList);

  if (einkaufPlanbar()) {
    const zumEinkauf = () => { ui.view = "einkauf"; saveUi(); render(); seiteNachOben(); };
    const reihe = document.createElement("div");
    reihe.className = "plan-einkauf";
    reihe.appendChild(ekKnopf("btn primary full", "Zur Einkaufsliste", zumEinkauf));
    reihe.appendChild(ekKnopf("btn secondary full", "Alles in die Einkaufsliste", () => { einkaufAllesNeu(); zumEinkauf(); }));
    wrap.appendChild(reihe);
    const hinweis = document.createElement("p");
    hinweis.className = "small-note";
    hinweis.textContent = "Neu Geplantes kommt von selbst dazu. Der zweite Knopf setzt alles ab heute nochmal mit voller Menge drauf, auch schon Gekauftes.";
    wrap.appendChild(hinweis);
  }

  const hinweise = wochenHinweise();
  if (hinweise.length) {
    const box = document.createElement("div");
    box.className = "note-box";
    box.style.margin = "18px 0";
    box.innerHTML = `<strong>Was auffällt</strong>${hinweise.map(h => `<p>${escapeHtml(h)}</p>`).join("")}`;
    wrap.appendChild(box);
  }

  wrap.appendChild(renderVorschlaege());
  wrap.appendChild(renderVorkochen());
  wrap.appendChild(renderWochenuebersicht());
  if (plan.tage.length) {
    const reihe = document.createElement("div");
    reihe.className = "detail-actions";
    reihe.style.marginTop = "18px";
    const teilen = ekKnopf("btn secondary full", "Woche teilen", () => {
      const text = wochenText();
      const url = teilenLink();
      if (navigator.share) navigator.share({ title: "Essensplan", text, url }).catch(() => {});
      else copyToClipboard(`${text}\n\n${url}`, teilen, "Woche teilen");
    });
    reihe.appendChild(teilen);
    reihe.appendChild(ekKnopf("btn secondary full", "Woche abschließen", abschlussOeffnen));
    wrap.appendChild(reihe);

    const hin = document.createElement("p");
    hin.className = "small-note";
    hin.textContent = "Abschließen heißt: bewerten, ins Archiv legen, Planung leeren. Geht auch ohne Bewertung.";
    wrap.appendChild(hin);
  }

  // Braucht man selten, deshalb zugeklappt. Nach dem Übernehmen offen, damit die Meldung zu sehen ist.
  const chat = document.createElement("details");
  chat.className = "klapp";
  chat.style.marginTop = "18px";
  chat.open = chatOffen;
  chat.innerHTML = `<summary>Text für den Chat, Woche übernehmen</summary><div class="klapp-inhalt"></div>`;
  chat.addEventListener("toggle", () => { chatOffen = chat.open; });
  chat.lastElementChild.appendChild(renderKopiertext());
  chat.lastElementChild.appendChild(renderImportPanel());
  wrap.appendChild(chat);

  return wrap;
}

// ---------- HEUTE ----------

// Was heute dran ist, mit direktem Weg in den Kochmodus, darunter ein Blick auf morgen.
// Manche Gerichte brauchen Arbeit am Tag davor (Feld vortag im Rezept).
// Gemerkt wird die id, damit ein getauschtes Gericht wieder offen ist.
function vortagText(slot) {
  const r = slotAnsicht(slot);
  if (!r || !r.vortag || vorkochHinweis(slot).startsWith("vorgekocht")) return "";
  return String(r.vortag);
}

function vortagFertig(slot) {
  return !!slot.vortagFertig && slot.vortagFertig === slot.recipeId;
}

function renderHeute() {
  const heute = heuteIso();
  const morgen = isoVon(plusTage(new Date(), 1));
  const am = datum => alleSlots().filter(e => e.tag.datum === datum);
  const jetzt = am(heute);
  const dann = am(morgen);
  if (!jetzt.length && !dann.length) return null;
  const vorher = dann.filter(e => vortagText(e.slot) && !istGekochtSlot(heute, slotAnsicht(e.slot)));

  const karte = document.createElement("div");
  karte.className = "day-card heute-karte";
  karte.innerHTML = `
    <div class="day-datum">Heute</div>
    ${jetzt.length ? "" : `<p class="small-note" style="margin:0">Nichts geplant.</p>`}
    ${jetzt.map(({ kat, slot }, i) => {
      const r = slotAnsicht(slot);
      const vk = vorkochHinweis(slot);
      const fertig = istGekochtSlot(heute, r);
      return `<div class="heute-zeile">
        <span class="mahlzeit-name" data-typ="${escapeAttr(kat)}">${escapeHtml(katLabel(kat))}</span>
        <span class="mahlzeit-teil">${escapeHtml(slotText(slot))}${vk ? `<span class="mahlzeit-dazu vk">${escapeHtml(vk)}</span>` : ""}</span>
        ${r && !vk.startsWith("vorgekocht") ? (fertig ? `<span class="heute-fertig">gekocht ✓</span>` : `<button type="button" class="chip" data-koch="${i}">Kochen</button>`) : ""}
      </div>`;
    }).join("")}
    ${vorher.map(({ slot }, i) => `<div class="vortag${vortagFertig(slot) ? " fertig" : ""}">
      <strong>Heute schon für morgen: ${escapeHtml(slotGericht(slot))}</strong>
      <p>${escapeHtml(vortagText(slot))}</p>
      <div>
        ${vortagFertig(slot) ? "" : `<button type="button" class="chip" data-vortag-koch="${i}">Kochmodus</button>`}
        <button type="button" class="chip" data-vortag="${i}">${vortagFertig(slot) ? "Erledigt ✓" : "Erledigt"}</button>
      </div>
    </div>`).join("")}
    ${dann.length ? `<p class="small-note" style="margin:4px 0 0"><strong>Morgen:</strong> ${escapeHtml(dann.map(e => slotText(e.slot)).join(" · "))}</p>` : ""}
  `;
  karte.querySelectorAll("[data-koch]").forEach(b => b.addEventListener("click", () => kochenAusPlan(jetzt[Number(b.dataset.koch)].slot)));
  karte.querySelectorAll("[data-vortag-koch]").forEach(b => b.addEventListener("click", () => kochenAusPlan(vorher[Number(b.dataset.vortagKoch)].slot)));
  karte.querySelectorAll("[data-vortag]").forEach(b => b.addEventListener("click", () => {
    const slot = vorher[Number(b.dataset.vortag)].slot;
    if (vortagFertig(slot)) delete slot.vortagFertig; else slot.vortagFertig = slot.recipeId;
    savePlan();
    render();
  }));
  return karte;
}

// ---------- VORSCHLÄGE ----------

const GUTE_URTEILE = ["Highlight", "kommt wieder"];

// saison in rezepte.json: Liste der Monate, 1 = Januar.
function inSaison(r, monat) {
  const m = monat || (new Date().getMonth() + 1);
  return Array.isArray(r.saison) && r.saison.includes(m);
}

function kindIsstMit(r) {
  return r.kind_isst === true || (r.tags || []).includes("Kind");
}

// Was kam gut an und ist lange her, dazu Kandidaten, die noch nie dran waren.
// Alles, was in dieser Planung schon steht, fällt raus.
function planVorschlaege() {
  const drin = new Set(alleSlots().filter(e => e.slot.art === "rezept").map(e => e.slot.recipeId));
  const frei = planbareRezepte().filter(r => !drin.has(r.id) && r.typ !== "beilage" && r.typ !== "basis");

  const tageSeit = r => {
    if (!istIso(r.gekocht_am)) return null;
    return Math.round((new Date() - dateVon(r.gekocht_am)) / 86400000);
  };

  const bewaehrt = frei
    .filter(r => GUTE_URTEILE.includes(r.urteil) || r.favorit === true)
    .map(r => ({ r, tage: tageSeit(r) }))
    .filter(x => x.tage === null || x.tage >= 10)
    .sort((a, b) => (b.tage === null ? 9999 : b.tage) - (a.tage === null ? 9999 : a.tage))
    .map(x => ({ rezept: x.r, grund: x.tage === null ? "kam gut an" : `kam gut an, ${x.tage} Tage her` }));

  const neue = frei
    .filter(r => r.status === "kandidat" && !r.gekocht_am)
    .sort((a, b) => a.name.localeCompare(b.name, "de"))
    .map(r => ({ rezept: r, grund: "noch nie gekocht" }));

  // Zuerst, was Angebrochenes aus dieser Woche aufbraucht.
  const offen = angebrochenes();
  const reste = !offen.length ? [] : frei
    .map(r => ({ r, was: offen.filter(a => (r.zutaten || []).some(z => z && z.name && (artikelFinden(z.name) || {}).key === a.key)) }))
    .filter(x => x.was.length)
    .sort((a, b) => b.was.length - a.was.length || GUTE_URTEILE.includes(b.r.urteil) - GUTE_URTEILE.includes(a.r.urteil) || a.r.name.localeCompare(b.r.name, "de"))
    .slice(0, 2)
    .map(x => ({ rezept: x.r, grund: `braucht Angebrochenes auf: ${x.was.map(a => a.name).join(" und ")}` }));
  const nimm = (liste, n) => liste.filter(x => !reste.some(y => y.rezept.id === x.rezept.id)).slice(0, n);

  const schonDrin = new Set(reste.concat(nimm(bewaehrt, 3), nimm(neue, 2)).map(x => x.rezept.id));
  const saison = frei
    .filter(r => inSaison(r) && !schonDrin.has(r.id))
    .sort((a, b) => a.name.localeCompare(b.name, "de"))
    .map(r => ({ rezept: r, grund: "hat gerade Saison" }));

  return reste.concat(nimm(bewaehrt, 3), nimm(neue, 2), saison.slice(0, 2));
}

function renderVorschlaege() {
  const wrap = document.createElement("div");
  const liste = planVorschlaege();
  if (!liste.length) return wrap;

  const label = document.createElement("span");
  label.className = "label";
  label.style.display = "block";
  label.style.margin = "4px 0 8px";
  label.textContent = "Vorschläge";
  wrap.appendChild(label);

  const box = document.createElement("div");
  box.className = "vorschlaege";
  liste.forEach(v => {
    const knopf = document.createElement("button");
    knopf.type = "button";
    knopf.className = "vorschlag";
    knopf.innerHTML = `
      <span class="vorschlag-name">${escapeHtml(v.rezept.name)}</span>
      <span class="prep-info">${escapeHtml(v.grund)}</span>
    `;
    knopf.addEventListener("click", () => planSheetOeffnen(v.rezept.id, gewaehltesDatum || heuteIso()));
    box.appendChild(knopf);
  });
  wrap.appendChild(box);
  return wrap;
}

// ---------- KALENDER ----------

function renderKalender() {
  const box = document.createElement("div");
  box.className = "kal";

  const start = dateVon(kalenderAnker);
  const tage = [];
  for (let i = 0; i < 14; i++) tage.push(plusTage(start, i));

  const monate = [...new Set(tage.map(d => d.getMonth()))];
  const titel = monate.map(m => MONAT_NAME[m]).join(" / ") + " " + tage[13].getFullYear();
  const heute = heuteIso();

  box.innerHTML = `
    <div class="kal-head">
      <button type="button" class="kal-nav" data-nav="-7" aria-label="Zwei Wochen zurück">‹</button>
      <div class="kal-titel">${escapeHtml(titel)}</div>
      <button type="button" class="kal-nav" data-nav="7" aria-label="Zwei Wochen vor">›</button>
    </div>
    <div class="kal-grid">
      ${["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map(t => `<div class="kal-wt">${t}</div>`).join("")}
      ${tage.map(d => {
        const iso = isoVon(d);
        const tag = plan.tage.find(t => t.datum === iso);
        const anzahl = tag ? KATEGORIE_KEYS.filter(k => mahlzeitSlots(tag, k).some(slotGefuellt)).length : 0;
        const cls = ["kal-tag"];
        if (iso === heute) cls.push("heute");
        if (iso === gewaehltesDatum) cls.push("gewaehlt");
        if (anzahl) cls.push("belegt");
        if (tag && tag.sporttag) cls.push("sport");
        return `<button type="button" class="${cls.join(" ")}" data-iso="${iso}" aria-label="${escapeAttr(tagLabel(iso))}">
          <span class="kal-nr">${d.getDate()}</span>
          <span class="kal-punkte">${Array.from({ length: anzahl }).map(() => "<i></i>").join("")}</span>
        </button>`;
      }).join("")}
    </div>
    <p class="small-note" style="margin:10px 2px 0">Tag antippen, darunter die Mahlzeiten füllen.</p>
  `;

  box.querySelectorAll(".kal-nav").forEach(b => {
    b.addEventListener("click", () => {
      kalenderAnker = isoVon(plusTage(dateVon(kalenderAnker), parseInt(b.dataset.nav, 10)));
      render();
    });
  });

  box.querySelectorAll(".kal-tag").forEach(b => {
    b.addEventListener("click", () => {
      gewaehltesDatum = b.dataset.iso;
      offenerSlot = null;
      render();
      const karte = document.querySelector(`.day-card[data-datum="${gewaehltesDatum}"]`);
      if (karte && karte.scrollIntoView) karte.scrollIntoView({ block: "nearest" });
    });
  });

  const heuteBtn = document.createElement("button");
  heuteBtn.type = "button";
  heuteBtn.className = "linkbtn";
  heuteBtn.textContent = "Zur aktuellen Woche";
  heuteBtn.addEventListener("click", () => {
    kalenderAnker = isoVon(montagVon(new Date()));
    render();
  });
  if (kalenderAnker !== isoVon(montagVon(new Date()))) box.appendChild(heuteBtn);

  return box;
}

// ---------- TAGESKARTE MIT VIER MAHLZEITEN ----------

function passendeRezepte(kategorie, sporttag) {
  const nah = KATEGORIE_NAH[kategorie] || [];
  const passt = r => r.typ === kategorie || nah.includes(r.typ);
  const sortiere = (a, b) => {
    if (sporttag) {
      const aS = (a.tags || []).includes("SPORT");
      const bS = (b.tags || []).includes("SPORT");
      if (aS !== bS) return aS ? -1 : 1;
    }
    return a.name.localeCompare(b.name, "de");
  };
  const alle = planbareRezepte();
  return {
    passend: alle.filter(passt).sort(sortiere),
    weitere: alle.filter(r => !passt(r)).sort(sortiere)
  };
}

function planbareRezepte() {
  return RECIPES.filter(r => r.status !== "raus");
}

// Eine Mahlzeit ist eine Liste von Gerichten. Pläne aus älteren Versionen und
// dem Archiv haben dort noch ein einzelnes Gericht.
function mahlzeitSlots(tag, kat) {
  const m = tag && tag.mahlzeiten && tag.mahlzeiten[kat];
  return Array.isArray(m) ? m : m ? [m] : [];
}

function mahlzeitSetzen(tag, kat, slots) {
  if (slots.length) tag.mahlzeiten[kat] = slots;
  else delete tag.mahlzeiten[kat];
}

function istBeilage(slot) {
  const r = slot.art === "rezept" && rezeptMitId(slot.recipeId);
  return !!r && r.typ === "beilage";
}

// Das Gericht, zu dem eine neue Beilage gehört: das zuletzt geplante.
function beilagenTraeger(slots) {
  return slots.filter(s => s.art === "rezept" && rezeptMitId(s.recipeId) && !istBeilage(s)).pop() || null;
}

// Nimmt etwas zu einer Mahlzeit dazu, ohne das Vorhandene anzufassen. Beilagen
// hängen sich an ein Hauptgericht, damit der Kochmodus sie mitkocht. Ergibt
// false, wenn das Gericht schon dabei ist.
function slotHinzu(tag, kat, aenderung) {
  const neu = Object.assign(leererSlot(), aenderung);
  let slots = mahlzeitSlots(tag, kat);
  if (neu.art === "rezept") {
    if (slots.some(s => s.art === "rezept" && s.recipeId === neu.recipeId && slotOriginal(s) === slotOriginal(neu))) return false;
    if (istBeilage(neu)) {
      const haupt = beilagenTraeger(slots);
      if (haupt) {
        const liste = slotBeilagen(haupt);
        if (liste.some(b => b.id === neu.recipeId)) return false;
        haupt.beilagen = beilagenNormal(liste.concat([{ id: neu.recipeId, portionen: neu.portionen || (festeMenge(haupt) ? STANDARD_PORTIONEN : slotPortionen(haupt)) }]));
        return true;
      }
    } else if (rezeptMitId(neu.recipeId) && !beilagenTraeger(slots)) {
      // Beilagen, die vor dem Hauptgericht da waren, gehören jetzt dazu.
      const lose = slots.filter(istBeilage).map(s => ({ id: s.recipeId, portionen: slotPortionen(s) }));
      if (lose.length) {
        const standard = slotBeilagen(neu).filter(b => !lose.some(x => x.id === b.id));
        neu.beilagen = beilagenNormal(standard.concat(lose));
        slots = slots.filter(s => !istBeilage(s));
      }
    }
  }
  mahlzeitSetzen(tag, kat, slots.concat([neu]));
  return true;
}

function slotAendern(slot, aenderung) {
  Object.assign(slot, aenderung);
  savePlan();
}

// Beilagen, die genauso viele Portionen hatten wie das Gericht, gehen mit.
function slotPortionenSetzen(slot, wert) {
  const alt = slotPortionen(slot);
  const neu = portionenNormal(wert) || alt;
  const beilagen = Array.isArray(slot.beilagen)
    ? slot.beilagen.map(b => ({ id: b.id, portionen: b.portionen === alt ? neu : b.portionen })) : null;
  slotAendern(slot, { portionen: neu, beilagen });
}

// Anderes Hauptgericht: dessen Standardbeilagen kommen, selbst Dazugenommenes bleibt.
function slotTauschen(slot, recipeId) {
  const standardAlt = beilagenVorschlag(rezeptMitId(slot.recipeId)).standard;
  const eigene = (slot.beilagen || []).filter(b => !standardAlt.includes(b.id));
  const warFest = festeMenge(slot);
  Object.assign(slot, { recipeId, fassung: "", beilagen: null });
  if (warFest || festeMenge(slot)) slot.portionen = null;
  if (eigene.length) {
    slot.beilagen = beilagenNormal(slotBeilagen(slot).filter(b => !eigene.some(x => x.id === b.id)).concat(eigene));
  }
  savePlan();
}

function slotEntfernen(datum, kat, slot) {
  const tag = tagObjekt(datum, false);
  if (!tag) return;
  mahlzeitSetzen(tag, kat, mahlzeitSlots(tag, kat).filter(s => s !== slot));
  if (!tagHatInhalt(tag) && !tag.sporttag) plan.tage = plan.tage.filter(t => t !== tag);
  savePlan();
}

function renderTagKarte(datum) {
  const tag = tagObjekt(datum, false) || { datum, sporttag: false, mahlzeiten: {} };
  const card = document.createElement("div");
  card.className = "day-card tag-karte" + (datum === gewaehltesDatum ? " gewaehlt" : "");
  card.dataset.datum = datum;

  const kopf = document.createElement("div");
  kopf.className = "day-card-header";
  kopf.innerHTML = `
    <div class="day-datum-wrap">
      <div class="day-datum">${escapeHtml(tagLabel(datum))}</div>
    </div>
    <div class="sport-switch">
      <span class="label">Sport</span>
      <button class="toggle${tag.sporttag ? " active" : ""}" type="button" aria-label="Sporttag" aria-pressed="${tag.sporttag ? "true" : "false"}"></button>
    </div>
  `;
  kopf.querySelector(".toggle").addEventListener("click", () => {
    const t = tagObjekt(datum, true);
    t.sporttag = !t.sporttag;
    if (!tagHatInhalt(t) && !t.sporttag) plan.tage = plan.tage.filter(x => x !== t);
    savePlan();
    render();
  });
  card.appendChild(kopf);

  // Leere Mahlzeiten teilen sich eine Zeile, so passen mehr Tage auf den Schirm.
  const leer = [];
  KATEGORIEN.forEach(k => {
    const offen = !!offenerSlot && offenerSlot.datum === datum && offenerSlot.kat === k.key;
    if (offen || mahlzeitSlots(tag, k.key).some(slotGefuellt)) card.appendChild(renderMahlzeit(datum, k, tag));
    else leer.push(k);
  });
  if (leer.length) {
    const reihe = document.createElement("div");
    reihe.className = "mahlzeit-leere";
    leer.forEach(k => {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.kat = k.key;
      b.setAttribute("aria-label", `${k.label} planen`);
      b.textContent = `+ ${k.label}`;
      b.addEventListener("click", () => { offenerSlot = { datum, kat: k.key }; render(); });
      reihe.appendChild(b);
    });
    card.appendChild(reihe);
  }

  return card;
}

// Eine Mahlzeit: zugeklappt alle Gerichte untereinander, aufgeklappt jedes
// Gericht mit Portionen und Beilagen, darunter eine Auswahl für mehr.
function renderMahlzeit(datum, kategorie, tag) {
  const kat = kategorie.key;
  const slots = mahlzeitSlots(tag, kat);
  const belegt = slots.filter(slotGefuellt);
  const offen = !!offenerSlot && offenerSlot.datum === datum && offenerSlot.kat === kat;

  const zeile = document.createElement("div");
  zeile.className = "mahlzeit" + (offen ? " offen" : "") + (belegt.length ? " belegt" : "");

  const werte = belegt.length ? werteText(mahlzeitWerte(belegt)) : "";
  const mehrere = belegt.length > 1 || belegt.some(s => slotBeilagen(s).length);
  const kopf = document.createElement("button");
  kopf.type = "button";
  kopf.className = "mahlzeit-kopf";
  kopf.setAttribute("aria-expanded", offen ? "true" : "false");
  kopf.innerHTML = `
    <span class="mahlzeit-name" data-typ="${escapeAttr(kat)}">${escapeHtml(kategorie.label)}</span>
    <span class="mahlzeit-gericht">${offen
      ? (belegt.length ? `<span class="mahlzeit-dazu">${escapeHtml(mehrere && werte ? `Pro Person ${werte}` : "")}</span>` : `<span class="mahlzeit-leer">wählen</span>`)
      : belegt.length ? belegt.map(mahlzeitZeile).join("") : `<span class="mahlzeit-leer">wählen</span>`}</span>
    <span class="mahlzeit-pfeil">${offen ? "−" : "+"}</span>
  `;
  kopf.addEventListener("click", () => {
    offenerSlot = offen ? null : { datum, kat };
    render();
  });
  zeile.appendChild(kopf);
  if (!offen) return zeile;

  const auf = document.createElement("div");
  auf.className = "mahlzeit-auf";
  slots.forEach(slot => auf.appendChild(slot.art === "rezept"
    ? renderGericht(datum, kat, tag, slot)
    : renderResteBrotzeit(datum, kat, slot)));
  auf.appendChild(renderDazu(datum, kategorie, tag, slots));
  zeile.appendChild(auf);
  return zeile;
}

function mahlzeitZeile(slot) {
  const r = slotAnsicht(slot);
  const dazu = beilagenKurz(slot);
  const vk = vorkochHinweis(slot);
  return `<span class="mahlzeit-teil">${escapeHtml(slotGericht(slot))}${r ? ` <span class="mahlzeit-menge">${escapeHtml(portionenText(slotPortionen(slot)))} P</span>` : ""}
    ${dazu ? `<span class="mahlzeit-dazu">mit ${escapeHtml(dazu)}</span>` : ""}
    ${vk ? `<span class="mahlzeit-dazu vk">${escapeHtml(vk)}</span>` : ""}
    ${vortagText(slot) ? `<span class="mahlzeit-dazu vk">Am Tag davor: ${escapeHtml(vortagText(slot))}${vortagFertig(slot) ? " ✓" : ""}</span>` : ""}</span>`;
}

function vorkochHinweis(slot, quelle) {
  const vk = slot.art === "rezept" ? vorkochInfo(slot, quelle) : null;
  if (!vk) return "";
  return vk.kochtag
    ? `hier ${portionenText(vk.gruppe.portionen)} Portionen kochen, deckt ${vk.gruppe.nutzung.length} Mahlzeiten`
    : `vorgekocht am ${tagLabel(vk.gruppe.kochtag)}${vk.info.lagerung === "einfrieren" ? ", aus dem Gefrierfach" : ""}`;
}

// Einmal kochen, an mehreren Tagen essen: Die Portionen bleiben zusammen gleich,
// deshalb ändert sich die Einkaufsliste nicht. Ergibt die Portionen je Tag.
function portionenVerteilt(portionen, tage) {
  const halbe = Math.round(portionen * 2);
  return Array.from({ length: tage }, (_, i) => (Math.floor(halbe / tage) + (i < halbe % tage ? 1 : 0)) / 2);
}

// Zwei Tage gehen ab einer Portion, mehr nur, wenn jeder Tag eine ganze hat.
function verteilTage(portionen) {
  return [2, 3, 4, 5].filter(n => (n === 2 ? portionen >= 1 : portionen >= n));
}

// Ergibt die Tage, an denen das Gericht schon stand. Dann bleibt alles, wie es ist.
function slotVerteilen(datum, kat, slot, tage) {
  const daten = Array.from({ length: tage }, (_, i) => isoVon(plusTage(dateVon(datum), i)));
  const gleich = s => s.art === "rezept" && s.recipeId === slot.recipeId && slotOriginal(s) === slotOriginal(slot);
  const schonDa = daten.slice(1).filter(d => mahlzeitSlots(tagObjekt(d, false), kat).some(gleich));
  if (schonDa.length) return schonDa;

  const teile = portionenVerteilt(slotPortionen(slot), tage);
  const beilagen = Array.isArray(slot.beilagen)
    ? slot.beilagen.map(b => ({ id: b.id, teile: portionenVerteilt(b.portionen, tage) })) : null;
  const beilagenAm = i => beilagen && beilagen.filter(b => b.teile[i] > 0).map(b => ({ id: b.id, portionen: b.teile[i] }));
  daten.slice(1).forEach((d, i) => slotHinzu(tagObjekt(d, true), kat,
    { recipeId: slot.recipeId, fassung: slot.fassung, portionen: teile[i + 1], beilagen: beilagenAm(i + 1) }));
  slotAendern(slot, { portionen: teile[0], beilagen: beilagenAm(0) });
  return [];
}

// Am Kochtag kommt alles in den Topf, was später davon gegessen wird, samt Beilagen.
function kochenAusPlan(slot, quelle) {
  const vk = vorkochInfo(slot, quelle);
  const slots = vk && vk.kochtag ? vk.gruppe.nutzung.map(n => n.eintrag.slot) : [slot];
  const menge = slots.reduce((a, s) => a + slotPortionen(s), 0);
  const beilagen = [];
  slots.forEach(s => slotBeilagen(s).forEach(b => {
    const da = beilagen.find(x => x.id === b.id);
    if (da) da.portionen += b.portionen;
    else beilagen.push({ id: b.id, portionen: b.portionen });
  }));
  openCookMode(kochRezeptMitBeilagen(slotAnsicht(slot), menge, beilagen), menge);
}

function rezeptOption(id, aktuell) {
  const r = rezeptMitId(id);
  return `<option value="${escapeAttr(id)}"${id === aktuell ? " selected" : ""}>${escapeHtml(r.name + ((r.tags || []).includes("SPORT") ? " · SPORT" : ""))}</option>`;
}

function rezeptGruppe(titel, ids, aktuell) {
  return ids.length ? `<optgroup label="${escapeAttr(titel)}">${ids.map(id => rezeptOption(id, aktuell)).join("")}</optgroup>` : "";
}

function stepperHtml(wert, attribut) {
  return `<div class="stepper">
    <button type="button" ${attribut}="-0.5" aria-label="Weniger Portionen">−</button>
    <span class="val">${escapeHtml(portionenText(wert))}</span>
    <button type="button" ${attribut}="0.5" aria-label="Mehr Portionen">+</button>
  </div>`;
}

// Auswahl unter der Mahlzeit. Was schon drinsteht, fehlt in der Liste.
function renderDazu(datum, kategorie, tag, slots) {
  const kat = kategorie.key;
  const haupt = beilagenTraeger(slots);
  const drin = new Set(slots.filter(s => s.art === "rezept" && !slotOriginal(s)).map(s => s.recipeId));
  if (haupt) slotBeilagen(haupt).forEach(b => drin.add(b.id));
  const frei = ids => ids.filter(id => !drin.has(id));
  const { passend, weitere } = passendeRezepte(kat, tag.sporttag);
  const vorschlag = haupt ? beilagenVorschlag(rezeptMitId(haupt.recipeId)) : { standard: [], alternativ: [] };
  const passt = frei(vorschlag.standard.concat(vorschlag.alternativ));
  const beilagen = frei(alleBeilagen().map(x => x.id)).filter(id => !passt.includes(id));
  const gerichte = rezeptGruppe(`Passend zu ${kategorie.label}`, frei(passend.map(x => x.id)));
  const seiten = rezeptGruppe("Passt dazu", passt) + rezeptGruppe("Beilagen", beilagen);
  const rest = rezeptGruppe("Weitere Rezepte", frei(weitere.filter(x => x.typ !== "beilage").map(x => x.id)));

  const box = document.createElement("div");
  box.className = "mahlzeit-mehr";
  box.innerHTML = `
    <select aria-label="Zu ${escapeAttr(kategorie.label)} dazunehmen">
      <option value="">${slots.length ? "+ Gericht oder Beilage dazu" : "Gericht wählen"}</option>
      ${haupt ? seiten + gerichte + rest : gerichte + seiten + rest}
    </select>
    <div class="mahlzeit-chips">
      ${["reste", "brotzeit"].filter(a => !slots.some(s => s.art === a)).map(a =>
        `<button type="button" class="chip" data-art="${a}">+ ${ART_LABEL[a]}</button>`).join("")}
      ${slots.length > 1 ? `<button type="button" class="chip" data-act="leeren">Mahlzeit leeren</button>` : ""}
    </div>
  `;
  const dazu = was => {
    slotHinzu(tagObjekt(datum, true), kat, was);
    savePlan();
    render();
  };
  box.querySelector("select").addEventListener("change", e => { if (e.target.value) dazu({ recipeId: e.target.value }); });
  box.querySelectorAll("[data-art]").forEach(b => b.addEventListener("click", () => dazu({ art: b.dataset.art })));
  const leeren = box.querySelector('[data-act="leeren"]');
  if (leeren) leeren.addEventListener("click", () => {
    slots.slice().forEach(s => slotEntfernen(datum, kat, s));
    offenerSlot = null;
    render();
  });
  return box;
}

function gerichtWeg(box, datum, kat, slot) {
  box.querySelector('[data-act="weg"]').addEventListener("click", () => {
    slotEntfernen(datum, kat, slot);
    pruefePlanBezuege();
    render();
  });
}

function renderResteBrotzeit(datum, kat, slot) {
  const box = document.createElement("div");
  box.className = "gericht";
  box.innerHTML = `
    <div class="gericht-kopf">
      <span class="tag-art">${escapeHtml(ART_LABEL[slot.art])}</span>
      <button type="button" class="gericht-weg" data-act="weg" aria-label="${escapeAttr(ART_LABEL[slot.art])} entfernen">&times;</button>
    </div>
    <input type="text" class="tag-notiz" value="${escapeAttr(slot.notiz || "")}"
      placeholder="${slot.art === "reste" ? "woher, zum Beispiel von Montag" : "was dazu, zum Beispiel Brot und Aufstriche"}"
      aria-label="Notiz">
  `;
  box.querySelector(".tag-notiz").addEventListener("input", e => {
    slotAendern(slot, { notiz: e.target.value });
    aktualisiereKopiertext();
  });
  gerichtWeg(box, datum, kat, slot);
  return box;
}

function renderGericht(datum, kat, tag, slot) {
  const r = slotAnsicht(slot);
  const rBasis = rezeptMitId(slot.recipeId);
  const { passend, weitere } = passendeRezepte(kat, tag.sporttag);
  const ids = passend.concat(weitere).map(x => x.id);
  const vk = r ? vorkochHinweis(slot) : "";

  const box = document.createElement("div");
  box.className = "gericht";
  box.innerHTML = `
    <div class="gericht-kopf">
      <select class="gericht-wahl" aria-label="Gericht tauschen">
        ${r ? (ids.includes(slot.recipeId) ? "" : rezeptOption(slot.recipeId, slot.recipeId))
            : `<option value="${escapeAttr(slot.recipeId)}" selected>Unbekannt: ${escapeHtml(slot.recipeId)}</option>`}
        ${rezeptGruppe(`Passend zu ${katLabel(kat)}`, passend.map(x => x.id), slot.recipeId)}
        ${rezeptGruppe("Weitere Rezepte", weitere.map(x => x.id), slot.recipeId)}
      </select>
      <button type="button" class="gericht-weg" data-act="weg" aria-label="${escapeAttr(r ? r.name : slot.recipeId)} entfernen">&times;</button>
    </div>
    ${r ? `<div class="row-between portionen-zeile">
      ${festeMenge(slot) ? `<span class="prep-info">${slotPortionen(slot) === ergiebigkeit(r) ? `${escapeHtml(festeMengeName(r))}, ` : `${escapeHtml(portionenText(slotPortionen(slot)))} von `}${escapeHtml(portionenText(ergiebigkeit(r)))} Portionen</span>
      ${formUnvollstaendig(slot) ? `<button type="button" class="chip" data-act="ganze-form">${escapeHtml(festeMengeName(r))}</button>` : ""}`
      : `<span class="prep-info">Portionen${r.portionen_real ? `, Rezept ergibt ${escapeHtml(portionenText(r.portionen_real))}` : `, Rezeptbasis ${r.basis || 2}`}${r._variante === "original" ? " (Original)" : ""}</span>
      ${stepperHtml(slotPortionen(slot), "data-p")}`}
    </div>
    ${verteilTage(slotPortionen(slot)).length ? `<select class="verteilen" aria-label="Auf mehrere Tage verteilen">
      <option value="">Reicht für mehrere Tage?</option>
      ${verteilTage(slotPortionen(slot)).map(n => `<option value="${n}">bis ${escapeHtml(tagLabel(isoVon(plusTage(dateVon(datum), n - 1))))}: ${portionenVerteilt(slotPortionen(slot), n).map(portionenText).join(" + ")} P</option>`).join("")}
    </select>` : ""}
    ${vk ? `<div class="mahlzeit-vk">${escapeHtml(vk)}</div>` : ""}
    ${einordnungBox(r, { rand: "0" })}
    <div class="day-info">${[
      r.kcal ? r.kcal + " kcal" : "",
      r.protein ? r.protein + " g Eiweiß" : "",
      salzWert(r) != null ? salzText(salzWert(r)) + " Salz" : "",
      zeitText(r)
    ].filter(Boolean).map(escapeHtml).join(" · ")}</div>
    ${tag.sporttag && (r.tags || []).includes("Low Carb") ? `<div class="warn-lowcarb">Low Carb an einem Sporttag.</div>` : ""}
    ${r.rest ? `<div class="day-rest">Bleibt übrig: ${escapeHtml(String(r.rest))}</div>` : ""}
    ${abneigungen(r).length ? `<div class="warn-abneigung">Mag nicht alle: ${escapeHtml(abneigungText(abneigungen(r)))}</div>` : ""}
    <div class="beilagen-block"></div>
    <div class="mahlzeit-chips">
      <button type="button" class="chip" data-act="open">Rezept öffnen</button>
      <button type="button" class="chip" data-act="kochen">Kochmodus</button>
      <button type="button" class="chip${istGekochtSlot(datum, r) ? " active" : ""}" data-act="gekocht">${istGekochtSlot(datum, r) ? "gekocht ✓" : "gekocht"}</button>
      ${hatOriginal(rBasis) ? `<button type="button" class="chip${r._variante === "original" ? " active" : ""}" data-act="fassung">${r._variante === "original" ? "Original ✓" : "Original"}</button>` : ""}
    </div>` : ""}
  `;

  gerichtWeg(box, datum, kat, slot);
  box.querySelector(".gericht-wahl").addEventListener("change", e => {
    slotTauschen(slot, e.target.value);
    pruefePlanBezuege();
    render();
  });
  if (!r) return box;

  box.querySelectorAll("[data-p]").forEach(b => b.addEventListener("click", () => {
    slotPortionenSetzen(slot, slotPortionen(slot) + parseFloat(b.dataset.p));
    render();
  }));
  const formBtn = box.querySelector('[data-act="ganze-form"]');
  if (formBtn) formBtn.addEventListener("click", () => { slotAendern(slot, { portionen: null }); render(); });
  const fassungBtn = box.querySelector('[data-act="fassung"]');
  if (fassungBtn) fassungBtn.addEventListener("click", () => {
    slotAendern(slot, { fassung: slotOriginal(slot) ? "" : "original" });
    render();
  });
  box.querySelector('[data-act="open"]').addEventListener("click", () => openDetail(r.id));
  box.querySelector('[data-act="kochen"]').addEventListener("click", () => kochenAusPlan(slot));
  const verteilen = box.querySelector(".verteilen");
  if (verteilen) verteilen.addEventListener("change", e => {
    const tage = Number(e.target.value);
    if (!tage) return;
    const schonDa = slotVerteilen(datum, kat, slot, tage);
    render();
    meldung(schonDa.length ? `Steht am ${schonDa.map(tagLabel).join(" und ")} schon drin`
      : `Verteilt bis ${tagLabel(isoVon(plusTage(dateVon(datum), tage - 1)))}`);
  });
  box.querySelector('[data-act="gekocht"]').addEventListener("click", () => {
    const eigen = profil.rezepte[r.id] || {};
    // Beim Zurücknehmen kommt das Datum davor wieder, nicht einfach nichts.
    if (istGekochtSlot(datum, r)) patchSetzen(r.id, { gekocht_am: eigen.gekocht_davor, gekocht_davor: undefined });
    else patchSetzen(r.id, { gekocht_am: datum, gekocht_davor: eigen.gekocht_am });
    render();
  });
  renderBeilagenBlock(box.querySelector(".beilagen-block"), slot);
  return box;
}

// Beilagen eines Gerichts: jede mit Auswahl zum Tauschen und eigenen Portionen.
// Mag jemand aus dem Haushalt eine Beilage nicht, gibt es einen Knopf, der für
// diese Person eine Portion tauscht. Dazu kommen sie über die Auswahl darunter.
function renderBeilagenBlock(block, slot) {
  const liste = slotBeilagen(slot);
  const vorschlag = beilagenVorschlag(rezeptMitId(slot.recipeId));
  const eigen = Array.isArray(slot.beilagen) && vorschlag.standard.length > 0;
  if (!liste.length && !eigen) { block.remove(); return; }
  const setzen = neu => { slotAendern(slot, { beilagen: beilagenNormal(neu) }); render(); };
  const kopie = () => liste.map(b => Object.assign({}, b));

  const optionen = aktuell => {
    const oben = vorschlag.standard.concat(vorschlag.alternativ).filter((id, i, a) => a.indexOf(id) === i);
    // Eine Beilage kann inzwischen einen anderen Typ haben und muss trotzdem dastehen.
    const rest = [aktuell].concat(alleBeilagen().map(x => x.id)).filter((id, i, a) => !oben.includes(id) && a.indexOf(id) === i);
    return rezeptGruppe("Passt dazu", oben, aktuell) + rezeptGruppe("Weitere Beilagen", rest, aktuell);
  };

  const hinweise = [];
  liste.forEach((b, i) => {
    abneigungen(rezeptMitId(b.id)).forEach(x => {
      // Steht schon eine zusätzliche Beilage da, die diese Person mag, ist
      // vermutlich schon getauscht. Dann kein Knopf mehr.
      const ersatzDa = liste.some(y => !vorschlag.standard.includes(y.id) && !abneigungenVon(rezeptMitId(y.id), x.person).length);
      if (!ersatzDa) hinweise.push({ i, person: x.person, was: x.was });
    });
  });

  block.innerHTML = `
    <span class="label">Dazu</span>
    ${liste.map((b, i) => {
      const x = rezeptMitId(b.id);
      const ab = abneigungen(x);
      return `<div class="beilage-zeile" data-i="${i}">
        <select aria-label="Beilage tauschen">${optionen(b.id)}</select>
        <button type="button" class="gericht-weg" data-act="beilage-weg" aria-label="${escapeAttr(x.name)} entfernen">&times;</button>
        <span class="prep-info">${escapeHtml(x.kcal != null ? `${x.kcal} kcal je Portion` : "Portionen")}</span>
        ${stepperHtml(b.portionen, "data-bp")}
        ${ab.length ? `<div class="beilage-ab">${escapeHtml(abneigungText(ab))}</div>` : ""}
      </div>`;
    }).join("")}
    ${hinweise.map(h => `<button type="button" class="chip tauschen" data-tausch="${h.i}" data-person="${escapeAttr(h.person.name)}">${escapeHtml(rezeptMitId(liste[h.i].id).name)} für ${escapeHtml(h.person.name || "eine Person")} tauschen</button>`).join("")}
    ${eigen ? `<button type="button" class="chip" data-act="beilagen-zurueck">Vorschlag des Rezepts</button>` : ""}
  `;

  block.querySelectorAll(".beilage-zeile").forEach(z => {
    const i = Number(z.dataset.i);
    z.querySelector("select").addEventListener("change", e => {
      const neu = kopie();
      neu[i].id = e.target.value;
      setzen(neu);
    });
    z.querySelector('[data-act="beilage-weg"]').addEventListener("click", () => setzen(liste.filter((b, j) => j !== i)));
    z.querySelectorAll("[data-bp]").forEach(btn => btn.addEventListener("click", () => {
      const neu = kopie();
      const wert = neu[i].portionen + parseFloat(btn.dataset.bp);
      if (wert <= 0) neu.splice(i, 1); else neu[i].portionen = wert;
      setzen(neu);
    }));
  });
  block.querySelectorAll("[data-tausch]").forEach(btn => btn.addEventListener("click", () => {
    const person = haushalt.personen.find(p => p.name === btn.dataset.person) || null;
    setzen(beilageTauschen(slot, Number(btn.dataset.tausch), person));
  }));
  const zurueck = block.querySelector('[data-act="beilagen-zurueck"]');
  if (zurueck) zurueck.addEventListener("click", () => { slotAendern(slot, { beilagen: null }); render(); });
}

function istGekochtSlot(datum, r) {
  if (!r) return false;
  const p = profil.rezepte[r.id];
  return !!(p && p.gekocht_am === datum);
}

// ---------- VORKOCHEN, ANZEIGE ----------

function renderVorkochen() {
  const wrap = document.createElement("div");

  const label = document.createElement("span");
  label.className = "label";
  label.style.display = "block";
  label.style.margin = "26px 0 8px";
  label.textContent = "Vorkochen";
  wrap.appendChild(label);

  const gruppen = vorkochGruppen();
  const mittag = mittagPortionen();

  const summe = document.createElement("div");
  summe.className = "meal-prep";
  summe.innerHTML = `
    <div class="meal-prep-header">
      <span class="label" style="color:#B4B6B0">Mittagessen der Woche</span>
      <span class="meal-prep-value">${escapeHtml(portionenText(mittag))} / ${PREP_ZIEL}</span>
    </div>
    <div class="progress"><span style="width:${Math.min(100, (mittag / PREP_ZIEL) * 100)}%"></span></div>
    <div class="meal-prep-split">
      <span>${gruppen.length} Gericht(e) mehrfach eingeplant</span>
      <span>${escapeHtml(portionenText(gruppen.reduce((a, g) => a + g.portionen, 0)))} Portionen daraus</span>
    </div>
  `;
  wrap.appendChild(summe);

  if (!gruppen.length) {
    const leer = document.createElement("p");
    leer.className = "small-note";
    leer.textContent = "Steht dasselbe Gericht an zwei Stellen der Woche, rechnet die App hier automatisch zusammen, wie viel du am ersten Termin kochen musst.";
    wrap.appendChild(leer);
    return wrap;
  }

  const liste = document.createElement("div");
  liste.className = "prep-liste";
  gruppen.forEach(g => {
    const karte = document.createElement("div");
    karte.className = "prep-karte";
    const warnung = g.nutzung.find(n => n.lagerung === "zu lang");
    const frieren = g.nutzung.filter(n => n.lagerung === "einfrieren").reduce((a, n) => a + slotPortionen(n.eintrag.slot), 0);

    karte.innerHTML = `
      <div class="prep-kopf">
        <span class="prep-name">${escapeHtml(g.rezept.name)}</span>
        <span class="meal-prep-value" style="color:var(--text)">${escapeHtml(portionenText(g.portionen))} P</span>
      </div>
      <div class="prep-info">Kochen am ${escapeHtml(tagLabel(g.kochtag))}${g.haltbar ? `, hält ${g.haltbar} Tage` : ""}${frieren ? `, davon ${escapeHtml(portionenText(frieren))} einfrieren` : ""}</div>
      <div class="vk-nutzung">
        ${g.nutzung.map(n => `<div class="vk-zeile">
          <span>${escapeHtml(tagLabel(n.eintrag.tag.datum))} · ${escapeHtml(katLabel(n.eintrag.kat))}</span>
          <span class="prep-info">${escapeHtml(portionenText(slotPortionen(n.eintrag.slot)))} P · ${escapeHtml(n.abstand === 0 ? "am Kochtag" : n.lagerung === "einfrieren" ? "Gefrierfach" : n.lagerung === "zu lang" ? "zu spät" : "frisch")}</span>
        </div>`).join("")}
      </div>
      ${warnung ? `<div class="warn-lowcarb">Zwischen Kochtag und ${escapeHtml(tagLabel(warnung.eintrag.tag.datum))} liegen ${warnung.abstand} Tage, laut Rezept hält es ${g.haltbar}. Näher zusammenlegen oder einfrieren.</div>` : ""}
    `;
    liste.appendChild(karte);
  });
  wrap.appendChild(liste);

  return wrap;
}

// ---------- WOCHENÜBERSICHT ----------

function renderWochenuebersicht() {
  const wrap = document.createElement("div");
  const mahlzeiten = alleMahlzeiten();
  if (!mahlzeiten.length) return wrap;

  const gruppen = [];
  mahlzeiten.forEach(({ tag, kat, slots }) => {
    let g = gruppen.find(x => x.datum === tag.datum);
    if (!g) { g = { datum: tag.datum, zeilen: [], kcal: 0, protein: 0, salz: 0, hatSalz: false, sport: tag.sporttag }; gruppen.push(g); }
    g.zeilen.push(`${katLabel(kat)}: ${slots.map(slotText).join(" + ")}`);
    const w = mahlzeitWerte(slots);
    g.kcal += w.kcal;
    g.protein += w.protein;
    g.salz += w.salz;
    g.hatSalz = g.hatSalz || w.hatSalz;
    g.fehlt = g.fehlt || w.fehlt;
  });

  const label = document.createElement("span");
  label.className = "label";
  label.style.display = "block";
  label.style.margin = "26px 0 8px";
  label.textContent = "Übersicht";
  wrap.appendChild(label);

  const box = document.createElement("div");
  box.className = "day-card";
  box.innerHTML = gruppen.map(g => `
    <div class="uebersicht-tag">
      <div class="uebersicht-kopf">
        <span>${escapeHtml(tagLabel(g.datum))}${g.sport ? " · Sport" : ""}</span>
        <span class="uebersicht-zahlen">${escapeHtml(werteText(g).replace("Eiweiß", "EW"))}${g.hatSalz ? ` · ${salzText(g.salz)} Salz` : ""}</span>
      </div>
      ${g.zeilen.map(z => `<div class="uebersicht-zeile">${escapeHtml(z)}</div>`).join("")}
    </div>
  `).join("");
  wrap.appendChild(box);

  const reste = offeneReste();
  if (reste.length) {
    const rbox = document.createElement("div");
    rbox.className = "note-box";
    rbox.style.marginTop = "10px";
    rbox.innerHTML = `<strong>Reste im Kühlschrank</strong>${reste.map(x =>
      `<p>${escapeHtml(x.tag)}: ${escapeHtml(x.rest)} aus ${escapeHtml(x.quelle)}</p>`).join("")}`;
    const suchen = document.createElement("button");
    suchen.type = "button";
    suchen.className = "linkbtn";
    suchen.textContent = "Rezepte dazu suchen";
    suchen.addEventListener("click", () => {
      ui.search = String(reste[0].rest).replace(/^[½1-9/\s]+/, "").trim();
      ui.view = "katalog";
      saveUi();
      render();
      seiteNachOben();
    });
    rbox.appendChild(suchen);
    wrap.appendChild(rbox);
  }

  const note = document.createElement("p");
  note.className = "small-note";
  note.style.marginTop = "10px";
  note.textContent = "Summen aus rezepte.json, jeweils eine Portion pro Person.";
  wrap.appendChild(note);

  return wrap;
}

// ---------- WOCHENBLATT ----------

// Alles, was in der geplanten Woche zu tun ist, von der ersten bis zur letzten
// Mahlzeit, in Tagesreihenfolge und mit den Zutaten in der geplanten Menge.
function renderWochenblatt(quelle) {
  const wrap = document.createElement("div");
  const slots = alleSlots(quelle);

  if (!slots.length) {
    const leer = document.createElement("p");
    leer.className = "small-note";
    leer.textContent = "Noch nichts geplant. Wechsel auf Planen oder tipp im Katalog bei einem Rezept auf Einplanen.";
    wrap.appendChild(leer);
    return wrap;
  }

  const von = slots[0].tag.datum;
  const bis = slots[slots.length - 1].tag.datum;
  const gerichte = new Set(slots.filter(e => e.slot.art === "rezept").map(e => e.slot.recipeId));
  const tageAnzahl = new Set(slots.map(e => e.tag.datum)).size;

  const kopf = document.createElement("div");
  kopf.className = "wb-kopf";
  kopf.innerHTML = `
    <div class="wb-zeitraum">${escapeHtml(tagLabel(von))} bis ${escapeHtml(tagLabel(bis))}</div>
    <div class="wb-zahlen">${alleMahlzeiten(quelle).length} Mahlzeiten · ${gerichte.size} Gerichte · ${tageAnzahl} Tage</div>
  `;
  wrap.appendChild(kopf);

  const gruppen = vorkochGruppen(quelle);
  if (gruppen.length) {
    const vk = document.createElement("div");
    vk.className = "note-box";
    vk.style.marginBottom = "16px";
    vk.innerHTML = `<strong>Vorkochen</strong>${gruppen.map(g =>
      `<p>${escapeHtml(tagLabel(g.kochtag))}: ${escapeHtml(g.rezept.name)}, ${escapeHtml(portionenText(g.portionen))} Portionen für ${g.nutzung.length} Mahlzeiten</p>`).join("")}`;
    wrap.appendChild(vk);
  }

  let letzterTag = "";
  slots.forEach(({ tag, kat, slot }) => {
    if (tag.datum !== letzterTag) {
      letzterTag = tag.datum;
      const kopfzeile = document.createElement("div");
      kopfzeile.className = "wb-tag";
      kopfzeile.innerHTML = `<span>${escapeHtml(tagLabel(tag.datum))}</span>${tag.sporttag ? `<span class="wb-sport">Sporttag</span>` : ""}`;
      wrap.appendChild(kopfzeile);
    }
    wrap.appendChild(renderWochenblattKarte(tag, kat, slot, quelle));
  });

  const hinweis = document.createElement("p");
  hinweis.className = "small-note";
  hinweis.style.marginTop = "18px";
  hinweis.textContent = "Die Zutatenmengen sind auf die geplanten Portionen umgerechnet, nicht auf die Rezeptbasis.";
  wrap.appendChild(hinweis);

  return wrap;
}

function renderWochenblattKarte(tag, kat, slot, quelle) {
  const karte = document.createElement("div");
  karte.className = "wb-karte";

  if (slot.art !== "rezept") {
    karte.classList.add("schlicht");
    karte.innerHTML = `
      <span class="mahlzeit-name" data-typ="${escapeAttr(kat)}">${escapeHtml(katLabel(kat))}</span>
      <span class="wb-name">${escapeHtml(slotGericht(slot))}</span>
    `;
    return karte;
  }

  const r = slotAnsicht(slot);
  if (!r) return karte;

  const portionen = slotPortionen(slot);
  const factor = portionen / ergiebigkeit(r);
  const vk = vorkochInfo(slot, quelle);
  const zutaten = kochRezeptMitBeilagen(r, portionen, slotBeilagen(slot)).zutaten || [];

  const infos = [
    `${portionenText(portionen)} Portionen`,
    zeitText(r),
    r.kcal ? `${r.kcal} kcal` : "",
    r.protein ? `${r.protein} g Eiweiß` : "",
    salzWert(r) != null ? `${salzText(salzWert(r))} Salz` : ""
  ].filter(Boolean);

  karte.innerHTML = `
    <div class="wb-kartenkopf">
      <span class="mahlzeit-name" data-typ="${escapeAttr(kat)}">${escapeHtml(katLabel(kat))}</span>
      <span class="wb-name">${escapeHtml(r.name)}${r._variante === "original" ? " (Original)" : ""}</span>
    </div>
    <div class="wb-infos">${infos.map(escapeHtml).join(" · ")}</div>
    ${beilagenKurz(slot) ? `<div class="mahlzeit-beilagen">mit ${escapeHtml(beilagenKurz(slot))}</div>` : ""}
    ${vk && vk.gruppe.nutzung.length > 1 ? `<div class="mahlzeit-vk">${vk.kochtag
      ? `hier ${escapeHtml(portionenText(vk.gruppe.portionen))} Portionen kochen, deckt ${vk.gruppe.nutzung.length} Mahlzeiten`
      : `vorgekocht am ${escapeHtml(tagLabel(vk.gruppe.kochtag))}${vk.info.lagerung === "einfrieren" ? ", aus dem Gefrierfach" : ""}`}</div>` : ""}
    ${einordnungBox(r, { leichter: true, rand: "8px 0 0" })}
    ${r._variante !== "original" && r.varianten ? `<div class="day-rest">Varianten: ${escapeHtml(r.varianten)}</div>` : ""}
    <details class="klapp wb-klapp">
      <summary>Zutaten für ${escapeHtml(portionenText(portionen))} Portionen</summary>
      <div class="klapp-inhalt">
        <ul class="ingredients">
          ${zutaten.map((z, i) => `${z && z.gruppe && z.gruppe !== (zutaten[i - 1] || {}).gruppe ? `<li class="wb-gruppe">${escapeHtml(z.gruppe)}</li>` : ""}<li><span>${escapeHtml(z && z.name)}</span><span class="amount">${escapeHtml(zutatLine(z, factor, true))}</span></li>`).join("")}
        </ul>
      </div>
    </details>
    <div class="wb-aktionen">
      <button type="button" class="chip" data-act="detail">Rezept</button>
      <button type="button" class="chip stark" data-act="kochen">Kochmodus</button>
    </div>
  `;

  karte.querySelector('[data-act="detail"]').addEventListener("click", () => openDetail(r.id));
  karte.querySelector('[data-act="kochen"]').addEventListener("click", () => kochenAusPlan(slot, quelle));

  return karte;
}

// ---------- WOCHE ABSCHLIESSEN ----------

const URTEILE = ["Highlight", "kommt wieder", "war ok", "fliegt raus"];

function abschlussOeffnen() {
  const gesehen = new Map();
  alleSlots().forEach(({ tag, slot }) => {
    if (slot.art !== "rezept") return;
    const r = rezeptMitId(slot.recipeId);
    if (!r) return;
    const vorhanden = gesehen.get(r.id);
    const portionen = slotPortionen(slot);
    if (vorhanden) {
      vorhanden.portionen += portionen;
      if (tag.datum > vorhanden.datum) vorhanden.datum = tag.datum;
    } else {
      gesehen.set(r.id, {
        id: r.id,
        name: r.name,
        datum: tag.datum,
        portionen,
        urteil: r.urteil && URTEILE.includes(r.urteil) ? r.urteil : "",
        kind: typeof r.kind_isst === "boolean" ? r.kind_isst : null,
        real: null
      });
    }
  });

  abschluss = { gerichte: [...gesehen.values()], notiz: "" };
  scrollSperre(true);
  drawAbschluss();
}

function abschlussSchliessen() {
  abschluss = null;
  const el = document.getElementById("abschluss-sheet");
  if (el) el.remove();
  if (!detail && !cook) scrollSperre(false);
}

function drawAbschluss() {
  if (!abschluss) return;
  let el = document.getElementById("abschluss-sheet");
  if (!el) {
    el = document.createElement("div");
    el.id = "abschluss-sheet";
    el.className = "sheet";
    document.body.appendChild(el);
    el.addEventListener("click", (e) => { if (e.target === el) abschlussSchliessen(); });
  }

  const slots = alleSlots();
  const von = slots.length ? tagLabel(slots[0].tag.datum) : "";
  const bis = slots.length ? tagLabel(slots[slots.length - 1].tag.datum) : "";

  el.innerHTML = `
    <div class="sheet-inhalt">
      <div class="sheet-kopf">
        <div>
          <span class="label">Woche abschließen</span>
          <div class="sheet-titel">${escapeHtml(von)} bis ${escapeHtml(bis)}</div>
        </div>
        <button type="button" class="back" aria-label="Schließen">&times;</button>
      </div>
      <p class="small-note">Kurz durchgehen, dann wird die Planung geleert und landet im Archiv. Die Urteile stehen danach in deinem Profil.</p>

      <div class="ab-liste">
        ${abschluss.gerichte.map((g, i) => `
          <div class="ab-karte" data-i="${i}">
            <div class="ab-name">${escapeHtml(g.name)}</div>
            <div class="prep-info">${escapeHtml(tagLabel(g.datum))} · ${escapeHtml(portionenText(g.portionen))} Portionen geplant</div>
            <div class="segmented winzig">
              ${URTEILE.map(u => `<button type="button" data-urteil="${escapeAttr(u)}"${g.urteil === u ? ' class="aktiv"' : ""}>${escapeHtml(u)}</button>`).join("")}
            </div>
            <div class="row-between">
              <span class="prep-info">Kind hat gegessen</span>
              <div class="segmented winzig">
                <button type="button" data-kind="ja"${g.kind === true ? ' class="aktiv"' : ""}>ja</button>
                <button type="button" data-kind="nein"${g.kind === false ? ' class="aktiv"' : ""}>nein</button>
                <button type="button" data-kind="egal"${g.kind === null ? ' class="aktiv"' : ""}>keine Angabe</button>
              </div>
            </div>
            <div class="row-between">
              <span class="prep-info">Tatsächliche Portionen</span>
              <div class="stepper">
                <button type="button" data-real="-0.5" aria-label="Weniger">−</button>
                <span class="val">${g.real == null ? "–" : escapeHtml(portionenText(g.real))}</span>
                <button type="button" data-real="0.5" aria-label="Mehr">+</button>
              </div>
            </div>
          </div>`).join("")}
        ${abschluss.gerichte.length ? "" : `<p class="small-note">In dieser Woche steht kein Rezept, es gibt also nichts zu bewerten.</p>`}
      </div>

      <span class="label" style="display:block;margin:18px 0 8px">Notiz zur Woche</span>
      <textarea id="ab-notiz" placeholder="Was lief gut, was nicht. Hat das Vorkochen gereicht.">${escapeHtml(abschluss.notiz)}</textarea>

      <button class="btn primary full" type="button" id="ab-ok" style="margin-top:14px">Abschließen und Planung leeren</button>
      <button class="btn secondary full" type="button" id="ab-leer" style="margin-top:8px">Nur leeren, ohne Bewertung</button>
      <button class="btn secondary full" type="button" id="ab-abbruch" style="margin-top:8px">Abbrechen</button>
    </div>
  `;

  const notizFeld = el.querySelector("#ab-notiz");
  notizFeld.addEventListener("input", (e) => { abschluss.notiz = e.target.value; });

  // Beim Antippen wird nur die betroffene Karte angepasst. Ein Neuaufbau des
  // ganzen Blattes würde den Bildschirm jedes Mal nach oben springen lassen.
  el.querySelectorAll(".ab-karte").forEach(karte => {
    const g = abschluss.gerichte[parseInt(karte.dataset.i, 10)];

    const markiere = (knoepfe, treffer) => {
      knoepfe.forEach(b => b.classList.toggle("aktiv", b === treffer));
    };

    const urteilKnoepfe = [...karte.querySelectorAll("[data-urteil]")];
    urteilKnoepfe.forEach(b => {
      b.addEventListener("click", () => {
        g.urteil = g.urteil === b.dataset.urteil ? "" : b.dataset.urteil;
        markiere(urteilKnoepfe, g.urteil ? b : null);
      });
    });

    const kindKnoepfe = [...karte.querySelectorAll("[data-kind]")];
    kindKnoepfe.forEach(b => {
      b.addEventListener("click", () => {
        g.kind = b.dataset.kind === "ja" ? true : b.dataset.kind === "nein" ? false : null;
        markiere(kindKnoepfe, b);
      });
    });

    const wert = karte.querySelector(".stepper .val");
    karte.querySelectorAll("[data-real]").forEach(b => {
      b.addEventListener("click", () => {
        const start = g.real == null ? g.portionen : g.real;
        g.real = portionenNormal(start + parseFloat(b.dataset.real));
        if (wert) wert.textContent = portionenText(g.real);
      });
    });
  });

  el.querySelector(".back").addEventListener("click", abschlussSchliessen);
  el.querySelector("#ab-abbruch").addEventListener("click", abschlussSchliessen);
  el.querySelector("#ab-leer").addEventListener("click", () => {
    if (!confirm("Planung ohne Bewertung leeren?")) return;
    planLeeren();
    abschlussSchliessen();
    render();
    meldung("Planung geleert");
  });
  el.querySelector("#ab-ok").addEventListener("click", abschlussSpeichern);
}

function planLeeren() {
  plan = { tage: [] };
  savePlan();
  einkaufNeueWoche();
  gewaehltesDatum = null;
  offenerSlot = null;
  pruefePlanBezuege();
}

function abschlussSpeichern() {
  const slots = alleSlots();
  const eintrag = {
    id: "w" + Date.now(),
    von: slots.length ? slots[0].tag.datum : heuteIso(),
    bis: slots.length ? slots[slots.length - 1].tag.datum : heuteIso(),
    abgeschlossen: heuteIso(),
    notiz: abschluss.notiz || "",
    gerichte: abschluss.gerichte.map(g => ({
      id: g.id, name: g.name, urteil: g.urteil, kind: g.kind, portionen: g.portionen, real: g.real
    })),
    tage: JSON.parse(JSON.stringify(plan.tage))
  };

  // Urteile wandern in die Rezeptebene, damit sie im Katalog und im Export stehen.
  abschluss.gerichte.forEach(g => {
    const felder = { gekocht_am: g.datum };
    if (g.urteil) felder.urteil = g.urteil;
    if (g.kind !== null) felder.kind_isst = g.kind;
    if (g.real != null) felder.portionen_real = g.real;
    patchSetzen(g.id, felder);
  });

  archiv.unshift(eintrag);
  if (archiv.length > 30) archiv = archiv.slice(0, 30);
  saveArchiv();

  planLeeren();
  abschlussSchliessen();
  render();
  meldung("Woche abgeschlossen und archiviert");
}

function wochenRueckblickText(eintrag) {
  const zeilen = [`Rückblick ${tagLabel(eintrag.von)} bis ${tagLabel(eintrag.bis)}`];
  eintrag.gerichte.forEach(g => {
    const teile = [];
    if (g.urteil) teile.push(g.urteil);
    if (g.kind === true) teile.push("Kind hat gegessen");
    if (g.kind === false) teile.push("Kind hat nicht gegessen");
    if (g.real != null) teile.push(`${portionenText(g.real)} statt ${portionenText(g.portionen)} Portionen`);
    zeilen.push(`${g.name}: ${teile.length ? teile.join(", ") : "kein Urteil"}`);
  });
  if (eintrag.notiz) {
    zeilen.push("");
    zeilen.push(`Notiz: ${eintrag.notiz}`);
  }
  return zeilen.join("\n");
}

// ---------- PLAN TEILEN ----------

// Der Plan wird in einen kurzen Code gepackt, der als Text weitergegeben oder
// an die Adresse der App gehängt werden kann. Kein Server, alles im Link.
const CODE_PRAEFIX = "futterassi1:";
const ART_CODE = ["rezept", "reste", "brotzeit"];

function b64Encode(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  bytes.forEach(b => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64Decode(code) {
  const roh = String(code).replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(roh + "=".repeat((4 - roh.length % 4) % 4));
  const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function planCode(quelle) {
  const q = quelle || plan;
  const daten = {
    v: 1,
    t: q.tage.filter(tagHatInhalt).map(tag => [
      tag.datum,
      tag.sporttag ? 1 : 0,
      // Mehrere Gerichte einer Mahlzeit sind mehrere Einträge mit derselben Nummer.
      KATEGORIE_KEYS.flatMap((k, i) => mahlzeitSlots(tag, k).filter(slotGefuellt).map(slot => {
        const m = [i, ART_CODE.indexOf(slot.art), slot.art === "rezept" ? slot.recipeId : (slot.notiz || ""), slot.portionen || 0, slot.fassung === "original" ? 1 : 0];
        if (slot.art === "rezept" && Array.isArray(slot.beilagen)) m.push(slot.beilagen.map(b => [b.id, b.portionen]));
        return m;
      }))
    ])
  };
  return CODE_PRAEFIX + b64Encode(JSON.stringify(daten));
}

function planAusCode(text) {
  const roh = String(text || "").trim();
  const stelle = roh.indexOf(CODE_PRAEFIX);
  if (stelle < 0) return null;
  const code = roh.slice(stelle + CODE_PRAEFIX.length).split(/[\s"'<>]/)[0];
  let daten;
  try {
    daten = JSON.parse(b64Decode(code));
  } catch (e) {
    return null;
  }
  if (!daten || daten.v !== 1 || !Array.isArray(daten.t)) return null;

  const tage = [];
  daten.t.forEach(eintrag => {
    if (!Array.isArray(eintrag) || !istIso(eintrag[0])) return;
    const mahlzeiten = {};
    (Array.isArray(eintrag[2]) ? eintrag[2] : []).forEach(m => {
      if (!Array.isArray(m)) return;
      const kat = KATEGORIE_KEYS[m[0]];
      const art = ART_CODE[m[1]] || "rezept";
      if (!kat) return;
      (mahlzeiten[kat] = mahlzeiten[kat] || []).push({
        art,
        recipeId: art === "rezept" ? String(m[2] || "") : "",
        portionen: portionenNormal(m[3]),
        notiz: art === "rezept" ? "" : String(m[2] || ""),
        fassung: art === "rezept" && m[4] === 1 ? "original" : "",
        beilagen: art === "rezept" && Array.isArray(m[5])
          ? beilagenNormal(m[5].filter(Array.isArray).map(b => ({ id: String(b[0] || ""), portionen: b[1] })))
          : null
      });
    });
    tage.push({ datum: eintrag[0], sporttag: eintrag[1] === 1, mahlzeiten });
  });
  tage.sort((a, b) => (a.datum < b.datum ? -1 : 1));
  return { tage };
}

function teilenLink(quelle) {
  const basis = location.origin + location.pathname;
  return `${basis}#plan=${planCode(quelle).slice(CODE_PRAEFIX.length)}`;
}

// Beim Start prüfen, ob die Adresse einen geteilten Plan mitbringt.
function geteiltenPlanLesen() {
  const treffer = String(location.hash || "").match(/[#&]plan=([^&]+)/);
  if (!treffer) return;
  const geteilt = planAusCode(CODE_PRAEFIX + treffer[1]);
  if (!geteilt || !geteilt.tage.length) return;
  geteilterPlan = geteilt;
  ui.view = "planung";
  try {
    history.replaceState(null, "", location.pathname + location.search);
  } catch (e) {
    /* egal */
  }
}

function renderGeteilt() {
  const wrap = document.createElement("div");
  wrap.className = "section";

  const banner = document.createElement("div");
  banner.className = "note-box geteilt";
  banner.innerHTML = `
    <strong>Geteilter Plan</strong>
    <p>Diese Woche kommt aus einem Link, deine eigene Planung ist unberührt. Rezepte, Zutaten und Kochmodus funktionieren hier ganz normal.</p>
  `;

  const uebernehmen = document.createElement("button");
  uebernehmen.className = "btn primary full";
  uebernehmen.type = "button";
  uebernehmen.style.marginTop = "10px";
  uebernehmen.textContent = "Als meine Planung übernehmen";
  uebernehmen.addEventListener("click", () => {
    if (plan.tage.length && !confirm("Deine eigene Planung auf diesem Gerät ersetzen?")) return;
    plan = { tage: geteilterPlan.tage };
    savePlan();
    einkaufNeueWoche();
    geteilterPlan = null;
    pruefePlanBezuege();
    render();
    meldung("Planung übernommen");
  });
  banner.appendChild(uebernehmen);

  const code = document.createElement("button");
  code.className = "btn secondary full";
  code.type = "button";
  code.style.marginTop = "8px";
  code.textContent = "Code kopieren, für die App vom Homescreen";
  code.addEventListener("click", () => copyToClipboard(planCode(geteilterPlan), code, "Code kopieren, für die App vom Homescreen"));
  banner.appendChild(code);

  const weg = document.createElement("button");
  weg.className = "btn secondary full";
  weg.type = "button";
  weg.style.marginTop = "8px";
  weg.textContent = "Zurück zu meiner Planung";
  weg.addEventListener("click", () => {
    geteilterPlan = null;
    render();
  });
  banner.appendChild(weg);

  wrap.appendChild(banner);
  wrap.appendChild(renderWochenblatt(geteilterPlan));
  return wrap;
}

// ---------- IMPORT ----------

function renderImportPanel() {
  const box = document.createElement("div");
  box.style.marginTop = "18px";

  box.innerHTML = `
    <span class="label" style="display:block;margin-bottom:8px">Aus dem Chat übernehmen</span>
    <p class="small-note" style="margin-top:0">
      Plan-Text aus dem Chat hier einfügen, gleiches Format wie der Kopiertext.
      Ein geteilter Link oder Code aus der App funktioniert hier ebenfalls.
      Ersetzt die aktuelle Wochenplanung auf diesem Gerät.
    </p>
    <div class="copy-panel">
      <textarea id="import-text" placeholder="Mi 19.08.: Griechischer Kritharaki-Salat (Sporttag)
Do 20.08. (Mittag): Linsen-Bolognese
Fr 21.08.: Reste von Mittwoch"></textarea>
    </div>
    <button class="btn secondary full" type="button" id="import-btn" style="margin-top:8px">Übernehmen</button>
    <div id="import-result" class="small-note" style="margin-bottom:0"></div>
  `;

  const resultEl = box.querySelector("#import-result");
  if (importErgebnis) resultEl.textContent = importErgebnis;

  box.querySelector("#import-btn").addEventListener("click", () => {
    const text = box.querySelector("#import-text").value;
    if (!text.trim()) return;
    if (plan.tage.length && !confirm("Aktuelle Wochenplanung auf diesem Gerät ersetzen?")) return;
    const ausCode = planAusCode(text);
    if (ausCode) {
      plan = { tage: ausCode.tage };
      savePlan();
      pruefePlanBezuege();
      importErgebnis = `Geteilte Planung übernommen: ${ausCode.tage.length} Tag(e).`;
      offenerSlot = null;
      if (ausCode.tage.length) kalenderAnker = isoVon(montagVon(dateVon(ausCode.tage[0].datum)));
      render();
      return;
    }
    const result = parseImportText(text);
    plan.tage = result.tage;
    savePlan();
    pruefePlanBezuege();
    importErgebnis = importMeldung(result);
    if (result.tage.length) kalenderAnker = isoVon(montagVon(dateVon(result.tage[0].datum)));
    offenerSlot = null;
    render();
  });

  return box;
}

function importMeldung(result) {
  const anzahl = result.tage.reduce((a, t) => a + KATEGORIE_KEYS.filter(k => mahlzeitSlots(t, k).length).length, 0);
  const parts = [`${anzahl} Mahlzeit(en) an ${result.tage.length} Tag(en) übernommen`];
  if (result.prepZeilen) parts.push(`${result.prepZeilen} Meal-Prep-Zeile(n) übersprungen, das Vorkochen rechnet die App jetzt selbst aus`);
  if (result.ohneDatum) parts.push(`${result.ohneDatum} Zeile(n) ohne erkennbares Datum übersprungen`);
  if (result.unmatched.length) parts.push(`nicht erkannt: ${result.unmatched.map(l => `"${l}"`).join(", ")}`);
  return parts.join(", ") + ".";
}

// Format bleibt kompatibel: "Tag: Rezeptname (Sporttag)", Kategorie in Klammern
// hinter dem Tag, Portionen als xN hinter dem Namen. Mehrere Zeilen für dieselbe
// Mahlzeit ergeben mehrere Gerichte.
function parseImportText(text) {
  const tage = [];
  const unmatched = [];
  let ohneDatum = 0;
  let prepZeilen = 0;
  let prepModus = false;

  const holeTag = (datum) => {
    let t = tage.find(x => x.datum === datum);
    if (!t) { t = { datum, sporttag: false, mahlzeiten: {} }; tage.push(t); }
    return t;
  };

  String(text).replace(/^\uFEFF/, "").split(/\r?\n/).forEach(raw => {
    const line = raw.trim()
      .replace(/^[-*•]\s+/, "")
      .replace(/\*\*/g, "")
      .replace(/\s+/g, " ");
    if (!line) { prepModus = false; return; }

    if (/^meal\s*prep\s*:?\s*$/i.test(line)) { prepModus = true; return; }
    if (/^[^:]{1,40}:\s*$/.test(line)) return;

    if (/^meal\s*prep\s*:/i.test(line) || prepModus) { prepZeilen++; return; }

    const dayMatch = line.match(/^([^:]{1,40}):\s*(.+)$/);
    if (!dayMatch) { unmatched.push(line); return; }

    let labelTeil = dayMatch[1].trim();
    let kategorie = "abendessen";
    const katMatch = labelTeil.match(/^(.*?)\s*\((frühstück|fruehstueck|mittag|abend|abendessen|snack)\)\s*$/i);
    if (katMatch) {
      labelTeil = katMatch[1].trim();
      const k = katMatch[2].toLowerCase();
      kategorie = k.startsWith("fr") ? "fruehstueck" : k === "mittag" ? "mittag" : k === "snack" ? "snack" : "abendessen";
    }

    let name = dayMatch[2].trim();
    let sporttag = false;
    const sportMatch = name.match(/^(.*?)\s*\((?:sporttag|sport)\)\s*$/i);
    if (sportMatch) { name = sportMatch[1].trim(); sporttag = true; }

    let portionen = null;
    const mengeMatch = name.match(/^(.*?)\s*[x×]\s*(\d+(?:[.,]\d)?)\s*$/i);
    if (mengeMatch) {
      name = mengeMatch[1].trim();
      portionen = portionenNormal(String(mengeMatch[2]).replace(",", "."));
    }

    let fassung = "";
    const origMatch = name.match(/^(.*?)\s*\((?:original|originalfassung)\)\s*$/i);
    if (origMatch) { name = origMatch[1].trim(); fassung = "original"; }

    const datum = labelZuIso(labelTeil);
    if (!datum) { ohneDatum++; return; }

    const tag = holeTag(datum);
    if (sporttag) tag.sporttag = true;

    const artMatch = name.match(/^(reste|brotzeit)\b[,:]?\s*(.*)$/i);
    if (artMatch) {
      slotHinzu(tag, kategorie, { art: artMatch[1].toLowerCase(), notiz: artMatch[2].trim() });
      return;
    }

    const r = findRecipeByName(name);
    if (r) slotHinzu(tag, kategorie, { recipeId: r.id, portionen, fassung: fassung === "original" && hatOriginal(r) ? "original" : "" });
    else unmatched.push(line);
  });

  tage.sort((a, b) => (a.datum < b.datum ? -1 : 1));
  return { tage, unmatched, ohneDatum, prepZeilen };
}

function normName(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/[^a-zäöü0-9]+/g, " ")
    .trim();
}

function findRecipeByName(name) {
  const n = normName(name);
  if (!n) return null;

  const exakt = RECIPES.filter(r => normName(r.name) === n);
  if (exakt.length === 1) return exakt[0];

  const teil = RECIPES.filter(r => {
    const rn = normName(r.name);
    return rn.includes(n) || n.includes(rn);
  });
  if (teil.length === 1) return teil[0];
  if (teil.length > 1) {
    const sortiert = teil.slice().sort((a, b) => a.name.length - b.name.length);
    return sortiert[0].name.length < sortiert[1].name.length ? sortiert[0] : null;
  }

  const worte = n.split(" ").filter(w => w.length > 3);
  if (!worte.length) return null;
  const bewertet = RECIPES.map(r => {
    const rw = normName(r.name).split(" ");
    return { r, score: worte.filter(w => rw.some(x => x.startsWith(w) || w.startsWith(x))).length };
  }).sort((a, b) => b.score - a.score);
  if (bewertet.length && bewertet[0].score >= 2 && (!bewertet[1] || bewertet[0].score > bewertet[1].score)) {
    return bewertet[0].r;
  }
  return null;
}

// ---------- KOPIERTEXT ----------

function renderKopiertext() {
  const wrap = document.createElement("div");

  const label = document.createElement("span");
  label.className = "label";
  label.style.display = "block";
  label.style.margin = "0 0 8px";
  label.textContent = "Kopiertext für den Chat";
  wrap.appendChild(label);

  const panel = document.createElement("div");
  panel.className = "copy-panel";
  const out = document.createElement("textarea");
  out.readOnly = true;
  out.id = "kopiertext";
  out.value = buildKopiertext();
  panel.appendChild(out);
  wrap.appendChild(panel);

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn secondary full";
  btn.style.marginTop = "8px";
  btn.textContent = "Kopiertext kopieren";
  btn.addEventListener("click", () => copyToClipboard(out.value, btn, "Kopiertext kopieren"));
  wrap.appendChild(btn);

  const linkBtn = document.createElement("button");
  linkBtn.type = "button";
  linkBtn.className = "btn secondary full";
  linkBtn.style.marginTop = "8px";
  linkBtn.textContent = "Link zur Woche kopieren";
  linkBtn.addEventListener("click", () => copyToClipboard(teilenLink(), linkBtn, "Link zur Woche kopieren"));
  wrap.appendChild(linkBtn);

  return wrap;
}

// Kurzfassung zum Verschicken, ohne die Chat-Formalitäten.
function wochenText() {
  const zeilen = [];
  let letzterTag = "";
  alleMahlzeiten().forEach(({ tag, kat, slots }) => {
    if (tag.datum !== letzterTag) {
      zeilen.push(`${tagLabel(tag.datum)}${tag.sporttag ? " (Sport)" : ""}`);
      letzterTag = tag.datum;
    }
    zeilen.push(`  ${katLabel(kat)}: ${slots.map(slotText).join(" + ")}`);
  });
  return zeilen.join("\n");
}

function aktualisiereKopiertext() {
  const out = document.getElementById("kopiertext");
  if (out) out.value = buildKopiertext();
}

function buildKopiertext() {
  const lines = [];
  alleSlots().forEach(({ tag, kat, slot }) => {
    const gericht = slotGericht(slot);
    if (!gericht) return;
    const katTeil = kat !== "abendessen" ? ` (${katLabel(kat)})` : "";
    const r = slot.art === "rezept" ? rezeptMitId(slot.recipeId) : null;
    const menge = r && slotPortionen(slot) !== STANDARD_PORTIONEN ? ` x${portionenText(slotPortionen(slot))}` : "";
    lines.push(`${tagLabel(tag.datum)}${katTeil}: ${gericht}${menge}${tag.sporttag ? " (Sporttag)" : ""}`);
    // Standardbeilagen bringt das Rezept selbst mit, nur Dazugenommenes steht extra.
    const standard = r ? beilagenVorschlag(r).standard : [];
    slotBeilagen(slot).filter(b => !standard.includes(b.id)).forEach(b => {
      lines.push(`${tagLabel(tag.datum)}${katTeil}: ${rezeptMitId(b.id).name}${b.portionen !== slotPortionen(slot) ? ` x${portionenText(b.portionen)}` : ""}`);
    });
  });

  // Vorkochen im gewohnten Format, damit der Chat es unverändert lesen kann.
  const prep = vorkochGruppen().map(g => `Meal Prep: ${g.rezept.name}${g.original ? " (Original)" : ""} x${portionenText(g.portionen)}`);
  if (prep.length) {
    lines.push("");
    lines.push(...prep);
  }
  return lines.join("\n");
}

// ---------- WÄCHTER ----------

// Die Prüfungen arbeiten mit dem, was in rezepte.json steht. Eine Salzangabe
// gibt es dort nicht, deshalb läuft der Salzblick über die Tags, nicht über Zahlen.
function wochenHinweise() {
  const hinweise = [];
  const gerichte = alleSlots()
    .filter(e => e.slot.art === "rezept")
    .map(e => ({ tag: e.tag, kat: e.kat, r: slotAnsicht(e.slot) }))
    .filter(x => x.r);

  // Nur Information, keine Grenze. Genuss ist ausdrücklich erlaubt.
  const genuss = gerichte.filter(x => einordnung(x.r).stufe === "genuss");
  if (genuss.length) {
    hinweise.push(`Genuss in dieser Woche: ${genuss.map(x => x.r.name + (x.r._variante === "original" ? " (Original)" : "")).join(", ")}. ${genuss.length} von ${gerichte.length} Gerichten.`);
  }

  const salzig = gerichte.filter(x => (x.r.tags || []).some(t => String(t).toLowerCase().includes("salzig")));
  if (salzig.length > 1) {
    hinweise.push(`Salzig-herzhaft: ${salzig.map(x => x.r.name).join(", ")}. Zur Info, in rezepte.json steht kein Salzwert, das ist nur der Tag-Blick.`);
  }

  const werte = alleMahlzeiten().map(m => mahlzeitWerte(m.slots));
  if (werte.some(w => w.hatSalz)) {
    const tage = new Set(gerichte.map(x => x.tag.datum)).size || 1;
    const proTag = werte.reduce((a, w) => a + w.salz, 0) / tage;
    hinweise.push(`Salz aus den geplanten Gerichten: im Schnitt ${salzText(proTag)} pro Tag und Person, ohne Frühstück und Brotzeit.`);
  }

  const heute = new Date();
  const kuerzlich = gerichte.filter(x => {
    if (!istIso(x.r.gekocht_am)) return false;
    const tage = (heute - dateVon(x.r.gekocht_am)) / 86400000;
    return tage >= 0 && tage <= 7;
  });
  if (kuerzlich.length) {
    hinweise.push(`Erst vor Kurzem gekocht: ${kuerzlich.map(x => `${x.r.name} (${x.r.gekocht_am})`).join(", ")}.`);
  }

  return hinweise;
}

// ---------- RESTE ----------

function offeneReste() {
  const reste = [];
  alleSlots().forEach(({ tag, slot }) => {
    if (slot.art !== "rezept") return;
    const r = rezeptMitId(slot.recipeId);
    if (r && r.rest) reste.push({ tag: tagLabel(tag.datum), rest: String(r.rest), quelle: r.name });
  });
  return reste;
}

// ---------- DATEN-REITER ----------

function renderDaten() {
  const wrap = document.createElement("div");
  wrap.className = "section";

  const geaendert = geaenderteRezepte();

  if (driftHinweis.length) {
    const warn = document.createElement("div");
    warn.className = "note-box exception";
    warn.style.marginBottom = "14px";
    warn.innerHTML = `<strong>Original hat sich geändert</strong><p>Bei ${escapeHtml(driftHinweis.join(", "))} sieht das Feld in ${escapeHtml(DATA_FILE)} inzwischen anders aus als zu dem Zeitpunkt, als du es angepasst hast. Prüf, ob deine Änderung noch stimmt, oder setz sie zurück.</p>`;
    wrap.appendChild(warn);
  }

  if (angekommen.length) {
    const ok = document.createElement("div");
    ok.className = "note-box";
    ok.style.marginBottom = "14px";
    ok.innerHTML = `<strong>Im Repo angekommen</strong><p>${escapeHtml(angekommen.join(", "))}. Die lokalen Änderungen dazu stehen jetzt in ${escapeHtml(DATA_FILE)} und wurden hier aufgeräumt.</p>`;
    wrap.appendChild(ok);
  }

  wrap.appendChild(renderProfilKarte());
  if (geaendert.length) wrap.appendChild(repoKarte(geaendert));

  // Rückblick
  const label2 = document.createElement("span");
  label2.className = "label";
  label2.style.display = "block";
  label2.style.margin = "24px 0 8px";
  label2.textContent = "Rückblick";
  wrap.appendChild(label2);

  const gekocht = kuerzlichGekocht();
  if (!gekocht.length) {
    const leer = document.createElement("p");
    leer.className = "small-note";
    leer.textContent = "In den letzten drei Wochen nichts als gekocht markiert. Das geht in der Planung auf der Tageskarte.";
    wrap.appendChild(leer);
  }

  gekocht.forEach(r => {
    const karte = document.createElement("div");
    karte.className = "day-card";
    karte.style.marginBottom = "10px";
    const urteile = URTEILE;
    karte.innerHTML = `
      <div class="prep-kopf">
        <span class="prep-name">${escapeHtml(r.name)}</span>
        <span class="prep-info">${escapeHtml(r.gekocht_am)}</span>
      </div>
      <div class="segmented winzig urteil">
        ${urteile.map(u => `<button type="button" data-urteil="${escapeAttr(u)}"${r.urteil === u ? ' class="aktiv"' : ""}>${escapeHtml(u)}</button>`).join("")}
      </div>
    `;
    karte.querySelectorAll("[data-urteil]").forEach(b => {
      b.addEventListener("click", () => {
        const wert = b.dataset.urteil;
        patchSetzen(r.id, { urteil: r.urteil === wert ? undefined : wert });
        render();
      });
    });
    wrap.appendChild(karte);
  });

  if (gekocht.length) {
    wrap.appendChild(textBlock("Rückblick für den Chat", rueckblickText(),
      "Nur zum Besprechen. Gespeichert sind die Urteile in deinem Profil auf diesem Gerät."));
  }

  // Archiv abgeschlossener Wochen
  const labelA = document.createElement("span");
  labelA.className = "label";
  labelA.style.display = "block";
  labelA.style.margin = "24px 0 8px";
  labelA.textContent = "Abgeschlossene Wochen";
  wrap.appendChild(labelA);

  if (!archiv.length) {
    const leer = document.createElement("p");
    leer.className = "small-note";
    leer.textContent = "Noch keine. In der Planung unten auf Woche abschließen tippen.";
    wrap.appendChild(leer);
  }

  archiv.forEach(eintrag => {
    const karte = document.createElement("div");
    karte.className = "day-card";
    karte.style.marginBottom = "10px";
    const mitUrteil = eintrag.gerichte.filter(g => g.urteil).length;
    karte.innerHTML = `
      <div class="prep-kopf">
        <span class="prep-name">${escapeHtml(tagLabel(eintrag.von))} bis ${escapeHtml(tagLabel(eintrag.bis))}</span>
        <span class="prep-info">${eintrag.gerichte.length} Gerichte</span>
      </div>
      <span class="prep-info">${mitUrteil} bewertet${eintrag.notiz ? " · Notiz vorhanden" : ""}</span>
      <div class="ab-gerichte">
        ${eintrag.gerichte.map(g => `<div class="vk-zeile">
          <span>${escapeHtml(g.name)}</span>
          <span class="prep-info">${escapeHtml(g.urteil || "kein Urteil")}${g.kind === true ? " · Kind ja" : g.kind === false ? " · Kind nein" : ""}</span>
        </div>`).join("")}
      </div>
      ${eintrag.notiz ? `<div class="day-rest">${escapeHtml(eintrag.notiz)}</div>` : ""}
      <div class="day-actions">
        <button class="btn secondary" type="button" data-act="kopieren">Rückblick kopieren</button>
        <button class="btn secondary" type="button" data-act="zurueck">Wiederherstellen</button>
        <button class="btn secondary" type="button" data-act="weg">Löschen</button>
      </div>
    `;
    karte.querySelector('[data-act="kopieren"]').addEventListener("click", (e) =>
      copyToClipboard(wochenRueckblickText(eintrag), e.currentTarget, "Rückblick kopieren"));
    karte.querySelector('[data-act="zurueck"]').addEventListener("click", () => {
      if (plan.tage.length && !confirm("Aktuelle Planung ersetzen?")) return;
      plan = { tage: JSON.parse(JSON.stringify(eintrag.tage || [])) };
      savePlan();
      einkaufNeueWoche();
      plan = loadPlan();
      pruefePlanBezuege();
      ui.view = "planung";
      saveUi();
      render();
      meldung("Woche wiederhergestellt");
    });
    karte.querySelector('[data-act="weg"]').addEventListener("click", () => {
      if (!confirm("Diesen Eintrag aus dem Archiv löschen?")) return;
      archiv = archiv.filter(x => x !== eintrag);
      saveArchiv();
      render();
    });
    wrap.appendChild(karte);
  });

  // Haushalt
  const labelH = document.createElement("span");
  labelH.className = "label";
  labelH.style.display = "block";
  labelH.style.margin = "24px 0 8px";
  labelH.textContent = "Haushalt";
  wrap.appendChild(labelH);
  wrap.appendChild(renderHaushaltKarte());

  // Darstellung
  const labelD = document.createElement("span");
  labelD.className = "label";
  labelD.style.display = "block";
  labelD.style.margin = "24px 0 8px";
  labelD.textContent = "Darstellung";
  wrap.appendChild(labelD);

  const dar = document.createElement("div");
  dar.className = "day-card";
  dar.style.marginBottom = "18px";
  dar.innerHTML = `
    <p class="small-note" style="margin-top:0">Schriftgröße für Rezepte, Zutaten und Kochmodus. Die Seite selbst bleibt fest, damit beim Kochen nichts verrutscht.</p>
    <div class="segmented">
      ${[["normal", "Normal"], ["gross", "Groß"], ["riesig", "Riesig"]].map(([k, t]) =>
        `<button type="button" data-groesse="${k}"${ui.textgroesse === k ? ' class="aktiv"' : ""}>${t}</button>`).join("")}
    </div>
    <p class="small-note" style="margin:16px 0 8px">Womit die App beim Öffnen beginnt.</p>
    <div class="segmented">
      ${[["planung", "Heute und Planung"], ["zuletzt", "Zuletzt offen"]].map(([k, t]) =>
        `<button type="button" data-start="${k}"${ui.start === k ? ' class="aktiv"' : ""}>${t}</button>`).join("")}
    </div>
  `;
  dar.querySelectorAll("[data-start]").forEach(b => {
    b.addEventListener("click", () => {
      ui.start = b.dataset.start;
      saveUi();
      render();
    });
  });
  dar.querySelectorAll("[data-groesse]").forEach(b => {
    b.addEventListener("click", () => {
      ui.textgroesse = b.dataset.groesse;
      saveUi();
      render();
    });
  });
  wrap.appendChild(dar);

  // Sicherung
  const label4 = document.createElement("span");
  label4.className = "label";
  label4.style.display = "block";
  label4.style.margin = "24px 0 8px";
  label4.textContent = "Sicherung";
  wrap.appendChild(label4);

  const sich = document.createElement("div");
  sich.className = "day-card";
  sich.innerHTML = `
    <p class="small-note" style="margin-top:0">
      Wochenplanung, Profil und eigene Anpassungen liegen im Speicher des Browsers.
      Löschst du die App vom Homescreen oder räumt Safari auf, sind sie weg.
      Die Sicherung enthält alles davon, nur nicht die Rezepte selbst.
    </p>
  `;

  const sdl = document.createElement("button");
  sdl.className = "btn primary full";
  sdl.type = "button";
  sdl.textContent = "Sicherung herunterladen";
  sdl.addEventListener("click", () => datenDownload(`futterassi-sicherung-${heuteIso()}.json`, sicherungJson(), "application/json"));
  sich.appendChild(sdl);

  const scp = document.createElement("button");
  scp.className = "btn secondary full";
  scp.type = "button";
  scp.style.marginTop = "8px";
  scp.textContent = "Sicherung kopieren";
  scp.addEventListener("click", () => copyToClipboard(sicherungJson(), scp, "Sicherung kopieren"));
  sich.appendChild(scp);

  const det = document.createElement("details");
  det.className = "klapp";
  det.style.marginTop = "12px";
  det.innerHTML = `
    <summary>Sicherung einlesen</summary>
    <div class="klapp-inhalt">
      <p class="small-note" style="margin-top:0">Ersetzt die aktuelle Planung und alle Anpassungen auf diesem Gerät.</p>
      <div class="copy-panel"><textarea id="sicherung-text" placeholder="Inhalt der Sicherungsdatei hier einfügen"></textarea></div>
    </div>
  `;
  const einlesen = document.createElement("button");
  einlesen.className = "btn secondary full";
  einlesen.type = "button";
  einlesen.style.marginTop = "8px";
  einlesen.textContent = "Einlesen";
  einlesen.addEventListener("click", () => {
    const text = det.querySelector("#sicherung-text").value;
    if (!text.trim()) return;
    if (!confirm("Planung und Anpassungen auf diesem Gerät ersetzen?")) return;
    const meldung = sicherungEinlesen(text);
    alert(meldung);
    render();
  });
  det.querySelector(".klapp-inhalt").appendChild(einlesen);
  sich.appendChild(det);
  wrap.appendChild(sich);

  const version = renderVersionKarte();
  version.style.marginTop = "24px";
  wrap.appendChild(version);

  // Liste der Änderungen
  const label1 = document.createElement("span");
  label1.className = "label";
  label1.style.display = "block";
  label1.style.margin = "24px 0 8px";
  label1.textContent = "Meine Änderungen";
  wrap.appendChild(label1);

  if (!geaendert.length) {
    const leer = document.createElement("p");
    leer.className = "small-note";
    leer.textContent = "Noch nichts angepasst. Im Katalog ein Rezept öffnen und ganz unten auf Anpassen tippen.";
    wrap.appendChild(leer);
  }

  geaendert.forEach(r => {
    const p = patches[r.id] || {};
    const felder = [];
    if (p.zutaten) felder.push("Zutaten");
    if (p.schritte) felder.push("Schritte");
    if (p.basis) felder.push("Basis");
    if (p.portionen_real != null) felder.push("gemessene Portionen");
    if (driftHinweis.includes(r.name)) felder.push("Original geändert");

    const karte = document.createElement("div");
    karte.className = "day-card";
    karte.style.marginBottom = "10px";
    karte.innerHTML = `
      <div class="prep-kopf">
        <span class="prep-name">${escapeHtml(r.name)}</span>
      </div>
      <span class="prep-info">${escapeHtml(felder.join(" · ") || "keine Felder")}</span>
      <div class="day-actions">
        <button class="btn secondary" type="button" data-act="open">Öffnen</button>
        <button class="btn secondary" type="button" data-act="reset">Zurücksetzen</button>
      </div>
    `;
    karte.querySelector('[data-act="open"]').addEventListener("click", () => openDetail(r.id));
    karte.querySelector('[data-act="reset"]').addEventListener("click", () => {
      if (!confirm(`Änderungen an "${r.name}" verwerfen?`)) return;
      patchLoeschen(r.id);
      render();
    });
    wrap.appendChild(karte);
  });

  const kopf = document.createElement("div");
  kopf.className = "day-card";
  kopf.style.marginBottom = "18px";
  kopf.innerHTML = `
    <span class="label">Datenstand</span>
    <div class="daten-zahlen">
      <div><strong>${ROH_RECIPES.length}</strong><span>Rezepte in ${escapeHtml(DATA_FILE)}</span></div>
      <div><strong>${geaendert.length}</strong><span>davon lokal angepasst</span></div>
    </div>
    <p class="small-note" style="margin:4px 0 10px">Stand der Datei: ${escapeHtml(dateiStand || "unbekannt, der Server liefert kein Datum")}</p>
    <p class="small-note" style="margin-bottom:0">
      Änderungen aus der App liegen getrennt auf diesem Gerät und legen sich beim Laden über die Datei.
      Wird ${escapeHtml(DATA_FILE)} im Repo ausgetauscht, bleiben sie bestehen und greifen weiter, solange die Rezept-ID gleich bleibt.
    </p>
  `;
  wrap.appendChild(kopf);

  // Export
  const expKlapp = document.createElement("details");
  expKlapp.className = "klapp";
  expKlapp.innerHTML = `<summary>Ganze Rezeptdatei exportieren</summary>`;
  const exp = document.createElement("div");
  exp.className = "klapp-inhalt";
  exp.innerHTML = `
    <p class="small-note" style="margin-top:0">
      Normalerweise reicht oben "Zurück ins Repo". Die vollständige Datei ist die Notlösung,
      falls du ${escapeHtml(DATA_FILE)} von Hand im Repo ersetzen willst.
    </p>
  `;
  const dl = document.createElement("button");
  dl.className = "btn secondary full";
  dl.type = "button";
  dl.textContent = `${DATA_FILE} herunterladen`;
  dl.addEventListener("click", () => {
    datenDownload(DATA_FILE, exportJson(), "application/json");
  });
  exp.appendChild(dl);

  const cp = document.createElement("button");
  cp.className = "btn secondary full";
  cp.type = "button";
  cp.style.marginTop = "8px";
  cp.textContent = "Vollständiges JSON kopieren";
  cp.addEventListener("click", () => copyToClipboard(exportJson(), cp, "Vollständiges JSON kopieren"));
  exp.appendChild(cp);

  const hinweis = document.createElement("p");
  hinweis.className = "small-note";
  hinweis.style.marginBottom = "0";
  hinweis.textContent = "Auf dem iPhone landet der Download in Dateien. Ob das in der installierten App genauso zuverlässig läuft wie in Safari, konnte ich nicht prüfen, im Zweifel den Kopierknopf nehmen.";
  exp.appendChild(hinweis);
  expKlapp.appendChild(exp);
  wrap.appendChild(expKlapp);

  return wrap;
}

function sicherungJson() {
  return JSON.stringify({
    typ: "futterassi-sicherung",
    version: 1,
    erstellt: heuteIso(),
    plan,
    patches,
    archiv,
    profil,
    haushalt,
    einkauf
  }, null, 2);
}

function sicherungEinlesen(text) {
  let daten;
  try {
    daten = JSON.parse(text);
  } catch (e) {
    return "Das war kein gültiges JSON, nichts geändert.";
  }
  if (!daten || daten.typ !== "futterassi-sicherung") return "Das sieht nicht nach einer Futterassi-Sicherung aus, nichts geändert.";

  if (daten.profil && typeof daten.profil === "object") speichern(LS_PROFIL, daten.profil);
  if (daten.haushalt && typeof daten.haushalt === "object") {
    speichern(LS_HAUSHALT, daten.haushalt);
    haushalt = loadHaushalt();
  }
  if (daten.einkauf || daten.vorrat) {
    // Bis Version 29 stand in der Sicherung nur der Grundvorrat.
    einkauf = daten.einkauf ? einkaufSauber(daten.einkauf) : Object.assign(einkauf, { vorrat: einkaufSauber({ vorrat: daten.vorrat }).vorrat });
    saveEinkauf();
  }
  if (daten.patches && typeof daten.patches === "object") {
    speichern(LS_PATCH, daten.patches);
    // Alte Sicherungen haben die persönlichen Angaben noch in den Patches.
    profil = loadProfil();
    patches = loadPatches();
    RECIPES = mergeRecipes();
    pruefePatchDrift();
  }
  if (daten.plan && typeof daten.plan === "object") {
    speichern(LS_PLAN, daten.plan);
    plan = loadPlan();
    pruefePlanBezuege();
  }
  if (Array.isArray(daten.archiv)) {
    speichern(LS_ARCHIV, daten.archiv);
    archiv = loadArchiv();
  }
  return `Eingelesen: ${plan.tage.length} Tag(e), ${Object.keys(patches).length} angepasste Rezepte, ${archiv.length} archivierte Woche(n).`;
}

function textBlock(titel, text, notiz) {
  const wrap = document.createElement("div");
  const label = document.createElement("span");
  label.className = "label";
  label.style.display = "block";
  label.style.margin = "24px 0 8px";
  label.textContent = titel;
  wrap.appendChild(label);

  if (notiz) {
    const n = document.createElement("p");
    n.className = "small-note";
    n.style.marginTop = "0";
    n.textContent = notiz;
    wrap.appendChild(n);
  }

  const panel = document.createElement("div");
  panel.className = "copy-panel";
  const ta = document.createElement("textarea");
  ta.readOnly = true;
  ta.value = text;
  panel.appendChild(ta);
  wrap.appendChild(panel);

  const btn = document.createElement("button");
  btn.className = "btn secondary full";
  btn.type = "button";
  btn.style.marginTop = "8px";
  btn.textContent = "Kopieren";
  btn.addEventListener("click", () => copyToClipboard(ta.value, btn, "Kopieren"));
  wrap.appendChild(btn);
  return wrap;
}

function exportJson() {
  const daten = ROH_RECIPES.map(r => {
    const p = patches[r.id];
    if (!p || !Object.keys(p).length) return r;
    const sauber = Object.assign({}, p);
    delete sauber._stand;
    return Object.assign({}, r, sauber);
  });
  const inhalt = DATEI_WRAPPER ? { stand: heuteIso(), rezepte: daten } : daten;
  return JSON.stringify(inhalt, null, 2);
}

// Karte ganz oben im Reiter Daten, sobald es lokale Änderungen gibt.
function repoKarte(geaendert) {
  const karte = document.createElement("div");
  karte.className = "day-card";
  karte.style.marginBottom = "18px";
  karte.innerHTML = `
    <span class="label">Zurück ins Repo</span>
    <p style="margin:6px 0 10px"><strong>${geaendert.length} ${geaendert.length === 1 ? "Rezept hat" : "Rezepte haben"} Änderungen, die nur auf diesem Gerät liegen.</strong></p>
    <ol class="small-note" style="margin:0 0 12px;padding-left:20px">
      <li>Auf Kopieren tippen.</li>
      <li>In einer Claude-Code-Sitzung einfügen und "einspielen" dazuschreiben.</li>
      <li>Nach dem Push die App einmal neu öffnen. Die Änderungen verschwinden dann hier von selbst.</li>
    </ol>
  `;
  const btn = document.createElement("button");
  btn.className = "btn primary full";
  btn.type = "button";
  btn.textContent = "Änderungen kopieren";
  btn.addEventListener("click", () => copyToClipboard(repoBlock(), btn, "Änderungen kopieren"));
  karte.appendChild(btn);

  const details = document.createElement("details");
  details.style.marginTop = "10px";
  details.innerHTML = `<summary class="small-note">Lesbare Fassung anzeigen</summary>`;
  const pre = document.createElement("pre");
  pre.className = "small-note";
  pre.style.whiteSpace = "pre-wrap";
  pre.textContent = aenderungsText();
  details.appendChild(pre);
  karte.appendChild(details);
  return karte;
}

// Maschinenlesbarer Block für werkzeug/einspielen.py. Die erste Zeile ist die
// Kennung, danach ein JSON-Objekt mit den geänderten Feldern je Rezept-ID.
function repoBlock() {
  const rezepte = {};
  Object.keys(patches).forEach(id => {
    const p = Object.assign({}, patches[id]);
    delete p._stand;
    if (Object.keys(p).length) rezepte[id] = p;
  });
  return "FUTTERASSI-AENDERUNGEN v1\n" + JSON.stringify({ stand: heuteIso(), rezepte }, null, 1);
}

function aenderungsText() {
  const zeilen = [`Änderungen aus der App, Stand ${tagLabel(heuteIso())}`];
  geaenderteRezepte().forEach(r => {
    const p = patches[r.id];
    zeilen.push("");
    zeilen.push(`${r.id}: ${r.name}`);
    if (p.basis) zeilen.push(`Basis neu: ${p.basis} Portionen`);
    if (p.zutaten) {
      zeilen.push("Zutaten neu:");
      p.zutaten.forEach(z => zeilen.push(`  ${zutatLine(z, 1)}`));
    }
    if (p.schritte) {
      zeilen.push("Schritte neu:");
      p.schritte.forEach((x, i) => zeilen.push(`  ${i + 1}. ${schrittText(x)}`));
    }
    if (p.portionen_real != null) zeilen.push(`portionen_real: ${p.portionen_real}`);
  });
  return zeilen.join("\n");
}

function kuerzlichGekocht() {
  const ab = isoVon(plusTage(new Date(), -21));
  return RECIPES.filter(r => istIso(r.gekocht_am) && r.gekocht_am >= ab);
}

function rueckblickText() {
  const zeilen = ["Rückblick"];
  kuerzlichGekocht().forEach(r => {
    zeilen.push(`${r.name}: gekocht am ${r.gekocht_am}${r.urteil ? `, ${r.urteil}` : ", noch kein Urteil"}`);
  });
  return zeilen.join("\n");
}

// Download ohne Server, über einen erzeugten Link im Speicher.
function datenDownload(name, text, mime) {
  try {
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  } catch (e) {
    alert("Der Download hat nicht funktioniert. Nimm den Kopierknopf darunter.");
  }
}

// ---------- Utils ----------

function copyToClipboard(text, btn, originalText) {
  const melde = (ok) => flash(btn, ok ? "Kopiert" : "Kopieren ging nicht", originalText);
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => melde(true), () => melde(fallbackCopy(text)));
  } else {
    melde(fallbackCopy(text));
  }
}

// Rückfalllösung, wenn die Zwischenablage-API blockiert ist.
// document.execCommand gilt als veraltet, funktioniert in Safari aber weiterhin.
function fallbackCopy(text) {
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-1000px";
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, String(text).length);
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch (e) {
    return false;
  }
}

function flash(btn, msg, originalText) {
  if (!btn) return;
  const alt = originalText != null ? originalText : btn.textContent;
  btn.textContent = msg;
  setTimeout(() => { btn.textContent = alt; }, 1400);
}

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function escapeAttr(s) { return escapeHtml(s); }

// Liegt die Seite unter der Statusleiste, wird aus dem Schleier von iOS 26 Dampf.
function kopfDampf() {
  const kopf = document.querySelector(".topbar");
  kopf.classList.remove("dampfend");
  kopf.classList.toggle("dampfend", parseFloat(getComputedStyle(kopf).paddingTop) > 20);
}
window.addEventListener("resize", kopfDampf);
kopfDampf();

init();
