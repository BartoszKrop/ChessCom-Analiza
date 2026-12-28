// Fragmenty partii na ekran startowy: czyta tools/partie-start.json, puszcza nowe partie przez silnik strony
// i zapisuje docs/js/show-games.js. Partie, które już tam są (te same ruchy), nie są liczone drugi raz.
// Nowa partia: dopisz { title, from, to, win, moves } i uruchom `node tools/partie-start.mjs`.
// Głębokość 19, bo przy 14 silnik potrafił nazwać świetny ruch błędem; jedna partia to kilka minut.
//   moves: cała partia zapisem SAN bez numerów; from / to: po ilu posunięciach zacząć i skończyć pokaz; win: "w" albo "b".
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { Chess } from "../docs/vendor/chess.js";

const DOCS = new URL("../docs/", import.meta.url), OUT = new URL("js/show-games.js", DOCS);
const list = JSON.parse(readFileSync(new URL("partie-start.json", import.meta.url), "utf8"));
const hash = (s) => createHash("sha1").update(s).digest("hex").slice(0, 10);
const old = existsSync(OUT) ? new Map((await import(OUT)).GAMES.map((g) => [`${g.id}|${g.from}|${g.sans.length}`, g])) : new Map();
const seed = process.argv[2] ? JSON.parse(readFileSync(process.argv[2], "utf8")) : {}; // opcjonalnie: gotowe wyniki silnika

let page;
async function analyze(moves, win) {
  if (seed[moves]) return seed[moves];
  if (!page) {
    const { chromium } = createRequire(import.meta.url)("playwright");
    const MIME = { html: "text/html", js: "text/javascript", css: "text/css", wasm: "application/wasm" };
    const server = createServer((q, r) => {
      const p = new URL(q.url, "http://x").pathname;
      try { r.writeHead(200, { "Content-Type": MIME[p.split(".").pop()] || "application/octet-stream" }).end(readFileSync(new URL("." + p, DOCS))); } catch { r.writeHead(404).end(); }
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    page = await (await chromium.launch()).newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/licencje.html`);
  }
  return page.evaluate(async ([l, color]) => {
    const e = await import("/js/engine.js");
    const pgn = `${l.split(" ").map((m, i) => (i % 2 ? m : `${i / 2 + 1}. ${m}`)).join(" ")} ${color === "w" ? "1-0" : "0-1"}`;
    const r = await e.analyzeGame({ pgn, color, link: l, result: "W" }, { depth: 19 });
    return { acc: [r.accuracy, r.accuracyOpp], kinds: r.plies.map((x) => x.kind), ev: r.evals };
  }, [moves, win]);
}

const out = [];
for (const { title, from, to, win, moves } of list) {
  const id = hash(moves), hit = old.get(`${id}|${from}|${to - from}`);
  if (hit) { out.push({ ...hit, title, win }); continue; }
  const c = new Chess(), all = moves.split(" ");
  let fen = "";
  const ucis = all.map((m, i) => {
    if (i === from) fen = c.fen().split(" ")[0];
    const x = c.move(m);
    if (i >= from && i < to && (x.promotion || x.flags.includes("e"))) throw new Error(`${title}: pokaz nie obsługuje promocji ani bicia w przelocie (${m})`);
    return x.from + x.to;
  });
  const r = await analyze(moves, win);
  const cut = (a) => a.slice(from, to);
  out.push({ id, title, from, win, mate: to === all.length && c.isCheckmate(), fen, moves: cut(ucis), sans: cut(all), kinds: cut(r.kinds), evals: r.ev.slice(from, to + 1), acc: win === "w" ? r.acc : [r.acc[1], r.acc[0]] });
  console.log(title, cut(all).map((m, i) => `${m}:${cut(r.kinds)[i]}`).join(" "));
}
writeFileSync(OUT, `// Wygenerowane przez tools/partie-start.mjs z tools/partie-start.json, nie poprawiaj ręcznie.\nexport const GAMES = [\n${out.map((g) => `  ${JSON.stringify(g)},`).join("\n")}\n];\n`);
console.log(`Partii: ${out.length}`);
process.exit();
