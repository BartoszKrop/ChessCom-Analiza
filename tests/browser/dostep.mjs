// Logowanie i blokada na prawdziwym serwerze: najpierw `npx wrangler dev` z lokalną bazą, potem
// node tests/browser/dostep.mjs http://localhost:8787 KOD [katalog na zrzuty]. Nie działa w CI.
import { createRequire } from "node:module";
import assert from "node:assert/strict";

const { chromium } = createRequire(import.meta.url)("playwright");
const [base, code, shots] = process.argv.slice(2);
const now = Math.floor(Date.now() / 1000) - 3600;
const games = Array.from({ length: 12 }, (_, i) => ({
  url: `https://www.chess.com/game/live/${i + 1}`, end_time: now - (11 - i) * 60, rules: "chess", time_class: "blitz", time_control: "180",
  white: { username: "proba", rating: 1400, result: "win" }, black: { username: "rywal", rating: 1390, result: "checkmated" },
  pgn: `[Event "Live Chess"]\n[TimeControl "180"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0`,
}));
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ locale: "pl-PL", viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await context.addInitScript(() => { localStorage.setItem("installDismissed", "1"); localStorage.setItem("tips", "off"); localStorage.setItem("guideSeen", "1"); });
  await context.route(/https:\/\//, (route) => {
    const u = route.request().url();
    if (u.startsWith(base)) return route.continue();
    const json = /\/archives/.test(u) ? { archives: [`https://api.chess.com/pub/player/proba/games/${new Date().toISOString().slice(0, 7).replace("-", "/")}`] } : /\/games\//.test(u) ? { games } : { username: u.includes("/obcy") ? "obcy" : "proba" };
    return u.includes("api.chess.com") ? route.fulfill({ json, headers: { "Access-Control-Allow-Origin": "*" } }) : route.abort();
  });
  const page = await context.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const access = (v) => page.waitForFunction((x) => document.documentElement.dataset.access === x && !document.querySelector(".acc"), v, { timeout: 30000 });
  const shot = (n) => shots && page.screenshot({ path: `${shots}/${n}.png` });

  // Przeładowanie otwiera najnowszą partię na pełnym ekranie, więc wejdź od nowa bez tego.
  const home = async (v) => { await page.goto(`${base}/?user=proba&latest=0`); await access(v); };
  await page.goto(`${base}/#kod=ZZZZ-ZZZZ-ZZZZ-ZZZZ`);
  await page.waitForSelector(".acc-login");
  assert.equal(new URL(page.url()).hash, "");
  await page.click(".acc-login button");
  await page.waitForFunction(() => /Nie ma takiego kodu/.test(document.querySelector(".acc-err").textContent));
  await shot("zly-kod");
  await page.click(".acc .os-close");
  await page.goto(`${base}/?user=proba&latest=0`);
  await access("probka");
  await page.click('#tabs [data-tab="stats"]');
  await page.waitForSelector(".acc-lock");
  await page.locator(".acc-chip:visible").first().click();
  await page.fill("#acc-code", code.toLowerCase());
  await shot("logowanie");
  await page.click(".acc-login button");
  await access("cudzy");
  await home("cudzy");
  await page.click('#tabs [data-tab="stats"]');
  await page.waitForSelector(".acc-lock .acc-assign");
  await shot("przypisanie");
  await page.click(".acc-lock .acc-assign");
  await access("pelna");
  await home("pelna");
  for (const t of ["stats", "ins", "open"]) {
    await page.click(`#tabs [data-tab="${t}"]`);
    await page.waitForFunction(() => document.querySelector("#tab-content").innerText.length > 80 && !document.querySelector(".acc-lock"));
  }
  await shot("po-zalogowaniu");
  await page.locator(".acc-chip:visible").first().click();
  await shot("pelna");
  await page.goto(`${base}/?user=obcy&latest=0`);
  await access("cudzy");
  await page.click('#tabs [data-tab="stats"]');
  await page.waitForSelector(".acc-lock .acc-mine");
  assert.equal(await page.locator(".acc-assign").count(), 0);
  await shot("obcy");
  await page.locator(".acc-chip:visible").first().click();
  await page.click(".acc-out");
  await access("probka");
  assert.deepEqual(errors, []);
  console.log("Logowanie i blokada: OK");
} finally { await browser.close(); }
