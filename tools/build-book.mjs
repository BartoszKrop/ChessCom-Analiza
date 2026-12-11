// Buduje docs/js/book.js z bazy debiutów Lichess (github.com/lichess-org/chess-openings, CC0).
// Użycie: node tools/build-book.mjs a.tsv b.tsv c.tsv d.tsv e.tsv
import { readFileSync, writeFileSync } from "node:fs";
import { Chess } from "../docs/vendor/chess.js";
import { bookKey, hash } from "../docs/js/bookkey.js";
const names = [], named = new Map(), pos = new Set();
for (const f of process.argv.slice(2)) {
  for (const line of readFileSync(f, "utf8").split("\n").slice(1)) {
    const [eco, name, pgn] = line.split("\t");
    if (!pgn) continue;
    const c = new Chess();
    for (const t of pgn.trim().split(/\s+/)) {
      if (/^\d+\.$/.test(t)) continue;
      c.move(t);
      pos.add(hash(bookKey(c.fen())));
    }
    const h = hash(bookKey(c.fen()));
    if (!named.has(h)) { named.set(h, names.length); names.push(`${eco} ${name}`); }
  }
}
const sorted = [...pos].sort((a, b) => a - b).map((h) => h.toString(36));
const out = `// Wygenerowane przez tools/build-book.mjs z bazy debiutów Lichess (CC0). Nie edytuj ręcznie.
export const BOOK_POS = ${JSON.stringify(sorted.join(","))};
export const BOOK_NAMES = ${JSON.stringify(names)};
export const BOOK_NAMED = ${JSON.stringify([...named].map(([h, i]) => h.toString(36) + ":" + i).join(","))};
`;
writeFileSync(new URL("../docs/js/book.js", import.meta.url), out);
console.log(pos.size, "pozycji,", names.length, "nazw,", out.length, "B");
