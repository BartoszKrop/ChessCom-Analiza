// „Co teraz poprawić”: najwyżej 3 rzeczy z wybranego miesiąca, które najmocniej odstają. Czyste funkcje, bez DOM.
import { pct, groupWin, SESSION_GAP, timeResults, quickResigns } from "./stats.js?v=145";
import { worseP, isReal, sessionDrop } from "./noise.js?v=145";

export const MIN_GAMES = 10;
const MIN_N = 5; // najmniejsza próbka dla debiutu i koloru
const MIN_LOSSES = 8; // od tylu porażek mówimy o ich odsetkach
const MIN_CASES = 8; // od tylu przypadków wzorzec silnika trafia na listę

// Wzorce ze Stockfisha: od jakiej wartości są warte uwagi (from) i przy jakiej mają pełną wagę (full).
const ENGINE = {
  "Oddana figura jednym ruchem": { from: 0.5, full: 2, title: "Oddajesz figury jednym ruchem", tip: "Przed ruchem sprawdź, co rywal może zbić." },
  "Błąd rażący w 15 ruchach": { from: 25, full: 70, title: "Błędy rażące już w debiucie", tip: "Zwolnij w pierwszych 15 ruchach." },
  "Wygrane z przewagi +3,0": { from: 75, full: 35, title: "Wypuszczasz wygrane partie", tip: "Przy dużej przewadze wymieniaj figury i upraszczaj." },
  "Kara za błąd rywala": { from: 50, full: 15, title: "Nie wykorzystujesz błędów rywala", tip: "Po każdym ruchu rywala sprawdź, co przestał bronić." },
  "Błędy w niedoczasie": { from: 35, full: 80, title: "Błędy w niedoczasie", tip: "Zostaw więcej czasu na drugą połowę partii." },
};
// 0 na progu, 1 przy pełnej wadze (działa też, gdy gorsza jest mniejsza wartość).
const weight = (v, from, full) => Math.min(1, (v - from) / (full - from));

// games: partie z miesiąca, pats: wynik patterns() dla przeanalizowanych partii z tego miesiąca.
// wide: partie z dłuższego okresu (3 miesiące). Debiuty, kolory i sesje porównujemy na nich, bo w jednym miesiącu
// prawie zawsze coś wypada słabo z przypadku. Pokazujemy tylko różnice, które trudno wytłumaczyć przypadkiem (noise.js).
export function focusItems(games, pats = [], wide = games) {
  if (games.length < MIN_GAMES) return [];
  const out = [];
  const add = (score, item) => { if (score >= 0) out.push({ score, ...item }); };
  const span = wide.length > games.length ? " w ostatnich 3 miesiącach" : "";

  const t = timeResults(games)[0];
  if (t.lostOnTime >= 3 && t.losses >= MIN_LOSSES) add(weight(t.lossPct, 25, 60), { icon: "⏱", title: `${t.lossPct}% porażek na czas`, text: `${t.lostOnTime} z ${t.losses} przegranych. Graj szybciej w debiucie albo wybierz tempo z dodatkiem za ruch.` });

  const q = quickResigns(games);
  if (q.n >= 3 && q.losses >= MIN_LOSSES) add(weight(q.pct, 25, 60), { icon: "🏁", title: `${q.pct}% porażek to szybkie poddania`, text: `${q.n} partii poddanych przed 20. ruchem. Część z nich da się jeszcze bronić.` });

  // Debiut: porównanie z pozostałymi partiami tym samym kolorem.
  const col = groupWin(wide, (g) => g.color);
  const groups = [...groupWin(wide, (g) => `${g.color}|${g.group}`)].filter(([, e]) => e.n >= MIN_N).map(([k, e]) => {
    const c = col.get(k[0]), rn = c.n - e.n, rw = c.w - e.w;
    return { color: k[0], group: k.slice(2), ...e, rest: pct(rw, rn), p: worseP(e.w, e.n, rw, rn) };
  });
  const worst = groups.slice().sort((a, b) => a.p - b.p)[0];
  if (worst && isReal(worst.p, groups.length)) add(weight(worst.rest - worst.winPct, 10, 45), { icon: "📖", opening: worst.group, color: worst.color, text: `${worst.winPct}% wygranych z ${worst.n} partii${span}, w pozostałych tym kolorem ${worst.rest}%.` });

  const w = col.get("w"), b = col.get("b");
  if (w?.n >= MIN_N && b?.n >= MIN_N) {
    const weak = w.winPct < b.winPct ? ["białymi", w, b] : ["czarnymi", b, w];
    if (isReal(worseP(weak[1].w, weak[1].n, weak[2].w, weak[2].n), 2)) add(weight(weak[2].winPct - weak[1].winPct, 8, 45), { icon: weak[0] === "białymi" ? "⚪" : "⚫", title: `Słabsza gra ${weak[0]}`, text: `${weak[1].winPct}% wygranych${span}, drugim kolorem ${weak[2].winPct}%.` });
  }

  const drop = sessionDrop(wide, SESSION_GAP);
  if (drop) add(weight(drop.drop, 10, 40), { icon: "🌀", title: `Słabiej od ${drop.k}. partii z rzędu`, text: `${drop.winPct}% wygranych${span}, wcześniej w sesji ${drop.beforePct}%. Zrób wtedy przerwę.` });

  for (const p of pats) {
    const r = ENGINE[p.label];
    if (r && p.m != null && (p.n == null || p.n >= MIN_CASES)) add(weight(p.m, r.from, r.full), { icon: p.icon, title: r.title, text: `${p.label}: ${p.val}. ${r.tip}` });
  }
  return out.sort((x, y) => y.score - x.score).slice(0, 3);
}
