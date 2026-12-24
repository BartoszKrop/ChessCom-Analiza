// Buduje docs/js/lines.js: najczęstsze ruchy w debiutach (z partii Lichess, CC0) i spis debiutów z wariantami
// (z bazy debiutów Lichess, CC0).
// Użycie: node tools/build-lines.mjs lichess_db_standard_rated_2013-01.pgn a.tsv b.tsv c.tsv d.tsv e.tsv
import { createReadStream, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { Chess } from "../docs/vendor/chess.js";
import { bookKey, hash } from "../docs/js/bookkey.js";
const PLIES = 24, MIN_POS = 15, MIN_MOVE = 2, MAX_MOVES = 8, MIN_FAMILY = 20, MIN_VARIANT = 5, MAX_VARIANTS = 16;
const [pgn, ...tsv] = process.argv.slice(2);

// 1. Drzewo ruchów: liczba partii i punkty białych.
const node = () => ({ n: 0, w: 0, next: new Map() });
const root = node();
let games = 0;
for await (const line of createInterface({ input: createReadStream(pgn) })) {
  if (!line.startsWith("1. ")) continue;
  const res = line.match(/(1-0|0-1|1\/2-1\/2)\s*$/)?.[1];
  if (!res) continue;
  const w = res === "1-0" ? 1 : res === "0-1" ? 0 : 0.5;
  games++;
  let cur = root, ply = 0;
  cur.n++; cur.w += w;
  for (const t of line.replace(/\{[^}]*\}/g, " ").split(/\s+/)) {
    if (!t || /^\d+\./.test(t) || t === res) continue;
    const san = t.replace(/[!?]+$/, "");
    if (!cur.next.has(san)) cur.next.set(san, node());
    cur = cur.next.get(san); cur.n++; cur.w += w;
    if (++ply >= PLIES) break;
  }
}

// 2. Pozycje: przestawienia ruchów łączą się w jedną.
const pos = new Map();
(function walk(nd, c) {
  const h = hash(bookKey(c.fen()));
  let p = pos.get(h);
  if (!p) pos.set(h, (p = { n: 0, moves: new Map(), top: 0, path: [] }));
  p.n += nd.n;
  if (nd.n > p.top) { p.top = nd.n; p.path = c.history(); }
  for (const [san, k] of nd.next) {
    const m = p.moves.get(san) || { n: 0, w: 0 };
    m.n += k.n; m.w += k.w;
    p.moves.set(san, m);
    if (k.n < 2) continue;
    c.move(san); walk(k, c); c.undo();
  }
})(root, new Chess());
const lines = [];
for (const [h, p] of pos) {
  if (p.n < MIN_POS) continue;
  const top = [...p.moves].filter(([, m]) => m.n >= MIN_MOVE).sort((a, b) => b[1].n - a[1].n).slice(0, MAX_MOVES);
  if (top.length) lines.push(`${h.toString(36)}:${p.n}:${top.map(([san, m]) => `${san},${m.n},${Math.round((m.w / m.n) * 100)}`).join(";")}`);
}

// 3. Debiuty: „Rodzina: wariant, podwariant”. Pozycja startowa rodziny to linia o samej nazwie rodziny.
const fam = new Map();
const better = (a, b) => !a || b.exact > a.exact || (b.exact === a.exact && (b.n > a.n));
for (const f of tsv) for (const line of readFileSync(f, "utf8").split("\n").slice(1)) {
  const [, name, moves] = line.split("\t");
  if (!moves) continue;
  const c = new Chess();
  for (const t of moves.trim().split(/\s+/)) if (!/^\d+\.$/.test(t)) c.move(t);
  const p = pos.get(hash(bookKey(c.fen()))), n = p?.n || 0;
  const path = p?.path.length === c.history().length ? p.path : c.history(); // z kilku kolejności ruchów bierzemy najczęściej graną
  const [family, rest] = name.split(/:\s*/), variant = rest?.split(/,\s*/)[0];
  if (!fam.has(family)) fam.set(family, { base: null, vars: new Map() });
  const e = fam.get(family), x = { path, n, exact: Number(name === (variant ? `${family}: ${variant}` : family)) };
  if (variant) { if (better(e.vars.get(variant), x)) e.vars.set(variant, x); }
  if (better(e.base, { ...x, exact: Number(!rest) })) e.base = { ...x, exact: Number(!rest) };
}
const openings = [...fam].filter(([, e]) => e.base.n >= MIN_FAMILY).sort((a, b) => b[1].base.n - a[1].base.n).map(([name, e]) => [
  name, e.base.path.join(" "), e.base.n,
  [...e.vars].filter(([, v]) => v.n >= MIN_VARIANT).sort((a, b) => b[1].n - a[1].n).slice(0, MAX_VARIANTS).map(([v, x]) => [v, x.path.join(" ")]),
]);

const out = `// Wygenerowane przez tools/build-lines.mjs z partii Lichess ze stycznia 2013 i bazy debiutów Lichess (CC0). Nie edytuj ręcznie.
export const LINE_GAMES = ${games};
export const LINES = ${JSON.stringify(lines.join("|"))};
export const OPENINGS = ${JSON.stringify(openings)};
`;
writeFileSync(new URL("../docs/js/lines.js", import.meta.url), out);
console.log(games, "partii,", lines.length, "pozycji,", openings.length, "debiutów,", out.length, "B");
