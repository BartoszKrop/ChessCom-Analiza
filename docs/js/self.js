// „Ty kontra Ty”: wybrany miesiąc obok miesiąca sprzed ok. 3 miesięcy. Czyste funkcje, bez DOM, z testem.
import { habits } from "./habits.js";

export const MIN_SELF = 5; // tylu partii (a przy celności i błędach: analiz) trzeba w obu miesiącach
const back = (ym, n) => { const [y, m] = ym.split("-").map(Number), t = y * 12 + m - 1 - n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`; };
// Miesiąc do porównania: najlepiej 3 wstecz, a gdy było w nim za mało partii, najbliższy z tych obok.
export function selfMonth(games, month) {
  const n = new Map();
  for (const g of games) n.set(g.month, (n.get(g.month) || 0) + 1);
  return [3, 4, 2, 5, 6].map((k) => back(month, k)).find((m) => (n.get(m) || 0) >= MIN_SELF) || null;
}

const r1 = (v) => Math.round(v * 10) / 10, avg = (l, f) => l.reduce((s, x) => s + f(x), 0) / l.length;
const TIME = new Set(["timeout", "outoftime"]);
// games, res: [{game, res}] z obu miesięcy (a: dawniej, b: teraz). up: czy więcej znaczy lepiej.
export function selfRows(a, b, resA = [], resB = []) {
  if (a.length < MIN_SELF || b.length < MIN_SELF) return [];
  const rows = [], add = (label, x, y, up, unit = "") => { const d = r1(y) - r1(x); rows.push({ label, a: r1(x), b: r1(y), unit, better: d === 0 ? 0 : (d > 0) === up ? 1 : -1 }); };
  const win = (l) => Math.round(avg(l, (g) => (g.result === "W" ? 100 : 0)));
  add("Wygrane partie", win(a), win(b), true, "%");
  const played = (l, m) => l.filter((g) => g.mode === m && g.elo).sort((x, y) => x.endTs - y.endTs);
  const mode = [...new Set(b.map((g) => g.mode))].map((m) => [m, Math.min(played(a, m).length, played(b, m).length)]).filter(([, n]) => n >= 3).sort((x, y) => y[1] - x[1])[0]?.[0];
  if (mode) add(`Ranking ${mode}`, played(a, mode).at(-1).elo, played(b, mode).at(-1).elo, true);
  const late = (l) => l.filter((g) => g.result === "L" && TIME.has(g.reason)).length / l.length * 10;
  if (late(a) || late(b)) add("Przegrane na czas, na 10 partii", late(a), late(b), false);
  if (resA.length >= MIN_SELF && resB.length >= MIN_SELF) {
    add("Celność", avg(resA, (x) => x.res.accuracy), avg(resB, (x) => x.res.accuracy), true, "%");
    const big = (l) => avg(l, (x) => (x.res.blunders || 0) + (x.res.counts?.mate || 0)) * 10;
    add("Poważne błędy na 10 partii", big(resA), big(resB), false);
    // Błąd, który dawniej wracał najczęściej: czy udało się go oduczyć?
    const h = habits(resA)[0];
    if (h) {
      const now = habits(resB, 1).find((x) => x.key === h.key)?.games || 0;
      add(`${h.label}, na 10 partii`, h.games / resA.length * 10, now / resB.length * 10, false);
    }
  }
  return rows;
}
