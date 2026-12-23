// „Co teraz poprawić”: najwyżej 3 rzeczy z wybranego miesiąca, które najmocniej odstają. Czyste funkcje, bez DOM.
import { pct, groupWin, sessionIndexWin, SESSION_ORDER, timeResults, quickResigns } from "./stats.js?v=133";

export const MIN_GAMES = 10;
const MIN_N = 5; // najmniejsza próbka dla debiutu, koloru i numeru partii w sesji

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
export function focusItems(games, pats = []) {
  if (games.length < MIN_GAMES) return [];
  const out = [];
  const wins = games.filter((g) => g.result === "W").length, overall = pct(wins, games.length);
  const add = (score, item) => { if (score >= 0) out.push({ score, ...item }); };

  const t = timeResults(games)[0];
  if (t.lostOnTime >= 3) add(weight(t.lossPct, 25, 60), { icon: "⏱", title: `${t.lossPct}% porażek na czas`, text: `${t.lostOnTime} z ${t.losses} przegranych. Graj szybciej w debiucie albo wybierz tempo z dodatkiem za ruch.` });

  const q = quickResigns(games);
  if (q.n >= 3) add(weight(q.pct, 25, 60), { icon: "🏁", title: `${q.pct}% porażek to szybkie poddania`, text: `${q.n} partii poddanych przed 20. ruchem. Część z nich da się jeszcze bronić.` });

  const worst = [...groupWin(games, (g) => `${g.color}|${g.group}`)].filter(([, e]) => e.n >= MIN_N)
    .map(([k, e]) => ({ color: k[0], group: k.slice(2), ...e })).sort((a, b) => a.winPct - b.winPct || b.n - a.n)[0];
  if (worst) add(weight(overall - worst.winPct, 15, 45), { icon: "📖", opening: worst.group, color: worst.color, text: `${worst.winPct}% wygranych z ${worst.n} partii przy średniej ${overall}%.` });

  const col = groupWin(games, (g) => g.color), w = col.get("w"), b = col.get("b");
  if (w?.n >= MIN_N && b?.n >= MIN_N) {
    const weak = w.winPct < b.winPct ? ["białymi", w, b] : ["czarnymi", b, w];
    add(weight(weak[2].winPct - weak[1].winPct, 15, 45), { icon: weak[0] === "białymi" ? "⚪" : "⚫", title: `Słabsza gra ${weak[0]}`, text: `${weak[1].winPct}% wygranych, drugim kolorem ${weak[2].winPct}%.` });
  }

  const ses = sessionIndexWin(games);
  const drop = SESSION_ORDER.slice(1).find((k) => ses.get(k)?.n >= MIN_N && ses.get(k).winPct <= overall - 10);
  if (drop) add(weight(overall - ses.get(drop).winPct, 10, 40), { icon: "🌀", title: `Słabiej od ${parseInt(drop, 10)}. partii z rzędu`, text: `${ses.get(drop).winPct}% wygranych przy średniej ${overall}%. Zrób wtedy przerwę.` });

  for (const p of pats) {
    const r = ENGINE[p.label];
    if (r && p.m != null) add(weight(p.m, r.from, r.full), { icon: p.icon, title: r.title, text: `${p.label}: ${p.val}. ${r.tip}` });
  }
  return out.sort((x, y) => y.score - x.score).slice(0, 3);
}
