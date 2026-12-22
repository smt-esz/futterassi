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
  const liste = page.locator("details.einkauf");
  pruefe(await liste.count() === 1, "Einkaufsliste erscheint in der Planung");
  if (await liste.count()) {
    await liste.locator("summary").click();
    const vorher = await page.evaluate(() => einkaufsText().split("\n").length);
    await liste.locator(".ek-haken").first().click();
    const nachher = await page.evaluate(() => einkaufsText().split("\n").length);
    pruefe(nachher === vorher - 1, "Abhaken nimmt einen Posten aus dem Kopiertext");
  }

  await page.click('.tab[data-view="daten"]');
  await page.waitForTimeout(300);
  pruefe(await page.locator("text=Datenstand").count() > 0, "Reiter Daten lädt");

  await browser.close();
  if (fehler.length) {
    fehler.forEach(f => console.error("FEHLER:", f));
    process.exit(1);
  }
  console.log("Rauchtest bestanden.");
})().catch(e => { console.error(e); process.exit(1); });
