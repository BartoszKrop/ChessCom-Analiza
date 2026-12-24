// Plan na rywala: pozycje debiutowe, które obaj gracie, i kto wypada w nich lepiej. Czyste funkcje, bez DOM.
const PLIES = 10, MIN_MINE = 4, MIN_OPP = 4;
const point = (g) => (g.result === "W" ? 1 : g.result === "D" ? 0.5 : 0);
const mean = (l) => l.reduce((s, g) => s + point(g), 0) / l.length;
// Wynik ściągnięty do średniej gracza: 4 partie to za mało, żeby wierzyć w 100%.
const shrunk = (l, base, k = 8) => (l.reduce((s, g) => s + point(g), 0) + k * base) / (l.length + k);

function byLine(games, movesOf) {
  const m = new Map();
  for (const g of games) {
    const mv = movesOf(g);
    for (let d = 1; d <= Math.min(PLIES, mv.length); d++) { const k = mv.slice(0, d).join(" "); if (!m.has(k)) m.set(k, []); m.get(k).push(g); }
  }
  return m;
}

// Linie dla jednego Twojego koloru, od najlepszej dla Ciebie: { path, edge (pkt proc.), me: {n, score}, opp: {n, score} }.
export function sharedLines(mine, rival, color, movesOf) {
  const a = mine.filter((g) => g.color === color), b = rival.filter((g) => g.color !== color);
  if (a.length < 10 || b.length < 10) return [];
  const ma = byLine(a, movesOf), mb = byLine(b, movesOf), ba = mean(a), bb = mean(b), out = [];
  for (const [k, l] of ma) {
    const r = mb.get(k), path = k.split(" ");
    if (!r || path.length < 2 || l.length < MIN_MINE || r.length < MIN_OPP) continue;
    const edge = (shrunk(l, ba) - ba - (shrunk(r, bb) - bb)) * 100;
    out.push({ path, edge: Math.round(edge), me: { n: l.length, score: Math.round(mean(l) * 100) }, opp: { n: r.length, score: Math.round(mean(r) * 100) } });
  }
  return out.sort((x, y) => y.edge - x.edge || x.path.length - y.path.length);
}

const related = (a, b) => { const n = Math.min(a.length, b.length); return a.slice(0, n).every((m, i) => m === b[i]); };
// Po jednej linii z każdej „rodziny” (bez kolejnych ruchów tej samej linii): w co grać i czego unikać.
export function pickLines(lines, size = 2, min = 4) {
  const take = (list) => { const out = []; for (const x of list) { if (out.length === size) break; if (!out.some((o) => related(o.path, x.path))) out.push(x); } return out; };
  const play = take(lines.filter((x) => x.edge >= min));
  return { play, avoid: take(lines.filter((x) => x.edge <= -min).sort((x, y) => x.edge - y.edge || x.path.length - y.path.length).filter((x) => !play.some((p) => related(p.path, x.path)))) };
}

// Czym rywal najczęściej odpowiada (albo zaczyna, gdy path jest puste).
export function habit(rival, color, path, movesOf) {
  const m = new Map();
  let n = 0;
  for (const g of rival) {
    const mv = movesOf(g);
    if (g.color !== color || mv.length <= path.length || !path.every((x, i) => mv[i] === x)) continue;
    n++; m.set(mv[path.length], (m.get(mv[path.length]) || 0) + 1);
  }
  const top = [...m].sort((a, b) => b[1] - a[1])[0];
  return top && n >= 5 ? { move: top[0], pct: Math.round((top[1] / n) * 100), n } : null;
}
