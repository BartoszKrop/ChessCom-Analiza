// Test strony w prawdziwej przeglądarce, bez sieci: zmyślone partie zamiast API Chess.com, przejście po wszystkich widokach.
// Uruchomienie: node tests/browser/smoke.mjs [--shots KATALOG] [--desktop | --narrow] [--theme own|wood]
// --narrow: mały telefon (360×640) i długie nicki
// Sprawdza, czy nic nie rzuca błędów i czy każdy widok coś pokazuje; --shots zapisuje zrzut każdego widoku.
// Wymaga pakietu playwright (w środowisku Claude jest zainstalowany globalnie). Nie działa w CI.
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { mkdirSync, readFileSync } from "node:fs";
import { Chess } from "../../docs/vendor/chess.js";

const { chromium } = createRequire(import.meta.url)("playwright");
const arg = (n) => { const i = process.argv.indexOf(n); return i < 0 ? "" : process.argv[i + 1] || ""; };
const PHONE = process.argv.includes("--narrow") ? { width: 360, height: 640 } : { width: 390, height: 844 };
const NICK = process.argv.includes("--narrow") ? "bartosz_szachista_2009" : "smoke", RIVAL = process.argv.includes("--narrow") ? "wielki_mistrz_warszawa" : "drugi";
const shots = arg("--shots"), desktop = process.argv.includes("--desktop"), narrow = process.argv.includes("--narrow"), theme = arg("--theme");
const DOCS = new URL("../../docs/", import.meta.url);
const MIME = { html: "text/html", js: "text/javascript", css: "text/css", wasm: "application/wasm", svg: "image/svg+xml", png: "image/png", webmanifest: "application/manifest+json" };

// ----- zmyślone partie: kilka krótkich zapisów z błędami, rozłożonych na 3 ostatnie miesiące
const LINES = [
  "e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#",
  "e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1 Bxf7+ Ke7 Nd5#",
  "d4 d5 c4 e6 Nc3 Nf6 Bg5 Nbd7 cxd5 exd5 Nxd5 Nxd5 Bxd8 Bb4+ Qd2 Bxd2+ Kxd2 Kxd8 e4 N5f6 f3 c5 dxc5 Nxc5 Bc4 Ke7",
  "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3 Be7 Qd2 O-O O-O-O Nbd7 g4 b5 g5 b4 Ne2 Ne8 f4 a5",
  "e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nd7 Qe2 Ngf6 Nd6#",
];
const MONTH = 30 * 86400, NOW = Math.floor(Date.now() / 1000) - 3600;
const pgnOf = (line, inc) => {
  const c = new Chess();
  let out = "", t = [180, 180];
  line.split(" ").forEach((m, i) => {
    const san = c.move(m).san;
    t[i % 2] -= 2 + ((i * 7) % 11);
    out += `${i % 2 ? `${(i >> 1) + 1}...` : `${(i >> 1) + 1}.`} ${san} {[%clk 0:0${Math.floor(t[i % 2] / 60)}:${String(t[i % 2] % 60).padStart(2, "0")}]} `;
  });
  return { pgn: out, inc };
};
export const makeGames = (user, n, shift = 0) => Array.from({ length: n }, (_, i) => {
  const line = LINES[(i + shift) % LINES.length], meWhite = i % 2 === 0;
  const mate = line.endsWith("#"), whiteWon = mate || i % 3 === 0;
  const me = { username: user, rating: 1400 + ((i * 13) % 90), result: "" }, opp = { username: `${narrow ? "rywal_o_dlugim_nicku" : "rywal"}${i % 6}`, rating: 1380 + ((i * 29) % 160), result: "" };
  const [w, b] = meWhite ? [me, opp] : [opp, me];
  [w.result, b.result] = whiteWon ? ["win", mate ? "checkmated" : "resigned"] : ["resigned", "win"];
  const { pgn } = pgnOf(line);
  const name = ["Italian Game", "Philidor Defense", "Queens Gambit Declined", "Sicilian Defense Najdorf Variation", "Caro Kann Defense"][(i + shift) % LINES.length];
  return {
    url: `https://www.chess.com/game/live/${user === NICK ? 1000 + i : `${user}${i}`}`, end_time: NOW - Math.floor((n - 1 - i) * (3 * MONTH / n)), rules: "chess",
    time_class: ["blitz", "rapid", "bullet"][i % 3], time_control: "180", white: w, black: b,
    pgn: `[Event "Live Chess"]\n[TimeControl "180"]\n[ECOUrl "https://www.chess.com/openings/${name.replaceAll(" ", "-")}"]\n\n${pgn}${whiteWon ? "1-0" : "0-1"}`,
  };
});

// ----- strona i odpowiedzi API
const server = createServer((req, res) => {
  const path = new URL(req.url, "http://x").pathname;
  try {
    const body = readFileSync(new URL(`.${path === "/" ? "/index.html" : path}`, DOCS));
    res.writeHead(200, { "Content-Type": MIME[path === "/" ? "html" : path.split(".").pop()] || "application/octet-stream" }).end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}/`;

const browser = await chromium.launch();
const context = await browser.newContext({ locale: "pl-PL", timezoneId: "Europe/Warsaw", viewport: desktop ? { width: 1366, height: 860 } : PHONE, hasTouch: !desktop, isMobile: !desktop });
await context.addInitScript((t) => { if (t) localStorage.setItem("theme2", t); localStorage.setItem("installDismissed", "1"); localStorage.setItem("tips", localStorage.getItem("tips") ?? "off"); }, theme);
let extra = 0;
await context.route(/https:\/\//, (route) => {
  if (/\/stats/.test(route.request().url())) return route.fulfill({ json: {}, headers: { "Access-Control-Allow-Origin": "*" } });
  const m = route.request().url().match(/api\.chess\.com\/pub\/player\/([^/]+)(\/games\/([^?]+))?(\?.*)?$/);
  if (!m) return route.abort();
  const user = m[1], games = makeGames(user, user === RIVAL ? 20 : 45, user === RIVAL ? 2 : 0);
  // Kolejne „nowe partie” po odświeżeniu (test dociągania).
  if (user === NICK) for (let i = 0; i < extra; i++) games.push({ ...games.at(-2), url: `https://www.chess.com/game/live/nowa${i}`, end_time: NOW + i + 1 });
  if (user === RIVAL) games.slice(-4).forEach((g, i) => { (g.white.username === RIVAL ? g.black : g.white).username = NICK; g.url += `h${i}`; });
  const ym = (g) => new Date(g.end_time * 1000).toISOString().slice(0, 7).replace("-", "/");
  const json = !m[2] ? { username: user } : m[3] === "archives"
    ? { archives: [...new Set(games.map(ym))].map((x) => `https://api.chess.com/pub/player/${user}/games/${x}`) }
    : { games: games.filter((g) => ym(g) === m[3]) };
  return route.fulfill({ json, headers: { "Access-Control-Allow-Origin": "*" } });
});

const page = await context.newPage();
page.setDefaultTimeout(8000);
const errors = [];
let step = "start";
page.on("pageerror", (e) => errors.push(`[${step}] ${e.stack || e.message}`));
page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(`[${step}] ${m.text()}`); });
page.on("response", (r) => { if (r.status() === 404) errors.push(`[${step}] 404 ${r.url()}`); });
page.on("request", (r) => { if (/127\.0\.0\.1:\d+\/js\/.*\.js$/.test(r.url())) errors.push(`[${step}] moduł bez ?v= (node tools/bump.mjs): ${r.url()}`); });
if (shots) mkdirSync(shots, { recursive: true });

// Jeden krok: działanie, potem element, który musi się pojawić z treścią.
let n = 0;
// Kontrola układu po każdym kroku: tekst wystający poza swoje pole i przyciski wchodzące na siebie.
const LAYOUT = () => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }); };
  const name = (e) => `${e.tagName.toLowerCase()}.${[...e.classList].join(".")} „${e.textContent.trim().slice(0, 24)}”`, out = [];
  const top = [...document.querySelectorAll(".os-back:not(.hidden), .rp, .tr-full, .learn.full, .sf-panel.full")].filter(vis).pop() || document.querySelector("#results");
  if (!top) return out;
  const all = [...top.querySelectorAll("*")].filter((e) => !e.closest("svg, .bd, .js-plotly-plot, .filters-sheet") && vis(e));
  for (const e of all) {
    const s = getComputedStyle(e);
    if (s.position === "absolute" || s.display === "inline" || s.overflowX !== "visible" || ![...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) continue;
    const g = document.createRange(); g.selectNodeContents(e);
    const over = g.getBoundingClientRect().right - e.getBoundingClientRect().right;
    if (over > 3) out.push(`tekst wystaje o ${Math.round(over)}px: ${name(e)}`);
  }
  // Przyciski z tego samego pojemnika nie mogą na siebie wchodzić.
  for (const box of all) {
    const b = [...box.children].filter((e) => e.matches("button, a, select") && vis(e) && getComputedStyle(e).position !== "absolute").map((e) => [e, e.getBoundingClientRect()]);
    for (let i = 1; i < b.length; i++) { const [p, q] = [b[i - 1][1], b[i][1]]; if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 2 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 2) out.push(`przyciski nachodzą: ${name(b[i - 1][0])} i ${name(b[i][0])}`); }
  }
  return out;
};
async function view(name, act, sel) {
  step = name;
  try {
    await act();
    const box = page.locator(sel).filter({ visible: true }).first();
    await box.waitFor({ state: "visible" });
    if (!(await box.innerHTML()).trim()) errors.push(`[${name}] pusto: ${sel}`);
    await page.waitForTimeout(shots ? 700 : 150);
    for (const x of await page.evaluate(LAYOUT)) errors.push(`[${name}] układ: ${x}`);
    if (shots) await page.screenshot({ path: `${shots}/${String(++n).padStart(2, "0")}-${name}.png`, fullPage: !(await page.locator("body.noscroll").count()) });
    console.log(`ok   ${name}`);
  } catch (e) {
    errors.push(`[${name}] ${e.message.split("\n").slice(0, 6).join(" | ")}`);
    console.log(`BŁĄD ${name}: ${e.message.split("\n")[0]}`);
  }
}
const click = (sel) => () => page.locator(sel).filter({ visible: true }).first().click();
const tab = (t) => click(`#tabs [data-tab="${t}"]`);

await view("start", () => page.goto(`${base}?latest=0`), "#start-form");
await view("analiza-lista", async () => { await page.fill("#p1-nick", NICK); await page.click("#start-btn"); }, "#a-list .game-card");
await view("pelna-analiza", click(".gc-sf"), ".sf-panel.full .sf-main");
// Podsumowanie wyskakuje samo po analizie, prowadzi do ruchu i da się je otworzyć ponownie.
await view("poradnik", async () => {}, ".gd .gd-row");
await view("poradnik-bledy", click('.gd [data-gd="1"]'), ".gd .gd-bar");
await view("podsumowanie", async () => { for (let i = 0; i < 3; i++) await click('.gd [data-gd="1"]')(); }, ".rc .rc-row");
await view("podsumowanie-do-ruchu", click(".rc .rc-row:not(:disabled)"), ".sf-panel.full :is(.sf-brief, .sf-info) .bdg");
await view("podsumowanie-ponownie", async () => { await click('.sf-panel.full .sf-nav [data-nav="first"]')(); await click('.sf-panel.full [data-nav="recap"]')(); }, ".rc .rc-clock");
await view("podsumowanie-zamkniecie", async () => { await page.goBack(); await page.locator(".rc").waitFor({ state: "detached" }); }, ".sf-panel.full .board");
await view("obejrzyj-partie", async () => {
  await click('.sf-panel.full .sf-nav [data-nav="first"]')();
  await click('.sf-panel.full [data-nav="watch"]')();
  await page.waitForFunction(() => Number(document.querySelector("#rp-seek").value) >= 3);
}, ".rp .rp-ctl");
await view("obejrzyj-koniec", async () => {
  await page.locator("#rp-seek").evaluate((s) => { s.value = s.max - 1; s.dispatchEvent(new Event("input", { bubbles: true })); });
  await click('.rp [data-rp="play"]')();
}, ".rp-end:not(.hidden) .primary");
await view("udostepnij-okno", click('.rp [data-rp="share"]:visible'), ".sh .sh-row");
await view("film-plik", async () => {
  await click('.sh [data-sh="file"]')();
  await page.locator(".sh-ready:not(.hidden)").waitFor({ timeout: 60000 });
  const [d] = await Promise.all([page.waitForEvent("download"), click('.sh [data-sh="save"]')()]);
  if (shots) await d.saveAs(`${shots}/film.mp4`);
  await click('.sh [data-sh="close"]')();
}, ".rp-ctl");
await view("obejrzyj-do-analizy", async () => { await click('.rp-end [data-rp="analyze"]')(); await page.locator(".rp").waitFor({ state: "detached" }); await page.locator('.sf-panel.full .sf-nav [data-nav="first"].dim').waitFor(); }, ".sf-panel.full .sf-tryrow.tiles");
// Dalej podsumowania kolejnych partii zamykają się same.
await page.addLocatorHandler(page.locator(".rc .rc-start"), () => page.locator(".rc .rc-start").click());
await view("ruch-w-pelnej", async () => { for (let i = 0; i < 3; i++) await click('.sf-panel.full [data-nav="next"]')();
  if (!desktop) { // telefon: plansza na całą szerokość (na niskim ekranie na tyle, ile zostaje miejsca)
    const w = (await page.locator(".sf-panel.full .sf-boardwrap > .board").boundingBox()).width, bdg = await page.locator(".sf-panel.full .bdg.board").first().boundingBox().catch(() => null);
    if (w < 280 || (bdg && bdg.width > w / 8)) throw new Error(`plansza ${w} px, znaczek ${bdg?.width}`);
  }
}, ".sf-panel.full .board");
// Palec po wykresie przewija partię; przy poważnym błędzie jest podpowiedź, a kara odgrywa się dopiero po dotknięciu.
// Koniec partii: równe kafelki, a na telefonie wynik nie zasłania figur i nic nie trzeba przewijać.
await view("koniec-partii", async () => {
  await click('.sf-panel.full .sf-nav [data-nav="last"]')();
  await page.locator(".sf-panel.full .sf-end").waitFor();
  await page.waitForTimeout(500);
  const bad = await page.evaluate((phone) => {
    const p = document.querySelector(".sf-panel.full"), h = [...p.querySelectorAll(".tiles .best-mini")].map((b) => Math.round(b.getBoundingClientRect().height)), out = [];
    if (new Set(h).size > 1) out.push(`kafelki różnej wysokości: ${h}`);
    if (phone && p.querySelector(".sf-boardend")?.offsetParent) out.push("wynik zasłania planszę");
    if (phone && p.scrollHeight - p.clientHeight > 1) out.push(`przewija się o ${p.scrollHeight - p.clientHeight}px`);
    return out.join("; ");
  }, !desktop);
  if (bad) throw new Error(bad);
}, ".sf-panel.full .tiles");
await view("palec-po-wykresie", async () => {
  const box = await page.locator(".sf-panel.full .sf-evalchart").boundingBox(), y = box.y + box.height / 2, l = desktop ? 26 : 6, w = box.width - l - (desktop ? 8 : 6);
  const at = (n) => box.x + l + (w * n) / 11 * (desktop ? 0.98 : 1);
  await page.mouse.move(at(2), y); await page.mouse.down();
  for (const n of [4, 6, 8, 10]) { await page.mouse.move(at(n), y); await page.waitForTimeout(60); }
  await page.mouse.up();
  await page.locator(".sf-panel.full .punish-cta").waitFor();
}, ".sf-panel.full .punish-cta");
await view("kara-za-blad", async () => { await click(".sf-panel.full .punish-cta")(); await page.locator(".punish-end.on").waitFor(); }, ".punish-row button");
await view("po-karze", async () => { await click('.sf-panel.full .sf-nav [data-nav="first"]')(); for (let i = 0; i < 7; i++) await click('.sf-panel.full [data-nav="prev"].big')(); }, ".sf-panel.full .board");
// Własny ruch: cała plansza zmienia kolory, nie tylko podświetlenie pól.
await view("wlasny-ruch", async () => {
  const look = () => page.evaluate(() => { const b = document.querySelector(".sf-panel.full .bd"); const q = getComputedStyle(b.querySelector(".sq.d:not(.hl)")); return getComputedStyle(b).backgroundImage + q.backgroundColor + q.backgroundImage; });
  const before = await look();
  await click('.sf-panel.full [data-sq="d7"]')();
  await click('.sf-panel.full [data-sq="d5"]')();
  await page.locator(".sf-panel.full .bd.hypo").waitFor();
  if ((await look()) === before) throw new Error("plansza nie zmieniła kolorów");
}, ".sf-panel.full .bd.hypo");
await view("powrot-do-partii", async () => {
  await click('.sf-panel.full .sf-nav [data-nav="first"]')();
  await page.locator(".sf-panel.full .bd:not(.hypo)").waitFor();
}, ".sf-panel.full .board");
// Obrót telefonu przy otwartej analizie: okno zostaje, plansza jest duża, a po zamknięciu strona się przewija.
if (!desktop) await view("obrot-poziomo", async () => {
  await page.setViewportSize({ width: PHONE.height, height: PHONE.width });
  await page.waitForTimeout(500);
  const w = (await page.locator(".sf-panel.full .sf-boardwrap > .board").boundingBox())?.width || 0;
  if (w < 340) throw new Error(`plansza w poziomie ma ${Math.round(w)} px`);
}, ".sf-panel.full .sf-main");
if (!desktop) await view("obrot-pionowo", async () => { await page.setViewportSize(PHONE); await page.waitForTimeout(300); }, ".sf-panel.full .sf-main");
await view("zamkniecie-pelnej", click('.sf-panel.full .sf-fullhead [data-nav="full"]'), "#a-list .game-card");
await view("wstecz-zamyka-analize", async () => {
  await click(".gc-sf")();
  await page.locator(".sf-panel.full .sf-main").waitFor();
  await page.goBack();
  await page.locator(".sf-panel").waitFor({ state: "detached" });
  if (!page.url().startsWith(base)) throw new Error("„wstecz” wyszło ze strony");
}, "#a-list .game-card");
await view("tryb-w-analizie", async () => {
  const count = async () => parseInt(await page.locator("#a-count:visible").textContent());
  const all = await count();
  if (await page.locator("#a-filt:visible").count()) await click("#a-filt:visible")();
  let sum = 0;
  for (const m of ["Bullet", "Blitz", "Rapid"]) { await click(`.gp-seg:visible [data-v="${m}"]`)(); sum += await count(); }
  if (sum !== all) errors.push(`[tryb-w-analizie] tryby razem mają ${sum} partii, a wszystkich jest ${all}`);
}, ".gp-seg button.on");
await view("tryb-w-analizie-wyczyszczony", async () => {
  await click("#a-clear:visible")();
  if (await page.locator("#a-filt:visible").count()) await click("#a-filt:visible")();
}, "#a-list .game-card");
await view("dociagniecie-zostawia-filtry", async () => {
  await page.fill("#a-opp:visible", "rywal1");
  const before = await page.locator("#a-list:visible .game-card").count();
  extra = 1;
  await click("#refresh-btn")();
  await page.locator(".game-card.fresh").first().waitFor({ state: "attached" }).catch(() => {});
  await page.waitForTimeout(300);
  if ((await page.locator("#a-opp:visible").inputValue()) !== "rywal1") throw new Error("zniknęło wyszukiwanie");
  if ((await page.locator("#a-list:visible .game-card").count()) < before) throw new Error("lista po dociągnięciu jest krótsza");
  await page.fill("#a-opp:visible", "");
}, "#a-list .game-card");
await view("odswiez-mowi-co-znalazl", async () => {
  await page.waitForTimeout(500);
  await click("#refresh-btn")();
  await page.waitForFunction(() => /Nic nowego/.test(document.querySelector("#toast").textContent) && /sprawdzono \d/.test(document.querySelector("#player-sub").textContent) && !document.querySelector("#refresh-btn.busy"));
}, "#player-sub");
await view("spozniona-partia-sama-dochodzi", async () => {
  await page.waitForTimeout(500);
  await click("#refresh-btn")(); // Chess.com jeszcze nie ma tej partii
  await page.waitForTimeout(1000);
  const before = await page.locator("#a-list:visible .game-card.fresh").count();
  extra = 2;
  await page.locator('#a-list .game-card.fresh.in .gc-sf[data-link$="nowa1"]').waitFor({ state: "attached", timeout: 20000 });
  if (before > 1) throw new Error("partia była już wcześniej");
}, "#a-list .game-card");
await view("bilans-rywala", click(".gc-name"), ".os .os-score");
await view("bilans-zamkniecie", click(".os-close"), "#a-list .game-card");
await view("analiza-zbiorcza", async () => {
  await click(".sf-batch summary")(); await page.selectOption("#b-n", "10"); await click("#b-go")();
  await page.locator("#b-out .train-all").waitFor({ timeout: 180000 });
}, "#b-out");
await view("zadania", click("#b-out .train-all"), ".tr-full .tr-board .board");
// Ten sam zły ruch co w partii (Ngf6): rywal pokazuje mata, potem można próbować dalej.
await view("zadania-kara", async () => {
  await click('.tr-full [data-sq="g8"]')();
  await click('.tr-full [data-sq="f6"]')();
  await page.locator('.tr-full [data-tr="retry"]').waitFor();
  if (!/To mat/.test(await page.locator(".tr-coach").textContent())) throw new Error("brak opisu kary");
}, '.tr-full [data-tr="retry"]');
await view("zadania-pokaz", async () => { await click('.tr-full [data-tr="retry"]')(); await click('.tr-full [data-tr="show"]')(); }, ".tr-full .tr-note");
// „Kontynuuj pozycję”: gra na próbę na fioletowej planszy, ruch dostaje ocenę, a rywal odpowiada.
await view("zadania-dalej", async () => {
  await page.waitForTimeout(900);
  await click('.tr-full [data-tr="go"]')();
  await page.locator(".tr-full .bd.hypo").waitFor();
  await click('.tr-full [data-sq="e7"]')();
  await click('.tr-full [data-sq="e6"]')();
  await page.locator(".tr-full .tr-coach", { hasText: "Rywal gra" }).waitFor({ timeout: 30000 });
}, ".tr-full .bd.hypo");
await view("zadania-powrot", async () => { await click('.tr-full [data-tr="undo"]')(); await click('.tr-full [data-tr="undo"]')(); await page.locator(".tr-full .bd:not(.hypo)").waitFor(); }, '.tr-full [data-tr="go"]');
await view("zadania-koniec", click('.tr-full [data-tr="exit"]'), "#b-out");
await view("licznik-powtorek", async () => { await page.locator("#tabs .badge").waitFor(); }, "#tabs .badge");
// To samo na prawdziwej analizie: partia, w której był poważny błąd.
await view("prawdziwe-zgadywanie", async () => {
  await click(".gc-sf:has(.gc-err)")();
  await page.removeLocatorHandler(page.locator(".rc .rc-start"));
  await page.locator(".sf-panel.full .sf-main").waitFor();
  await page.waitForTimeout(500);
  if (!(await page.locator(".rc").count())) { await click('.sf-panel.full .sf-nav [data-nav="first"]')(); await click('.sf-panel.full [data-nav="recap"]')(); }
  await click(".rc-guess")();
  await page.locator(".rp .rp-pick").nth(1).waitFor();
}, ".rp-ask p");
await view("prawdziwe-zgadywanie-koniec", async () => {
  await click('.rp [data-rp="close"]')(); await page.locator(".rp").waitFor({ state: "detached" });
  if (await page.locator('.sf-panel.full [data-ptab="sum"]:visible').count()) await click('.sf-panel.full [data-ptab="sum"]')();
}, ".sf-sumbox table");
// Dotknięta ocena rozwija wyjaśnienie zaraz pod swoim wierszem, a lista ruchów jest w tym samym widoku.
await view("podsumowanie-ocena", async () => {
  await page.locator(".sf-sumbox tr.kr").first().dispatchEvent("click"); // na małym telefonie wiersz bywa pod przyklejonymi paskami
  await page.locator(".sf-sumbox tr.kr.on + tr.khr").waitFor();
}, ".sf-sumbox .mvgrid");
await view("prawdziwe-zgadywanie-zamkniecie", async () => { await page.goBack(); await page.locator(".sf-panel").waitFor({ state: "detached" }); }, "#tabs .badge");
await page.addLocatorHandler(page.locator(".rc .rc-start"), () => page.locator(".rc .rc-start").click());
await view("statystyki", tab("stats"), "#tab-content .sub-seg");
await view("ranking-tryb", async () => { await click('.elo-seg [data-v="Rapid"]')(); await page.locator('.elo-seg [data-v="Rapid"].on').waitFor(); }, ".elo-seg + .chart .main-svg");
await view("filtry", async () => {
  await click("#filters summary")();
  await click('#presets [data-days="own"]')();
  await click('#f-mode [data-v="Blitz"]')();
  await click('#f-hours [data-v="18-23"]')();
  if (!/Blitz · wieczór/.test(await page.locator("#filter-summary").textContent())) errors.push("[filtry] zły opis na przycisku");
}, "#f-dates");
await view("filtry-wyczyszczone", async () => {
  await click("#f-reset")();
  if (await page.locator("#filter-summary").textContent()) errors.push("[filtry] nie wyczyściły się");
  await page.evaluate(() => { document.querySelector("#filters").open = false; });
  await page.locator(".filters-sheet").waitFor({ state: "hidden" });
}, "#filters summary");
await view("historia", click('#tab-content [data-sub="hist"]'), "#tab-content .sub-seg ~ *");
await view("czas", click('#tab-content [data-sub="time"]'), "#tab-content .sub-seg ~ *");
await view("wnioski-skrot", tab("ins"), '[data-pane="top"] .focus');
await view("wnioski-gra", click('[data-ins="game"]'), '[data-pane="game"]');
// Podsumowanie, czas i zgadywanie na zmyślonym wyniku dłuższej partii (prawdziwe partie testowe są za krótkie).
const story = (() => {
  const sans = "e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#".split(" "), c = new Chess(), fens = [c.fen()];
  const kinds = { 5: "inaccuracy", 14: "mistake", 17: "blunder", 18: "great", 24: "good", 26: "miss", 30: "brilliant" }, best = { 14: "Qxb7", 17: "Qc7", 26: "Qb8+" }, sp = [1, 1, 2, 2, 3, 6, 4, 38, 5, 9, 31, 5, 7, 4, 12, 3, 2];
  const plies = sans.map((san, i) => { const m = c.move(san); fens.push(c.fen()); return { san: m.san, lan: m.lan, from: m.from, to: m.to, no: 1 + (i >> 1), mine: i % 2 === 0, kind: kinds[i] || (i < 4 ? "book" : "best"), drop: { 14: 12, 17: 34, 26: 24 }[i] || 0, bestSan: best[i] || null, line: best[i] ? [best[i]] : [], sp: sp[i >> 1], clk: 180 - i * 4.8, tl: 180 - i * 4.8, wb: 60, motif: null, why: null, phase: "middle" }; });
  const evals = fens.map((_, i) => (i < 6 ? 20 : i < 15 ? 160 : i < 18 ? 60 : i < 27 ? 500 : i < 31 ? 250 : 9990)), count = (mine) => Object.fromEntries(["brilliant", "great", "best", "excellent", "good", "book", "inaccuracy", "mistake", "miss", "blunder", "mate"].map((k) => [k, plies.filter((p) => p.mine === mine && p.kind === k).length]));
  return { game: { link: "opera", color: "w", me: NICK, opp: "Książę", elo: 1500, oppElo: 1480, result: "W", mode: "Blitz", day: "2026-12-01", endTs: 1.78e9 }, r: { fens, plies, evals, best: sans.map(() => "a2a3"), counts: count(true), countsOpp: count(false), accuracy: 88.2, accuracyOpp: 61.4, tcBase: 180, raw: { pv: [], second: fens.map(() => 160) } } };
})();
const demo = (fn) => page.evaluate(async ([{ game, r }, fn]) => {
  const load = (f) => import(new URL(`js/${f}.js`, document.baseURI)), done = () => {};
  if (fn === "recap") (await load("recap")).openRecap(game, r, { go: done, train: done, watch: done, guess: done, share: async () => done, alive: () => true, done });
  if (fn === "quiz") (await load("replay")).openReplay(game, r, { quiz: (await load("game-story")).quizOf(r), info: { me: { name: game.me }, opp: { name: "Książę" }, title: "Obrona Philidora", result: "Wygrana" }, onAnalyze: done });
  if (fn === "czas") { const el = document.createElement("div"); el.id = "czas-test"; el.className = "card"; el.innerHTML = (await load("viewer")).timeBox(r, game); document.querySelector("#tab-content").before(el); }
}, [story, fn]);
await page.removeLocatorHandler(page.locator(".rc .rc-start"));
await view("trzy-zdania", () => demo("recap"), ".rc-story li");
await view("trzy-zdania-zamkniecie", async () => { await click(".rc .rc-start")(); await page.locator(".rc").waitFor({ state: "detached" }); }, "#tab-content");
await page.addLocatorHandler(page.locator(".rc .rc-start"), () => page.locator(".rc .rc-start").click());
await view("zgadnij-ruch", () => demo("quiz"), ".rp-ask p");
await view("zgadnij-odpowiedz", click(".rp .rp-pick"), ".rp-ask [data-ask=go]");
await view("zgadnij-koniec", async () => { while (await page.locator(".rp-end.hidden").count()) { const b = page.locator(".rp [data-ask]").first(); if (await b.isVisible().catch(() => false)) await b.click({ timeout: 1500 }).catch(() => {}); await page.waitForTimeout(150); } }, ".rp-end");
await view("zgadnij-zamkniecie", async () => { await click('.rp [data-rp="close"]')(); await page.locator(".rp").waitFor({ state: "detached" }); }, "#tab-content");
await view("gdzie-uciekl-czas", () => demo("czas"), "#czas-test .tm-bars");
await view("gdzie-uciekl-czas-koniec", () => page.evaluate(() => document.querySelector("#czas-test").remove()), "#tab-content");

// Powtarzające się błędy: wyniki są zmyślone, bo w partiach testowych nic nie powtarza się dość często.
const again = (() => {
  const kinds = [["e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#", 6, "fork", "O-O"], ["e4 e5 Nf3 Nc6 Nd4 Nxd4 c3 Nc6 d4 exd4 cxd4 d5", 4, "capture", "Bb5"], ["e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1 Bxf7+ Ke7 Nd5#", 9, "mate", "dxe5"]];
  return Array.from({ length: 24 }, (_, n) => {
    const [text, at, code, bestSan] = kinds[[0, 1, 0, 2, 1, 0][n % 6]], sans = text.split(" "), c = new Chess(), fens = [c.fen()], white = at % 2 === 0, hit = n % 4 !== 3 && n < 22;
    const plies = sans.map((san, i) => { const m = c.move(san); fens.push(c.fen()); return { san: m.san, from: m.from, to: m.to, no: 1 + (i >> 1), mine: (i % 2 === 0) === white, kind: hit && i === at ? "blunder" : "good", drop: hit && i === at ? 32 : 0, bestSan: i === at ? bestSan : null, line: [], why: null, motif: hit && i === at ? { side: "allowed", code } : null, sp: 5, tl: 400, phase: "open" }; });
    for (let i = sans.length; i < 80; i++) plies.push({ san: i > 66 && (i + 1) % 3 === 0 && n % 2 ? "Rxa1" : "Kd2", no: 1 + (i >> 1), mine: (i % 2 === 0) === white, kind: i > 68 && i % 3 === 0 && n % 2 ? "mistake" : "good", drop: 12, sp: 5, tl: i > 64 ? 20 : 300, motif: null, why: null, phase: "end" });
    return { game: { link: `nawyk-${n}`, color: white ? "w" : "b", endTs: 1.79e9 + n * 9000, day: `2026-12-${String(n + 1).padStart(2, "0")}`, opp: `rywal${n}`, result: "L", hour: 18, month: "2026-12" },
      res: { plies, fens, depth: 20, best: sans.map(() => "a2a3"), evals: plies.map(() => 0).concat(0), raw: { pv: Object.assign(Array(82).fill([]), { [at + 1]: sans.slice(at + 1, at + 5) }) }, tcBase: 600 } };
  });
})();
await view("nawyki", async () => {
  await page.evaluate(async (results) => { const { renderHabits } = await import(new URL("js/habits-view.js", document.baseURI)); const out = document.createElement("div"); out.id = "nawyki-test"; document.querySelector("#tab-content").before(out); renderHabits(out, results); }, again);
}, ".hb-list");
await view("nawyk", async () => { await click(".hb-row")(); await page.waitForTimeout(2400); }, ".hb-three .bd");
await view("nawyk-zamkniecie", async () => { await click(".habit .os-close")(); await page.locator(".habit").waitFor({ state: "detached" }); }, ".hb-list");
await view("nawyk-pole", click(".hb-map button"), ".habit .os-list");
await view("nawyk-pole-zamkniecie", async () => { await click(".habit .os-close")(); await page.locator(".habit").waitFor({ state: "detached" }); }, ".hb-list");
await view("nawyk-cwiczenie", async () => { await click(".hb-row")(); await click(".hb-train")(); }, ".tr-full .bd");
await view("nawyk-koniec", async () => { await page.keyboard.press("Escape"); await page.locator(".tr-full").waitFor({ state: "detached" }); await page.evaluate(() => document.querySelector("#nawyki-test").remove()); }, "#tab-content");
await view("wnioski-wyniki", click('[data-ins="score"]'), '[data-pane="score"] .self');
await view("nauka-lista", tab("open"), ".learn-pick .ot");
await view("nauka-gra", async () => {
  await click(".learn-pick .ot")();
  const w = (await page.locator(".learn-play .board").boundingBox()).width;
  if (desktop && w < 700) throw new Error(`plansza na komputerze ma tylko ${Math.round(w)} px`);
}, ".learn-play .board");
await view("nauka-powrot", click('.learn-play [data-act="list"]'), ".learn-pick .ot");
await view("drzewko", click('#tab-content [data-v="mine"]'), ".open-train .board");
await view("rywal-formularz", click('#view [data-view="compare"]'), "#rival-form");
await view("pojedynek", async () => { await page.fill("#rival-nick", RIVAL); await page.click("#rival-form .primary"); }, "#tab-content > *");
for (const t of ["cana", "cins", "copen", "cstats"]) await view(`porownanie-${t}`, tab(t), "#tab-content > *");
await view("porownanie-historia", click('#tab-content [data-sub="hist"]'), "#tab-content .sub-seg ~ *");
await view("porownanie-czas", click('#tab-content [data-sub="time"]'), "#tab-content .sub-seg ~ *");
await view("link-do-ruchu", async () => {
  const { encodeShare } = await import("../../docs/js/share.js");
  const code = await encodeShare({ color: "w", result: "W", opp: "kolega", pgn: "1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#", platform: "Chess.com", mode: "Blitz" }, "autor", 5);
  const other = await context.browser().newContext({ viewport: PHONE, serviceWorkers: "block" });
  await other.addInitScript(() => localStorage.setItem("guideSeen", "1"));
  const p = await other.newPage();
  p.on("pageerror", (e) => errors.push(`[link-do-ruchu] ${e.message}`));
  await p.goto(`${base}#partia=${code}`);
  await p.locator(".sf-panel.full .sf-main").waitFor({ timeout: 60000 });
  if (!(await p.locator(".sf-panel").innerText()).includes("kolega")) errors.push("[link-do-ruchu] brak nicku rywala");
  if (shots) await p.screenshot({ path: `${shots}/link-do-ruchu.png` });
  await p.locator(".sf-panel .sf-fullhead .sf-close").click();
  await p.locator("#start-form").waitFor();
  await other.close();
}, "#tab-content");
// Link do filmu: film rusza od razu, a po zamknięciu zostaje ekran startowy.
await view("link-do-filmu", async () => {
  const { encodeFilm, FILM_PREFIX } = await import("../../docs/js/share.js");
  const sans = "e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#".split(" "), game = { color: "w", result: "W", opp: "kolega", elo: 1200, oppElo: 1210, mode: "Blitz", platform: "Chess.com", pgn: "1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0" };
  const code = await encodeFilm(game, "ja", { opening: "C20 King's Pawn Game", plies: sans.map((_, i) => ({ kind: ["book", "book", "good", "best", "inaccuracy", "blunder", "best"][i], clk: 60 - i })), evals: [30, 30, 30, 20, 30, 0, 9990, 10000], accuracy: 90, accuracyOpp: 40, tcBase: 60 });
  const p = await context.newPage();
  p.on("pageerror", (e) => errors.push(`[link-do-filmu] ${e.message}`));
  await p.goto(`${base}${FILM_PREFIX}${code}`);
  await p.locator(".rp-end:not(.hidden)").waitFor({ timeout: 30000 });
  if (!(await p.locator(".rp").innerText()).includes("kolega")) errors.push("[link-do-filmu] brak nicku rywala");
  if (shots) await p.screenshot({ path: `${shots}/link-do-filmu.png` });
  await p.locator('.rp-end .link-btn').click();
  await p.locator(".rp").waitFor({ state: "detached" });
  await p.waitForFunction(() => !location.hash);
  await p.close();
}, "#tab-content");
// Krótki link: partia dociąga się po numerze, bez wczytywania konta.
await view("krotki-link", async () => {
  const last = makeGames(NICK, 45).at(-1), p = await context.newPage();
  p.on("pageerror", (e) => errors.push(`[krotki-link] ${e.message}`));
  await p.goto(`${base}#g=c/${NICK}/${new Date(last.end_time * 1000).toISOString().slice(0, 7)}/1044/3`);
  await p.locator(".sf-panel.full .sf-main").waitFor({ timeout: 60000 });
  if (!(await p.locator(".sf-panel").innerText()).includes("rywal")) errors.push("[krotki-link] brak nicku rywala");
  if (shots) await p.screenshot({ path: `${shots}/krotki-link.png` });
  await p.close();
}, "#tab-content");
// Ekran w trakcie liczenia: plansza stoi tam, gdzie będzie po analizie, i jest widać legendę.
await view("pobieranie", async () => {
  await page.evaluate(async () => {
    const { knightLoader } = await import("./js/loader.js");
    const l = (window.__l = knightLoader(0));
    l.update(7, 10, "Pobieranie smoke: 7 z 10 miesięcy");
  });
  await page.waitForTimeout(2500);
}, ".kn .kn-lcd span");
await view("pobieranie-koniec", async () => { await page.evaluate(() => window.__l.hide()); await page.locator(".kn").waitFor({ state: "detached" }); }, "#tabs");
await view("ranking-dobija", async () => {
  await click('#view [data-view="my"]')(); await tab("stats")();
  await page.evaluate(async () => (await import("./js/polish.js")).eloRun(["1405", "1430", "1432"]));
  await page.waitForTimeout(900);
}, "#elo-cards .elo-d");
await view("w-trakcie-liczenia", async () => {
  await click('#view [data-view="my"]')();
  await tab("ana")();
  await page.evaluate(async () => {
    const { state } = await import(document.querySelector('script[src*="app.js"]').src.replace(/app\.js.*/, "ui.js") + document.querySelector('script[src*="app.js"]').src.match(/\?.*/)[0]);
    state.nextSfDepth = 20;
  });
  await click(".gc-sf")();
  await page.locator(".sf-panel .sf-runbar").waitFor();
}, ".sf-panel .mark-legend");
await view("w-trakcie-anulowane", click(".sf-cancel"), "#tab-content");
await view("wskazowki", async () => {
  await page.locator(".sf-panel").waitFor({ state: "detached", timeout: 60000 }).catch(() => page.goBack());
  await click("#settings-btn")(); await click("#reset-tips")();
  await page.locator(".tip").waitFor();
}, ".tip p");
await view("wskazowki-druga", click(".tip button"), ".tip p");
await view("wskazowki-wnioski", async () => { await click(".tip button")(); await tab("ins")(); await page.locator(".tip").waitFor(); }, ".tip p");
await view("wskazowki-koniec", async () => { await page.keyboard.press("Escape"); await page.locator(".tip").waitFor({ state: "detached" }); await page.evaluate(() => localStorage.setItem("tips", "off")); }, "#tab-content");
await view("motyw-autorski", async () => { await click("#settings-btn")(); await page.selectOption("#theme", "own"); await click("#settings .os-close")(); }, "#tab-content > *");
await view("motyw-chesscom", async () => { await click("#settings-btn")(); await page.selectOption("#theme", "chesscom"); await click("#settings .os-close")(); }, "#tab-content > *");
await view("motyw-drewno", async () => { await click("#settings-btn")(); await page.selectOption("#theme", "wood"); await click("#settings .os-close")(); }, "#tab-content > *");
// Każdy odcień drewna zmienia tło i planszę, a wybór zostaje po odświeżeniu.
await view("odcienie", async () => {
  await click("#settings-btn")();
  const seen = new Set();
  for (const b of await page.locator("#wood-shade button").all()) { await b.click(); seen.add(await page.evaluate(() => { const s = getComputedStyle(document.documentElement); return s.getPropertyValue("--bg") + s.getPropertyValue("--blat"); })); }
  if (seen.size !== 6) throw new Error(`różnych odcieni jest ${seen.size}`);
  await click('#wood-shade [data-wood="dab"]')();
  if ((await page.evaluate(() => localStorage.getItem("wood"))) !== "dab") throw new Error("wybór się nie zapisał");
}, "#wood-shade button[aria-pressed=true]");
await view("odcienie-domyslne", async () => { await click('#wood-shade [data-wood=""]')(); await click("#settings .os-close")(); }, "#tab-content > *");
await view("kopia-zapasowa", async () => { const d = page.waitForEvent("download"); await click("#bk-save")(); await d; }, "#bk-save");
await view("ustawienia", click("#settings-btn"), "#settings #set-change");
await view("zmiana-gracza", click("#set-change"), "#recent");
await view("ostatnia-partia", () => page.goto(`${base}?user=${NICK}&latest=1`), ".sf-panel.full .board");
// Wersje dostępu: znaczek i porównanie w wersji testowej, a w podglądzie próbki jedna otwarta partia i zablokowana reszta.
await view("wersja-testowa", async () => { await page.goto(`${base}?user=${NICK}&latest=0`); await click(".name-row .acc-chip")(); }, ".acc .acc-tab");
await view("probka-lista", async () => {
  await page.goto(`${base}?user=${NICK}&latest=0&wersja=probka`);
  await page.locator("#a-list .game-card").first().waitFor();
  const [open, all] = [await page.locator("#a-list .gc-sf:not(.locked)").count(), await page.locator("#a-list .gc-sf").count()];
  if (open !== 1 || all < 5) throw new Error(`otwartych partii ${open} z ${all}`);
}, ".acc-note");
await view("probka-zablokowana-partia", click("#a-list .gc-sf.locked"), ".acc .acc-buy");
await view("probka-zakladka", async () => { await click(".acc .os-close")(); await tab("ins")(); }, ".acc-lock .acc-buy");
await view("probka-porownanie", click('#view [data-view="compare"]'), ".acc-lock .acc-buy");
await view("probka-partia", async () => { await click('#view [data-view="my"]')(); await tab("ana")(); await click("#a-list .gc-sf:not(.locked)")(); }, ".sf-panel.full .sf-main");
await view("probka-koniec", async () => { await page.goto(`${base}?user=${NICK}&latest=0&wersja=`); await tab("stats")(); }, "#tab-content .sub-seg");
await view("oferta", async () => { await page.goto(`${base}oferta.html`); await page.locator("#show-bd .pc").first().waitFor(); }, "#plans .buy");
for (const n of ["licencje", "prywatnosc", "regulamin"]) await view(n, () => page.goto(`${base}${n}.html`), ".doc h1");

await browser.close();
server.close();
console.log(errors.length ? `\n${errors.length} błędów:\n${errors.join("\n")}` : "\nBez błędów.");
process.exit(errors.length ? 1 : 0);
