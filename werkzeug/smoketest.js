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
  page.on("pageerror", e => fehler.push("JS-Fehler: " + e.message));

  await page.goto(URL);
  await page.waitForSelector(".card", { timeout: 10000 });
  const karten = await page.locator(".card").count();
  pruefe(karten > 10, `Katalog zeigt ${karten} Karten`);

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
  pruefe(await page.locator(".ek-senden").isDisabled(), "Nichts geht doppelt in die Erinnerungen");
  await page.click(".ek-zurueck");
  pruefe(!(await page.locator(".ek-senden").isDisabled()), "Zurückholen macht die Posten wieder offen");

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
    const slot = plan.tage[0].mahlzeiten.mittag;
    return {
      liste: slotBeilagen(slot).map(b => `${b.id}:${b.portionen}`).join(" "),
      einkauf: einkaufsText(),
      code: JSON.stringify(planAusCode(planCode()).tage[0].mahlzeiten.mittag.beilagen)
    };
  });
  pruefe(nachTausch.liste === "kartoffelstampf:1.5 salzkartoffeln:1 erbsen:2.5", `Tauschen teilt die Beilage auf (${nachTausch.liste})`);
  pruefe(/Kartoffeln, festkochend/.test(nachTausch.einkauf) && /Erbsen/.test(nachTausch.einkauf), "Einkaufsliste rechnet Beilagen mit");
  pruefe(nachTausch.code.includes("salzkartoffeln"), "Geteilter Plan trägt die Beilagen mit");
  pruefe(await page.locator("[data-tausch]").count() === 0, "Nach dem Tauschen kein Tauschknopf mehr");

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
