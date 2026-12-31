// Rauchtest der App im echten Browser. Erwartet einen Webserver auf
// http://localhost:8765 im Repo-Root (python3 -m http.server 8765).
// Aufruf: node werkzeug/smoketest.js
const { chromium } = require("playwright");

const URL = process.env.FUTTERASSI_URL || "http://localhost:8765/";
const fehler = [];
const pruefe = (ok, text) => { if (!ok) fehler.push(text); else console.log("ok:", text); };

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  page.on("pageerror", e => fehler.push("JS-Fehler: " + e.message));

  // Am Steak Pie hängen die Tests für Portionen und Beilagen, deshalb zählt er
  // hier als Gericht mit freier Portionswahl. Die feste Menge prüft die Lasagne.
  await page.addInitScript(() => {
    const holen = window.fetch.bind(window);
    window.fetch = async (...a) => {
      const antwort = await holen(...a);
      if (!String(a[0].url || a[0]).includes("rezepte.json") || !antwort.ok) return antwort;
      const daten = await antwort.json();
      (daten.rezepte || daten).forEach(r => { if (r.id === "steak_pie") delete r.feste_menge; });
      return new Response(JSON.stringify(daten), { status: 200, headers: { "Content-Type": "application/json" } });
    };
  });

  // Start: ohne Einstellung mit der Planung, sonst mit dem zuletzt offenen Reiter.
  const reiter = () => page.evaluate(() => `${ui.view}/${ui.planAnsicht}`);
  await page.goto(URL);
  await page.waitForSelector("[data-ansicht]", { timeout: 10000 });
  const start = [await reiter()];
  await page.evaluate(() => { ui.view = "einkauf"; ui.planAnsicht = "woche"; saveUi(); });
  await page.reload();
  await page.waitForSelector("[data-ansicht]");
  start.push(await reiter());
  start.push(await page.evaluate(() => {
    ui.view = "einkauf"; render();
    neuerTagPruefen();
    const gleich = ui.view;
    gezeichneterTag = "2020-01-01"; neuerTagPruefen();
    return `${gleich}>${ui.view}`;
  }));
  await page.click('.tab[data-view="daten"]');
  await page.click('[data-start="zuletzt"]');
  await page.click('.tab[data-view="katalog"]');
  await page.reload();
  await page.waitForSelector(".card", { timeout: 10000 });
  start.push(await reiter());
  pruefe(start.join() === "planung/planen,planung/planen,einkauf>planung,katalog/planen", `App beginnt mit der Planung, umstellbar (${start.join()})`);
  const karten = await page.locator(".card").count();
  pruefe(karten > 10, `Katalog zeigt ${karten} Karten`);

  // Scrollt die Seite nicht selbst, legt iOS 26 einen Schleier über die Kopfzeile.
  await page.mouse.wheel(0, 900);
  await page.waitForTimeout(200);
  const kopf = await page.evaluate(() => ({ y: window.scrollY, oben: document.querySelector(".topbar").getBoundingClientRect().top }));
  pruefe(kopf.y > 500 && kopf.oben === 0, `Die Seite selbst scrollt, die Kopfzeile bleibt oben (${kopf.y})`);
  await page.evaluate(() => window.scrollTo(0, 0));
  const dampf = await page.evaluate(() => {
    const k = document.querySelector(".topbar");
    const ohne = k.classList.contains("dampfend");
    document.documentElement.style.setProperty("--oben", "59px");
    kopfDampf();
    const mit = k.classList.contains("dampfend");
    document.documentElement.style.removeProperty("--oben");
    kopfDampf();
    return !ohne && mit && !k.classList.contains("dampfend");
  });
  pruefe(dampf, "Dampf nur, wenn die Seite unter der Statusleiste liegt");

  // Suche und Mengen
  const suche = await page.evaluate(() => {
    const such = t => { ui.search = t; const l = filteredRecipes(); ui.search = ""; return l; };
    const hat = (r, w) => suchNorm(suchtext(r)).includes(w);
    const zwei = such("Zucchini tomaten"), ohne = such("feta -minze"), feta = such("feta");
    return [zwei.length > 1 && zwei.every(r => hat(r, "zucchini") && hat(r, "tomate")), ohne.length < feta.length && ohne.every(r => !hat(r, "minze")),
      such("haehnchen").length > 0 && such("haehnchen").length === such("Hähnchen").length, suchNorm(feta[0].name).includes("feta"), such("").length === such("  ").length].join();
  });
  const filter = await page.evaluate(() => {
    const vorher = [ui.view, ui.search]; ui.view = "katalog"; ui.search = ""; render();
    const da = s => document.querySelector(s), erg = [], n = () => document.querySelectorAll(".recipe-list > *").length;
    const alle = n();
    erg.push(da(".such-leeren").hidden);
    const feld = da(".search input"); feld.value = "feta"; feld.dispatchEvent(new Event("input"));
    erg.push(n() < alle && !da(".such-leeren").hidden);
    da(".such-leeren").click();
    erg.push(n() === alle && feld.value === "" && da(".such-leeren").hidden);
    da(".filter-knopf").click();
    [...document.querySelectorAll(".filter-gruppe .chip")].find(c => c.textContent === "vegan").click();
    const vegan = n();
    da(".filter-tafel .btn").click();
    erg.push(vegan < alle && da(".filter-knopf b").textContent === "1" && document.querySelectorAll(".chip.gesetzt").length === 1);
    da(".chip.gesetzt").click();
    erg.push(n() === alle && !da(".filter-knopf b"));
    [ui.view, ui.search] = vorher; saveUi(); render();
    return erg.join();
  });
  pruefe(filter === "true,true,true,true,true", `Suche lässt sich löschen, Filter setzen und wegtippen (${filter})`);
  pruefe(suche === "true,true,true,true,true", `Suche versteht mehrere Wörter, Minus und Umlaute (${suche})`);
  const mengen = await page.evaluate(() => [mengeZahl(266.7, "g", true), mengeZahl(66.7, "ml", true), mengeZahl(215, "ml", false), mengeZahl(0.67, "EL", true), mengeZahl(1.5, "Stück", false),
    mengeZahl(2.96, "TL", true), mengeZahl(0.1, "TL", true), zutatLine({ menge: 400, einheit: "g", name: "Wasser (für den Varoma)" }, 0.5, true), schrittTextFuer("Mit 600 ml Wasser, 1½ TL Salz und ¼ TL Chili 10 Min. bei 180 Grad, 2 große Eier", 1 / 3), schrittTextFuer("1 EL Öl", 1),
    schrittTextFuer("400 g Wasser in den Mixtopf geben, 15 Min./Varoma garen, 1 EL Öl dazu", 0.5), schrittTextFuer("Eine Toastscheibe mit ½ EL Creme bestreichen. Mit 2 EL Öl braten", 0.5)].join("|"));
  pruefe(mengen === "265|67|215|⅔|1½|3|⅛|400 g|Mit 200 ml Wasser, ½ TL Salz und ⅛ TL Chili 10 Min. bei 180 Grad, 2 große Eier|1 EL Öl|400 g Wasser in den Mixtopf geben, 15 Min./Varoma garen, ½ EL Öl dazu|Eine Toastscheibe mit ½ EL Creme bestreichen. Mit 1 EL Öl braten", `Mengen sind messbar, auch im Schritttext (${mengen})`);

  // Rezept öffnen und Kochmodus starten
  await page.locator(".card h3").first().click();
  await page.waitForTimeout(300);
  pruefe(await page.locator("#overlay:not(.hidden)").count() === 1, "Rezept öffnet sich");
  const koch = page.getByRole("button", { name: /Kochmodus/ }).first();
  if (await koch.count()) {
    await koch.click();
    await page.waitForTimeout(300);
    pruefe(true, "Kochmodus startet");
  } else {
    fehler.push("Kein Knopf Kochmodus im Rezept");
  }
  pruefe(await page.locator(".koch-kopf").count() === 1, "Kochmodus beginnt mit Vorbereiten");
  const ruhe = await page.evaluate(() => {
    const sp = document.querySelector(".koch-links"), z = sp.querySelectorAll(".koch-zutat"), letzte = z[z.length - 1];
    sp.style.height = "120px"; sp.scrollTop = 60;
    const vor = sp.scrollTop;
    letzte.click();
    const erg = [vor > 0, sp.isConnected && sp.scrollTop === vor, letzte.classList.contains("haken")];
    drawCook();
    letzte.isConnected || document.querySelector(".koch-links .haken").click();
    erg.push(cook.bereit.size === 0);
    return erg.join();
  });
  pruefe(ruhe === "true,true,true,true", `Abhaken lässt die Liste stehen (${ruhe})`);
  await page.click("#cook-next");
  pruefe(await page.locator(".koch-text").count() === 1, "Erster Schritt erscheint");
  await page.reload();
  await page.waitForSelector(".card");

  // Jeder gepflegte Zutatenverweis in einem Schritt muss eine Zutat finden.
  const kaputt = await page.evaluate(() => {
    const aus = [];
    RECIPES.forEach(r => {
      const fassungen = [r].concat(r.original ? [Object.assign({}, r, r.original)] : []);
      fassungen.forEach(f => (f.schritte || []).forEach((s, i) => {
        const refs = schrittRefs(s);
        if (refs && schrittZutatenMitAnteil(f, s).length !== refs.length) aus.push(`${r.id} Schritt ${i + 1}`);
      }));
    });
    return aus;
  });
  pruefe(!kaputt.length, `Alle Zutatenverweise in Schritten lösen auf${kaputt.length ? ": " + kaputt.slice(0, 5).join(", ") : ""}`);
  pruefe(await page.locator(".update-banner").count() === 0, "Kein Update-Hinweis, wenn die Version aktuell ist");

  // Zwei Rezepte einplanen und die Einkaufsliste prüfen
  await page.evaluate(() => {
    const heute = heuteIso();
    const ids = RECIPES.filter(r => r.status !== "raus").slice(0, 2).map(r => r.id);
    plan = { tage: [{ datum: heute, mahlzeiten: {
      abendessen: { art: "rezept", recipeId: ids[0], portionen: 2 },
      mittag: { art: "rezept", recipeId: ids[1], portionen: 2 } } }] };
    savePlan();
    plan = loadPlan();
  });
  await page.click('.tab[data-view="planung"]');
  await page.waitForTimeout(300);
  await page.click('.tab[data-view="einkauf"]');
  await page.waitForTimeout(300);
  pruefe(await page.locator(".einkauf .ek-haken").count() > 3, "Reiter Einkauf zeigt die Zutaten der Woche");
  const vorher = await page.evaluate(() => einkaufsText().split("\n").length);
  await page.locator(".ek-haken").first().click();
  const nachher = await page.evaluate(() => einkaufsText().split("\n").length);
  pruefe(nachher === vorher - 1, "Abhaken nimmt einen Posten aus dem Kopiertext");
  await page.click(".ek-senden");
  await page.waitForTimeout(200);
  const gesendet = await page.evaluate(() => Object.keys(einkauf.gesendet).length);
  pruefe(gesendet === nachher - 1, `Übergeben werden nur fehlende Posten (${gesendet})`);
  pruefe(await page.locator(".ek-senden").count() === 0, "Nichts geht doppelt in die Erinnerungen");
  await page.click(".ek-zurueck");
  pruefe(await page.locator(".ek-senden").count() === 1, "Zurückholen macht die Posten wieder offen");
  pruefe(await page.evaluate(() => Object.keys(einkauf.gekauft).length) === 0, "Zurückholen nimmt auch das Kaufdatum zurück");

  // Zusammenrechnen, Grundvorrat und Mengen an einem ausgedachten Rezept.
  const plane = zutaten => page.evaluate(z => {
    const r = Object.assign({}, RECIPES[0], { id: "testgericht", name: "Testgericht", basis: 2, portionen_real: null, original: null, beilagen: null, zutaten: z });
    RECIPES = RECIPES.filter(x => x.id !== "testgericht").concat(r);
    plan = { tage: [{ datum: heuteIso(), mahlzeiten: { mittag: { art: "rezept", recipeId: "testgericht", portionen: 2 } } }] };
    ui.view = "einkauf";
    render();
  }, zutaten.map(([menge, einheit, name]) => ({ menge, einheit, name })));
  const text = key => page.evaluate(k => { const p = einkaufsPosten().find(x => x.key === k); return p ? `${p.zustand}|${p.text}` : "fehlt ganz"; }, key);
  const TEST = [[300, "g", "Tomaten"], [1, "Stück", "Tomate"], [400, "g", "Tomaten, gehackt (Dose)"], [2, "EL", "Olivenöl"], [500, "ml", "Wasser"],
    [null, "", "Salz, Pfeffer, Petersilie"], [100, "g", "Mehl"], [200, "g", "Feta, zerkrümelt"], [2, "Stück", "Quittenzeug"], [2, "Stück", "Eier"]];
  await page.evaluate(() => { einkauf = einkaufSauber(null); });
  await plane(TEST);
  pruefe(await text("tomaten") === "fehlt|Tomaten: 4 Stück (ca. 400 g)", `Gramm und Stück kommen zusammen (${await text("tomaten")})`);
  pruefe(await text("tomaten-dose") === "fehlt|Stückige Tomaten: 1 Dose (ca. 400 g)", "Dosentomaten bleiben getrennt");
  pruefe((await text("olivenoel")).startsWith("vorrat") && (await text("salz")).startsWith("vorrat") && (await text("mehl")).startsWith("vorrat"), "Grundvorrat bleibt von allein draußen");
  pruefe(await text("petersilie") === "fehlt|Petersilie", "Aufzählungen ohne Menge werden zerlegt");
  pruefe(await text("x:quittenzeug") === "fehlt|Quittenzeug: 2 Stück", "Unbekanntes landet unter Sonstiges");
  pruefe(!(await page.evaluate(() => einkaufsText())).includes("Wasser"), "Wasser steht nicht auf der Liste");
  const folge = await page.evaluate(() => einkaufFehlt().map(p => einkauf.abteilungen.findIndex(a => a.id === p.abt)));
  pruefe(folge.every((x, i) => !i || x >= folge[i - 1]), "Liste folgt der Reihenfolge der Abteilungen");

  const zeile = key => page.locator(`.ek-zeile[data-key="${key}"]`);
  await zeile("tomaten").locator(".ek-menge").click();
  await zeile("tomaten").getByLabel("mehr", { exact: true }).click();
  pruefe(await text("tomaten") === "fehlt|Tomaten: 5 Stück", "Plus ändert die Menge");
  await zeile("tomaten").locator("input").fill("2");
  await zeile("tomaten").locator("input").press("Tab");
  await page.waitForTimeout(100);
  pruefe(await text("tomaten") === "fehlt|Tomaten: 2 Stück", "Menge lässt sich eintippen");
  await zeile("eier").locator(".ek-menge").click();
  await zeile("eier").getByLabel("weniger").click();
  await zeile("eier").getByLabel("weniger").click();
  pruefe((await text("eier")).startsWith("da|"), "Auf null gedreht heißt abgehakt");

  await page.locator('[data-klappe="vorrat"] summary').click();
  await page.locator('.ek-vorratzeile[data-key="olivenoel"] .ek-auf').click();
  pruefe(await text("olivenoel") === "fehlt|Olivenöl", "Leerer Grundvorrat kommt auf die Liste");

  await page.fill(".ek-neu input", "Klopapier");
  await page.selectOption(".ek-neu select", "14");
  await page.click(".ek-neu button");
  pruefe((await page.evaluate(() => einkaufsText())).includes("- Klopapier"), "Eigener Posten steht auf der Liste");

  await page.click(".ek-senden");
  pruefe((await text("tomaten")).startsWith("drin"), "Gekürzte Menge kommt nach der Übergabe nicht wieder");
  await plane(TEST.concat([[300, "g", "Feta"], [2, "Stück", "Tomaten"]]));
  pruefe(await text("feta") === "fehlt|Feta: 300 g dazu", `Wächst der Plan, fehlt nur der Unterschied (${await text("feta")})`);
  const spaeter = await page.evaluate(() => {
    einkaufNeueWoche();
    const wieder = () => einkaufsPosten().some(p => p.name === "Klopapier");
    const vorher = wieder();
    const vor = n => isoVon(plusTage(new Date(), -n));
    einkauf.eigene[0].zuletzt = vor(13);
    ["olivenoel", "salz", "pfeffer", "mehl"].forEach(k => { einkauf.geprueft[k] = vor(k === "salz" ? 40 : 3); });
    return { vorher, nachher: wieder(), fragen: vorratFragen(einkaufsPosten()).map(p => p.key).join() };
  });
  pruefe(!spaeter.vorher && spaeter.nachher, "Wiederkehrendes kommt erst, wenn es wieder dran ist");
  pruefe(spaeter.fragen === "salz", `Nachgefragt wird nur bei lange nicht Geprüftem (${spaeter.fragen})`);
  await plane([[500, "g", "Mehl"]]);
  pruefe(await page.locator('.ek-frage[data-key="mehl"]').count() === 1, "Große Menge Mehl löst eine Nachfrage aus");

  // Ausblenden und Leeren
  await page.evaluate(() => { einkauf = einkaufSauber(null); });
  await plane(TEST.concat([[30, "g", "Harissa-Paste"]]));
  await zeile("feta").locator(".ek-haken").click();
  await page.click(".ek-ausblenden");
  pruefe(await zeile("feta").count() === 0 && await zeile("tomaten").count() === 1, "Abgehaktes lässt sich ausblenden");
  await page.click(".ek-ausblenden");
  pruefe(await zeile("feta").count() === 1, "Abgehaktes lässt sich wieder anzeigen");
  await page.fill(".ek-neu input", "Batterien");
  await page.click(".ek-neu button");
  await page.click(".ek-senden");
  await page.click(".ek-leeren");
  const leer = () => page.evaluate(() => einkaufFehlt().length);
  pruefe(await leer() === 0 && await page.locator(".ek-zeile, .ek-senden, .ek-zurueck").count() === 0, "Leeren räumt die ganze Liste ab");
  await page.click(".ek-doch");
  pruefe(await page.locator(".ek-zurueck").count() === 1 && (await text("feta")).startsWith("da|"), "Leeren lässt sich zurücknehmen");
  await page.click(".ek-zurueck");
  pruefe((await page.evaluate(() => einkaufsText())).includes("Batterien") && (await text("tomaten")).startsWith("fehlt"), "Danach geht auch die Übergabe noch zurück");
  await zeile("eier").locator(".ek-menge").click();
  await zeile("eier").getByLabel("mehr", { exact: true }).click();
  await page.click(".ek-leeren");
  await plane(TEST.concat([[30, "g", "Harissa-Paste"], [100, "g", "Feta"], [200, "g", "Halloumi"]]));
  const danach = await page.evaluate(() => einkaufFehlt().map(p => p.text).join(" | "));
  pruefe(danach === "Feta: 100 g dazu | Halloumi: 200 g", `Nach dem Leeren kommt nur neu Geplantes dazu (${danach})`);
  await page.evaluate(() => { einkaufNeueWoche(); });
  pruefe(await leer() > 5, "Neue Woche beginnt mit voller Liste");

  // Einheit wechseln, Anteile je Gericht
  await page.evaluate(() => { einkauf = einkaufSauber(null); });
  await plane([[1, "Stück", "Karotte"], [100, "g", "Möhren"], [150, "g", "Feta"], [400, "g", "Tomaten, gehackt (Dose)"]]);
  pruefe(await text("karotte") === "fehlt|Karotten: 2 Stück (ca. 190 g)", `Karotten aus Stück und Gramm (${await text("karotte")})`);
  await zeile("karotte").locator(".ek-menge").click();
  pruefe((await zeile("karotte").locator(".ek-anteile").textContent()) === "Testgericht: 1 Stück + 100 g für 2 Portionen", "Aufgeklappt steht, welches Gericht wie viel braucht");
  await zeile("karotte").getByLabel("Einheit").selectOption("g");
  pruefe(await text("karotte") === "fehlt|Karotten: 190 g", `Stück lässt sich auf Gramm stellen (${await text("karotte")})`);
  await zeile("karotte").getByLabel("mehr", { exact: true }).click();
  pruefe(await text("karotte") === "fehlt|Karotten: 200 g", `Plus zählt dann in Gramm (${await text("karotte")})`);
  await zeile("karotte").getByLabel("Einheit").selectOption("Stück");
  pruefe(await text("karotte") === "fehlt|Karotten: 2 Stück (ca. 190 g)", "Und wieder zurück auf Stück");
  await zeile("karotte").getByLabel("Einheit").selectOption("g");
  await zeile("feta").locator(".ek-menge").click();
  await zeile("feta").getByLabel("Einheit").selectOption("Stück");
  pruefe(await text("feta") === "fehlt|Feta: 1 Stück", "Ohne Stückgewicht beginnt es bei einem Stück");
  await zeile("tomaten-dose").locator(".ek-menge").click();
  await zeile("tomaten-dose").getByLabel("Einheit").selectOption("g");
  pruefe(await text("tomaten-dose") === "fehlt|Stückige Tomaten: 400 g", "Dosen gehen auch in Gramm");
  await page.click(".ek-senden");
  pruefe((await text("karotte")).startsWith("drin|") && (await text("feta")).startsWith("drin|"), "Gewechselte Einheit kommt nach der Übergabe nicht wieder");
  pruefe(await page.evaluate(() => einkauf.gesendet.karotte.text) === "190 g Karotten", "In die Erinnerungen geht die gewählte Einheit");
  await page.evaluate(() => { einkauf = einkaufSauber(null); });

  // Geleertes nochmal kaufen, ohne vergangene Tage, mit Kennung je Gericht
  await plane(TEST);
  await page.click(".ek-senden");
  await page.click(".ek-leeren");
  await page.evaluate(() => {
    const gestern = isoVon(plusTage(new Date(), -1));
    plan.tage.unshift({ datum: gestern, mahlzeiten: { mittag: [Object.assign(leererSlot(), { recipeId: "testgericht", portionen: 2 })] } });
    ui.view = "planung"; render();
  });
  await page.click(".plan-einkauf .btn.secondary");
  pruefe(await page.locator(".einkauf").count() === 1 && await text("feta") === "fehlt|Feta: 200 g" && await text("tomaten") === "fehlt|Tomaten: 4 Stück (ca. 400 g)",
    `Alles nochmal auf die Liste, nur ab heute (${await text("feta")})`);
  pruefe((await text("olivenoel")).startsWith("vorrat"), "Grundvorrat bleibt auch dann draußen");
  const heuteKurz = await page.evaluate(() => tagLabel(heuteIso()));
  pruefe(await zeile("feta").locator(".ek-fuer").textContent() === `${heuteKurz}: Testgericht, 200 g` && (await page.evaluate(() => einkaufsText())).includes(`- 200 g Feta (${heuteKurz}: Testgericht, 200 g)`), "Posten nennen ihr Gericht");
  const anKurzbefehl = await page.evaluate(() => einkaufFehlt().filter(p => p.key === "feta").map(p => p.zeile).join());
  pruefe(anKurzbefehl === `200 g Feta|${heuteKurz}: Testgericht, 200 g`, `Tag und Gericht gehen in die Erinnerungen mit (${anKurzbefehl})`);
  const titel = await page.evaluate(() => {
    const t = (key, n, name) => einkaufTitel({ key, n, name, einheit: "Stück", pack: null, rest: "", zusatz: "" });
    return [t("avocado", 1, "Avocados"), t("avocado", 3, "Avocados"), t("gurke", 2, "Salatgurke"), t("x:quittenzeug", 2, "Quittenzeug"),
      einkaufTitel({ key: "mais", n: 2, name: "Mais", einheit: "Stück", pack: ["Dose", "Dosen", 285], rest: "", zusatz: "" })].join("|");
  });
  pruefe(titel === "1 Avocado|3 Avocados|2 Salatgurken|2 Stück Quittenzeug|2 Dosen Mais", `Menge steht vorn (${titel})`);
  await page.click(".ek-meldung .linkbtn");
  // Der Tag gestern kam nach dem Leeren dazu und zählt jetzt wieder mit.
  pruefe(await text("feta") === "fehlt|Feta: 200 g dazu" && await page.evaluate(() => einkauf.ab) === null, "Alles nochmal lässt sich zurücknehmen");
  await page.click(".ek-leeren");
  await page.click(".ek-alles");
  pruefe(await text("feta") === "fehlt|Feta: 200 g", "Nach dem Leeren geht das auch direkt im Einkauf");
  const kurz = await page.evaluate(() => [...kurzeGerichte([{ quellen: ["Lasagne, mild", "Ofenfeta mit Tomaten", "Tacos mit Salsa", "Tacos mit Bohnen"] }]).values()].join("|"));
  pruefe(kurz === "Lasagne|Ofenfeta|Tacos mit Salsa|Tacos mit Bohnen", `Kennung ist kurz und eindeutig (${kurz})`);
  await page.evaluate(() => { einkauf = einkaufSauber(null); });
  await plane(TEST);

  // Wischen: ein Posten, dann das ganze Feld mit dem Übergebenen
  const wische = async (loc, dx, dy = 0) => {
    await loc.scrollIntoViewIfNeeded();
    const b = await loc.boundingBox();
    const x = b.x + b.width - 90, y = b.y + Math.min(25, b.height / 2);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 });
    await page.mouse.move(x + dx, y + dy, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(260);
  };
  await wische(zeile("feta"), -40);
  pruefe((await text("feta")).startsWith("fehlt|"), "Kurzes Wischen tut nichts");
  await wische(zeile("feta"), -200);
  pruefe((await text("feta")).startsWith("weg|") && await zeile("feta").count() === 0, "Wischen nimmt einen Posten von der Liste");
  await page.click(".ek-meldung .linkbtn");
  pruefe((await text("feta")).startsWith("fehlt|"), "Wischen lässt sich zurücknehmen");
  await page.click(".ek-senden");
  await zeile("feta").waitFor({ state: "detached" });
  await wische(page.locator(".ek-drin"), -200);
  pruefe(await page.locator(".ek-drin").count() === 0 && (await text("feta")).startsWith("weg|"), "Wischen leert das Übergebene");
  await page.click(".ek-meldung .linkbtn");
  await page.click(".ek-drin-leeren");
  pruefe(await page.locator(".ek-drin").count() === 0, "Der Knopf leert das Übergebene auch");

  // Mein Laden: neue Abteilung beschreiben, ziehen, löschen
  await page.click(".ek-laden");
  await page.click(".ek-abt-neu");
  await page.fill(".ek-abt.offen input", "Käsetheke <b>");
  await page.fill(".ek-abt.offen textarea", "Feta, Käse, Tomaten");
  const orte = () => page.evaluate(() => {
    const o = (k => { const z = ARTIKEL.find(x => x[0] === k); return einkauf.abteilungen.find(a => a.id === abteilungFuer(z[0], z[1], z[2], einkauf.abt[k])).name; });
    return ["feta", "huettenkaese", "kirschtomaten", "tomaten-passiert", "gurke"].map(o).join("|");
  });
  pruefe(await orte() === "Käsetheke <b>|Käsetheke <b>|Käsetheke <b>|Dosen, Saucen, Gläser|Obst und Gemüse", `Beschreibung sortiert Artikel in die Abteilung (${await orte()})`);
  await page.locator(".ek-abt.offen .ek-abt-name").click();
  await page.evaluate(() => { document.scrollingElement.scrollTop = 0; });
  const erste = await page.locator(".ek-abt").first().locator(".ek-griff").boundingBox();
  const dritte = await page.locator(".ek-abt").nth(2).boundingBox();
  await page.mouse.move(erste.x + 20, erste.y + 20);
  await page.mouse.down();
  await page.mouse.move(erste.x + 20, dritte.y + dritte.height / 2, { steps: 8 });
  await page.mouse.up();
  pruefe(await page.evaluate(() => einkauf.abteilungen.map(a => a.id).slice(0, 3).join()) === "brot,fleisch,obst", "Abteilungen lassen sich ziehen");
  pruefe(await page.evaluate(() => { const vor = JSON.stringify(einkauf.abteilungen); const d = JSON.parse(profilDatei()); einkauf = einkaufSauber(null); einkaufAusProfil(d); return JSON.stringify(einkauf.abteilungen) === vor; }), "Eigene Abteilungen stehen in der Profildatei");
  await page.click(".ek-fertig");
  await page.click(".ek-laden");
  page.once("dialog", d => d.accept());
  await page.locator(".ek-abt-name", { hasText: "Käsetheke" }).click();
  await page.click(".ek-abt-weg");
  pruefe((await orte()).startsWith("Kühlregal|Kühlregal|Obst"), "Nach dem Löschen liegt alles wieder am üblichen Platz");
  await page.click(".ek-fertig");
  pruefe(await page.evaluate(() => einkaufSauber({ v: 2, ordnung: ["brot", "obst"] }).abteilungen.map(a => a.id).slice(0, 3).join()) === "brot,obst,fleisch", "Reihenfolge aus Version 30 bleibt erhalten");

  const alt = await page.evaluate(() => {
    const e = einkaufSauber({ haben: { "tomate": true }, vorrat: { "olivenöl": true, "sahnesteif": true }, gesendet: { "feta": "200 g Feta" } });
    return JSON.stringify([e.haben, e.vorrat, e.gesendet.feta.text, einkaufSauber(JSON.parse(JSON.stringify(e))).vorrat]);
  });
  pruefe(alt === '[{"tomaten":true},{"olivenoel":true,"x:sahnesteif":true},"200 g Feta",{"olivenoel":true,"x:sahnesteif":true}]', `Einkaufsstand aus Version 29 zieht um (${alt})`);

  // Kein Fehler, aber gut zu wissen: Zutaten, die zutaten.js noch nicht kennt.
  const fremd = await page.evaluate(() => {
    const aus = new Set();
    ROH_RECIPES.forEach(r => [r, r.original].forEach(f => ((f && f.zutaten) || []).forEach(z => {
      (z.menge == null ? einkaufTeile(z.name) : [z.name]).forEach(n => {
        if (KEIN_EINKAUF.test(einkaufNorm(n))) return;
        const a = artikelFinden(n);
        if (!a) aus.add(n);
        else if (z.menge != null && !a.ohne && !einkaufGramm(a, z.einheit)) aus.add(`${n} [${z.einheit}]`);
      });
    })));
    return [...aus];
  });
  if (fremd.length) console.log("Hinweis, fehlt in zutaten.js:", fremd.join(" | "));
  await page.evaluate(() => { einkauf = einkaufSauber(null); saveEinkauf(); });
  await page.reload();
  await page.waitForSelector(".tab");

  await page.click('.tab[data-view="daten"]');
  await page.waitForTimeout(300);
  pruefe(await page.locator("text=Datenstand").count() > 0, "Reiter Daten lädt");
  pruefe(await page.locator(".haushalt").count() === 1, "Karte Haushalt ist da");

  // Profil: Datei über den Dateiwähler einlesen, Persönliches kommt nur von dort.
  const profilTest = { typ: "futterassi-profil", version: 1, rahmen: "Testvorgabe", filter: ["TESTTAG"], personen: [],
    rezepte: { sandwich: { urteil: "kommt wieder", gekocht_am: "2026-01-02", tags_dazu: ["TESTTAG"], notiz: "Nur im Profil", unbekannt: 1 },
      kritharaki: { urteil: "war ok", gekocht_am: "2026-01-02" } } };
  await page.evaluate(() => patchSetzen("kritharaki", { gekocht_am: "2026-05-05", urteil: "Highlight" }));
  await page.setInputFiles(".profil-datei input", { name: "p.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(profilTest)) });
  await page.waitForTimeout(300);
  const pr = await page.evaluate(() => {
    const r = rezeptMitId("sandwich");
    const roh = ROH_RECIPES.find(x => x.id === "sandwich");
    return { urteil: r.urteil, tag: r.tags.includes("TESTTAG"), notiz: r.notiz, geaendert: !!r._geaendert,
      rohSauber: roh.urteil === undefined && !roh.tags.includes("TESTTAG"), filter: filterTags().includes("TESTTAG"),
      neuer: rezeptMitId("kritharaki").urteil, unbekannt: "unbekannt" in profil.rezepte.sandwich,
      export: exportJson().includes("Nur im Profil") || repoBlock().includes("Highlight"), datei: JSON.parse(profilDatei()).rezepte.sandwich.urteil };
  });
  pruefe(pr.urteil === "kommt wieder" && pr.tag && pr.notiz === "Nur im Profil" && pr.filter && pr.datei === "kommt wieder", "Profildatei wird eingelesen und wieder ausgegeben");
  pruefe(pr.rohSauber && !pr.geaendert && !pr.export && !pr.unbekannt, "Persönliches landet nicht in Rezeptdaten oder Export");
  pruefe(pr.neuer === "Highlight", "Neuere Bewertung auf dem Gerät bleibt beim Einlesen stehen");
  await page.evaluate(() => {
    localStorage.setItem("futterassi_patch_v1", JSON.stringify({ falafelwrap: { urteil: "war ok", basis: 4, _stempel: "1" } }));
  });
  await page.reload();
  await page.waitForSelector(".tab");
  await page.waitForTimeout(300);
  const um = await page.evaluate(() => ({ p: profil.rezepte.falafelwrap, a: patches.falafelwrap, s: profil.rezepte.sandwich, r: rezeptMitId("falafelwrap") }));
  pruefe(um.p.urteil === "war ok" && um.a.basis === 4 && um.a.urteil === undefined && um.s && um.r.urteil === "war ok", "Angaben aus Version 28 ziehen ins Profil um");

  // Beilagen: Steak Pie mit Stampf und Erbsen, eine Person mag nichts Breiiges.
  const ab = await page.evaluate(() => {
    haushalt = { personen: [{ name: "Test", mag_nicht: "Paprika, breiig" }] };
    saveHaushalt();
    return {
      gemista: abneigungenVon(rezeptMitId("gemista"), haushalt.personen[0]).join(","),
      linsenbolo: abneigungenVon(rezeptMitId("linsenbolo"), haushalt.personen[0]).join(","),
      stampf: abneigungenVon(rezeptMitId("kartoffelstampf"), haushalt.personen[0]).join(",")
    };
  });
  pruefe(ab.gemista === "Paprika", "Paprika als Gemüse wird erkannt");
  pruefe(ab.linsenbolo === "", "Paprikapulver zählt nicht als Paprika");
  pruefe(ab.stampf === "breiig", "Stampf zählt als breiig");

  await page.evaluate(() => {
    const heute = heuteIso();
    plan = { tage: [{ datum: heute, mahlzeiten: { mittag: { art: "rezept", recipeId: "steak_pie", portionen: 2.5 } } }] };
    savePlan();
    plan = loadPlan();
    offenerSlot = { datum: heute, kat: "mittag" };
    ui.view = "planung";
    render();
  });
  await page.waitForTimeout(300);
  pruefe(await page.locator(".beilage-zeile").count() === 2, "Steak Pie bringt zwei Beilagen mit");
  const tausch = page.locator("[data-tausch]");
  pruefe(await tausch.count() === 1, "Tauschen wird für die Person angeboten");
  if (await tausch.count()) await tausch.first().click();
  await page.waitForTimeout(300);
  const nachTausch = await page.evaluate(() => {
    const slot = plan.tage[0].mahlzeiten.mittag[0];
    return {
      liste: slotBeilagen(slot).map(b => `${b.id}:${b.portionen}`).join(" "),
      einkauf: einkaufsText(),
      code: JSON.stringify(planAusCode(planCode()).tage[0].mahlzeiten.mittag[0].beilagen)
    };
  });
  pruefe(nachTausch.liste === "kartoffelstampf:1.5 salzkartoffeln:1 erbsen:2.5", `Tauschen teilt die Beilage auf (${nachTausch.liste})`);
  pruefe(/250 g Kartoffeln, festkochend/.test(nachTausch.einkauf) && /Erbsen/.test(nachTausch.einkauf), "Einkaufsliste rechnet Beilagen mit");
  pruefe(nachTausch.code.includes("salzkartoffeln"), "Geteilter Plan trägt die Beilagen mit");
  pruefe(await page.locator("[data-tausch]").count() === 0, "Nach dem Tauschen kein Tauschknopf mehr");

  // Mehrere Gerichte in einer Mahlzeit
  const mittag = () => page.evaluate(() => mahlzeitSlots(plan.tage[0], "mittag").map(s => s.art === "rezept"
    ? `${s.recipeId}:${slotPortionen(s)}(${slotBeilagen(s).map(b => b.id + ":" + b.portionen).join()})` : `${s.art}:${s.notiz}`).join(" "));
  await page.selectOption(".mahlzeit-mehr select", "reis");
  pruefe(await mittag() === "steak_pie:2.5(kartoffelstampf:1.5,salzkartoffeln:1,erbsen:2.5,reis:2.5)", `Beilage hängt sich ans Gericht (${await mittag()})`);
  await page.locator('.gericht [data-p="0.5"]').click();
  pruefe(await mittag() === "steak_pie:3(kartoffelstampf:1.5,salzkartoffeln:1,erbsen:3,reis:3)", `Portionen nehmen gleich große Beilagen mit (${await mittag()})`);
  await page.locator('.gericht [data-p="-0.5"]').click();
  await page.locator('[data-act="beilage-weg"]').last().click();
  await page.selectOption(".mahlzeit-mehr select", "kritharaki");
  await page.click('.mahlzeit-mehr [data-art="reste"]');
  await page.fill(".tag-notiz", "vom Montag");
  const drei = "steak_pie:2.5(kartoffelstampf:1.5,salzkartoffeln:1,erbsen:2.5) kritharaki:2() reste:vom Montag";
  pruefe(await mittag() === drei, `Zweites Gericht und Reste kommen dazu (${await mittag()})`);
  const rund = await page.evaluate(() => {
    const vor = JSON.stringify(plan.tage[0].mahlzeiten.mittag);
    const text = parseImportText(buildKopiertext()).tage[0].mahlzeiten.mittag;
    const alt = "futterassi1:" + b64Encode(JSON.stringify({ v: 1, t: [[heuteIso(), 0, [[1, 0, "reis", 2, 0]]]] }));
    return { code: JSON.stringify(planAusCode(planCode()).tage[0].mahlzeiten.mittag) === vor, laden: JSON.stringify(loadPlan().tage[0].mahlzeiten.mittag) === vor,
      text: text.map(s => s.recipeId || s.notiz).join(), alt: planAusCode(alt).tage[0].mahlzeiten.mittag[0].recipeId,
      quellen: einkaufsPosten().some(p => p.quellen.includes(rezeptMitId("kritharaki").name)) && einkaufsPosten().some(p => p.quellen.includes(rezeptMitId("steak_pie").name)) };
  });
  pruefe(rund.code && rund.laden && rund.text === "steak_pie,kritharaki,vom Montag" && rund.alt === "reis", `Link, Speicher und Kopiertext tragen alle Gerichte (${JSON.stringify(rund)})`);
  pruefe(rund.quellen, "Einkaufsliste enthält beide Gerichte");
  await page.click('[data-ansicht="woche"]');
  pruefe(await page.locator(".wb-karte").count() === 3 && await page.locator(".wb-gruppe").count() === 3, "Wochenblatt zeigt alle Gerichte und die Zutaten der Beilagen");
  await page.click('[data-ansicht="planen"]');
  await page.locator('.gericht [data-act="weg"]').nth(1).click();
  await page.locator('.gericht [data-act="weg"]').nth(1).click();
  pruefe((await mittag()).split(" ").length === 1, "Gerichte lassen sich einzeln entfernen");

  // Einplanen aus dem Katalog nimmt dazu, ersetzt nur auf Wunsch
  const einplanen = async (id, ersetzen) => {
    await page.evaluate(i => planSheetOeffnen(i, heuteIso(), "fruehstueck"), id);
    if (ersetzen) await page.click('[data-ersetzen="1"]');
    await page.click("#sheet-ok");
    return page.evaluate(() => mahlzeitSlots(plan.tage[0], "fruehstueck").map(s => s.recipeId + slotBeilagen(s).map(b => "+" + b.id).join("")).join());
  };
  await einplanen("joghurtbowl");
  pruefe(await einplanen("proteinporridge") === "joghurtbowl,proteinporridge", "Zwei Frühstücke am selben Tag");
  const werte = await page.evaluate(() => {
    const s = mahlzeitSlots(plan.tage[0], "fruehstueck");
    const k = s.map(x => rezeptMitId(x.recipeId).kcal);
    const beide = mahlzeitWerte(s).kcal === k[0] + k[1];
    s.forEach(x => { x.portionen = 1; });
    const je = mahlzeitWerte(s).kcal === (k[0] + k[1]) / 2;
    return beide && je && mahlzeitWerte([s[0]]).kcal === k[0];
  });
  pruefe(werte, "Kalorien pro Person folgen den Portionen");
  pruefe(await einplanen("reis", true) === "reis" && await einplanen("steak_pie") === "steak_pie+kartoffelstampf+erbsen+reis", "Beilage zuerst geplant gehört danach zum Hauptgericht");
  await page.evaluate(() => { planSheetOeffnen("steak_pie", heuteIso(), "fruehstueck"); });
  await page.click('[data-ersetzen="1"]');
  await page.click('[data-seiten="ohne"]');
  await page.click("#sheet-ok");
  pruefe(await page.evaluate(() => { const s = mahlzeitSlots(plan.tage[0], "fruehstueck"); return s.length === 1 && s[0].recipeId === "steak_pie" && !slotBeilagen(s[0]).length; }), "Einplanen geht auch ohne Beilagen");
  const ganz = await page.evaluate(() => ["sauerteigbrot", "spinatschnecke", "lasagne"].map(id => {
    openDetail(id);
    const t = document.querySelector("#overlay .portions strong").textContent + slotPortionen(Object.assign(leererSlot(), { recipeId: id }));
    closeDetail();
    return t;
  }).join("|"));
  pruefe(ganz === "Ganzes Brot15|Ganze Schnecke4|Ganze Form6", `Feste Mengen haben ihren Namen (${ganz})`);
  pruefe(await einplanen("joghurtbowl", true) === "joghurtbowl", "Ersetzen räumt die Mahlzeit vorher leer");

  // Vortag, leere Mahlzeiten, Einkauf bis, Angebrochenes, Sortieren
  const v44 = await page.evaluate(() => {
    const vorher = [plan, einkauf, gewaehltesDatum, offenerSlot, ui.view, ui.sort], erg = {};
    const am = (n, id, x) => ({ datum: isoVon(plusTage(new Date(), n)), sporttag: false, mahlzeiten: { abendessen: [Object.assign(leererSlot(), { recipeId: id }, x)] } });
    const da = s => document.querySelector(s);
    plan = { tage: [am(0, "kritharaki"), am(1, "steak_pie", { beilagen: [] }), am(3, "lasagne")] };
    einkauf = einkaufSauber(null); gewaehltesDatum = offenerSlot = null; ui.view = "planung"; render();
    const offen = !!da(".vortag") && !da(".vortag.fertig");
    da("[data-vortag]").click();
    erg.vortag = offen && !!da(".vortag.fertig") && loadPlan().tage[1].mahlzeiten.abendessen[0].vortagFertig === "steak_pie";
    da("[data-vortag]").click();
    erg.zurueck = !da(".vortag.fertig");
    erg.leer = da(".tag-karte").querySelectorAll(".mahlzeit").length === 1 && da(".tag-karte").querySelectorAll(".mahlzeit-leere button").length === 3;
    da('.mahlzeit-leere [data-kat="mittag"]').click();
    erg.auf = offenerSlot.kat === "mittag" && !!da(".mahlzeit.offen .mahlzeit-mehr");
    erg.rest = angebrochenes().some(a => a.key === "thymian") && planVorschlaege()[0].grund.startsWith("braucht Angebrochenes auf");

    const post = k => einkaufsPosten().find(p => p.key === k);
    const alles = post("karotte").n;
    einkauf.bis = plan.tage[0].datum;
    erg.vorarbeit = !!post("rind") && !post("lasagneplatten") && !angebrochenes().some(a => a.key === "tomaten");
    einkauf.bis = plan.tage[1].datum;
    erg.bis = post("karotte").n === 1 && !post("lasagneplatten") && alles > 1;
    const p = einkaufsPosten().filter(x => x.zustand === "fehlt");
    p.forEach(x => { einkauf.gesendet[x.key] = { text: x.titel, n: x.bedarf, einheit: x.einheitPlan, quellen: x.quellen, fuer: x.fuerAlle }; });
    einkauf.bis = null;
    const k = post("karotte");
    erg.dazu = k.zustand === "fehlt" && k.n === alles - 1 && k.fuer.length === 1 && k.fuer[0].includes("Lasagne");
    einkauf.bis = isoVon(plusTage(new Date(), -1));
    erg.vorbei = einkaufBis() === null;

    ui.sort = "zeit"; const z = filteredRecipes().map(gesamtMinuten).filter(x => x != null);
    ui.sort = "eiweiss"; const e = filteredRecipes().map(r => Number(r.protein) || 0);
    erg.sort = z.every((x, i) => !i || z[i - 1] <= x) && e.every((x, i) => !i || e[i - 1] >= x);
    [plan, einkauf, gewaehltesDatum, offenerSlot, ui.view, ui.sort] = vorher; savePlan(); saveEinkauf(); saveUi(); render();
    return Object.entries(erg).filter(x => !x[1]).map(x => x[0]).join();
  });
  pruefe(v44 === "", `Vortag, kurze Tage, Einkauf bis, Angebrochenes und Sortieren (${v44 || "alles gut"})`);

  // Karte Heute und vergangene Tage
  const heuteTest = await page.evaluate(() => {
    const vorher = plan;
    const am = (n, id) => ({ datum: isoVon(plusTage(new Date(), n)), sporttag: false, mahlzeiten: { mittag: [Object.assign(leererSlot(), { recipeId: id })] } });
    plan = { tage: [am(-2, "reis"), am(-1, "kritharaki"), am(0, "kritharaki"), am(1, "sandwich")] };
    plan.tage[2].mahlzeiten.abendessen = [Object.assign(leererSlot(), { recipeId: "steak_pie" })];
    gewaehltesDatum = null;
    render();
    const k = document.querySelector(".heute-karte");
    const erg = [k.querySelectorAll(".heute-zeile").length, k.querySelectorAll("[data-koch]").length, k.textContent.includes("vorgekocht am"),
      k.textContent.includes(rezeptMitId("sandwich").name), document.querySelectorAll(".vorbei .tag-karte").length, document.querySelectorAll(".section > .day-list > .tag-karte").length];
    k.querySelector("[data-koch]").click();
    erg.push(cook.recipe.id);
    closeCook();
    plan = { tage: [] };
    render();
    erg.push(document.querySelectorAll(".heute-karte, .vorbei").length);
    plan = vorher;
    gewaehltesDatum = heuteIso();
    render();
    return erg.join();
  });
  pruefe(heuteTest === "2,1,true,true,2,2,steak_pie,0", `Heute steht oben, Vergangenes ist eingeklappt (${heuteTest})`);

  // Einmal kochen, an zwei Tagen essen
  const verteilt = await page.evaluate(() => {
    const vorher = plan;
    const h = heuteIso(), m = isoVon(plusTage(new Date(), 1));
    plan = { tage: [{ datum: h, sporttag: false, mahlzeiten: { mittag: [Object.assign(leererSlot(), { recipeId: "steak_pie", portionen: 3, beilagen: [{ id: "reis", portionen: 3 }] })] } }] };
    const text = () => einkaufsPosten().map(p => p.text).join();
    const vor = text();
    const slot = plan.tage[0].mahlzeiten.mittag[0];
    slotVerteilen(h, "mittag", slot, 2);
    const am = d => mahlzeitSlots(tagObjekt(d, false), "mittag").map(s => `${s.portionen}+${s.beilagen.map(b => b.id + b.portionen)}`).join();
    const erg = [am(h), am(m), text() === vor, slotVerteilen(h, "mittag", slot, 2).join() === m, vorkochHinweis(tagObjekt(m, false).mahlzeiten.mittag[0]).startsWith("vorgekocht")];
    kochenAusPlan(slot);
    erg.push(cook.recipe._beilagenKey, portionenVerteilt(2.5, 2).join("+"), portionenVerteilt(2, 2).join("+"), verteilTage(3).join());
    closeCook();
    plan = vorher;
    return erg.join(" | ");
  });
  pruefe(verteilt === "1.5+reis1.5 | 1.5+reis1.5 | true | true | true | reis:3 | 1.5+1 | 1+1 | 2,3", `Verteilen auf Tage lässt den Einkauf gleich und kocht alles am ersten (${verteilt})`);

  // Lasagne gibt es nur als ganze Form
  const form = await page.evaluate(() => {
    const vorher = plan, offenVorher = offenerSlot, tagVorher = gewaehltesDatum;
    const h = heuteIso(), m = isoVon(plusTage(new Date(), 1));
    plan = { tage: [] };
    slotHinzu(tagObjekt(h, true), "abendessen", { recipeId: "lasagne" });
    const slot = plan.tage[0].mahlzeiten.abendessen[0];
    const hack = () => einkaufsPosten().find(p => p.key === "hack").text;
    const erg = [slotPortionen(slot), hack()];
    offenerSlot = { datum: h, kat: "abendessen" }; gewaehltesDatum = h; ui.view = "planung"; render();
    erg.push(document.querySelectorAll("[data-p]").length, document.querySelector(".portionen-zeile").textContent.trim());
    slotVerteilen(h, "abendessen", slot, 2);
    erg.push(slot.portionen, hack(), formUnvollstaendig(slot));
    slotEntfernen(m, "abendessen", tagObjekt(m, false).mahlzeiten.abendessen[0]);
    render();
    document.querySelector('[data-act="ganze-form"]').click();
    erg.push(slotPortionen(slot), document.querySelectorAll('[data-act="ganze-form"]').length);
    slotTauschen(slot, "steak_pie"); erg.push(slotPortionen(slot));
    plan = vorher; offenerSlot = offenVorher; gewaehltesDatum = tagVorher; savePlan(); render();
    return erg.join(" | ");
  });
  pruefe(form === "6 | Gemischtes Hack: 500 g | 0 | Ganze Form, 6 Portionen | 3 | Gemischtes Hack: 500 g | false | 6 | 0 | 2", `Feste Form wird immer ganz geplant (${form})`);
  await page.evaluate(() => { delete plan.tage[0].mahlzeiten.fruehstueck; savePlan(); render(); });

  await page.locator('[data-act="kochen"]').first().click();
  await page.waitForTimeout(300);
  pruefe(await page.locator(".koch-gruppe").count() === 3, "Kochmodus zeigt drei Beilagen-Überschriften");
  const kochSchritte = await page.evaluate(() => cook.recipe.schritte.length);
  pruefe(kochSchritte === 10 + 3 + 3 + 2, `Kochmodus hängt die Beilagen-Schritte an (${kochSchritte})`);

  await browser.close();
  if (fehler.length) {
    fehler.forEach(f => console.error("FEHLER:", f));
    process.exit(1);
  }
  console.log("Rauchtest bestanden.");
})().catch(e => { console.error(e); process.exit(1); });
