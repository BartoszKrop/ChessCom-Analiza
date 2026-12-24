// Czy różnica jest prawdziwa, czy to przypadek? Czyste funkcje, bez DOM.
const LF = [0];
const logFact = (n) => { for (let i = LF.length; i <= n; i++) LF.push(LF[i - 1] + Math.log(i)); return LF[n]; };
const logC = (n, k) => logFact(n) - logFact(k) - logFact(n - k);

// Jednostronny dokładny test Fishera: szansa, że grupa (w z n) wypadnie tak słabo albo gorzej, gdyby naprawdę
// nie różniła się od reszty (rw z rn). Im mniejsza wartość, tym mniej prawdopodobny przypadek.
export function worseP(w, n, rw, rn) {
  if (!n || !rn) return 1;
  const K = w + rw, N = n + rn, all = logC(N, n);
  let p = 0;
  for (let k = Math.max(0, n - (N - K)); k <= w; k++) p += Math.exp(logC(K, k) + logC(N - K, n - k) - all);
  return Math.min(1, p);
}

// Poprawka na liczbę sprawdzanych rzeczy: gdy patrzymy na 10 debiutów, najsłabszy z nich prawie zawsze wygląda źle.
export const ALPHA = 0.05;
export const isReal = (p, tests = 1) => p * tests < ALPHA;

// Od której partii w sesji grasz naprawdę słabiej: porównanie „od k-tej wzwyż” z wcześniejszymi. null, gdy to może być przypadek.
export function sessionDrop(games, gap, { minN = 10, minDrop = 10 } = {}) {
  let idx = 0, last = null;
  const list = games.map((g) => { idx = last !== null && g.endTs - last <= gap ? idx + 1 : 1; last = g.endTs; return { k: idx, w: g.result === "W" ? 1 : 0 }; });
  const sum = (l) => l.reduce((s, x) => s + x.w, 0);
  const tests = [2, 3, 4, 5, 6].map((k) => {
    const late = list.filter((x) => x.k >= k), early = list.filter((x) => x.k < k);
    if (late.length < minN || early.length < minN) return null;
    const lw = sum(late), ew = sum(early), a = (lw / late.length) * 100, b = (ew / early.length) * 100;
    return { k, n: late.length, winPct: Math.round(a), beforePct: Math.round(b), drop: b - a, p: worseP(lw, late.length, ew, early.length) };
  }).filter(Boolean);
  const best = tests.sort((a, b) => a.p - b.p)[0];
  return best && best.drop >= minDrop && isReal(best.p, tests.length) ? best : null;
}
